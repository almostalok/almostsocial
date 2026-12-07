import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const bundleDir = resolve(appDir, '..');
const settings = join(bundleDir, '.env');
const session = new AbortController();
const children = [];

process.once('SIGINT', () => session.abort());
process.once('SIGTERM', () => session.abort());

function readSettings() {
  if (existsSync(settings)) process.loadEnvFile(settings);
  const rawPort = process.env.PORT || '3000';
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Set PORT in .env to an integer from 1024 to 65535.');
  const url = 'http://127.0.0.1:' + port;
  const env = {
    ...process.env, PORT: String(port), APP_URL: url, BIND_HOST: '127.0.0.1',
    DATA_DIR: resolve(bundleDir, process.env.DATA_DIR || 'data'),
    TEXT_PROVIDER: process.env.TEXT_PROVIDER || 'demo',
  };
  return { url, env };
}

async function start(name, env) {
  const child = fork(join(appDir, 'dist-server', 'server', name + '.js'), [], {
    cwd: appDir, env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  children.push(child);
  child.once('error', error => session.abort(error));
  child.once('exit', (status, signal) => {
    const detail = name === 'web'
      ? ' Check the error above. If the port is already in use, set PORT in .env and try again.'
      : ' Check the error above and reopen AlmostSocial.';
    session.abort(new Error('AlmostSocial ' + name + ' stopped (' + (signal || status) + ').' + detail));
  });
  const startup = AbortSignal.any([session.signal, AbortSignal.timeout(20_000)]);
  try {
    const [message] = await once(child, 'message', { signal: startup });
    if (message !== 'ready') throw new Error('Unexpected startup response from ' + name + '.');
  } catch (error) {
    if (startup.reason?.name === 'TimeoutError') throw new Error('AlmostSocial ' + name + ' did not start within 20 seconds.');
    throw session.signal.reason ?? error;
  }
}

async function stop(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  const fallback = setTimeout(() => child.kill('SIGKILL'), 5000);
  try {
    if (child.connected) child.send('shutdown', error => { if (error) child.kill(); });
    else child.kill();
    await exited;
  } finally { clearTimeout(fallback); }
}

function openBrowser(url) {
  const system = process.env.SystemRoot || 'C:\\Windows';
  const command = process.platform === 'win32'
    ? [join(system, 'System32', 'rundll32.exe'), 'url.dll,FileProtocolHandler', url]
    : [process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', url];
  const opener = spawn(command[0], command.slice(1), { stdio: 'ignore', windowsHide: true });
  opener.on('error', () => console.log('Open the address above in your browser.'));
  opener.unref();
}

try {
  const { url, env } = readSettings();
  const seed = env.TEXT_PROVIDER === 'demo' && env.SEED_DEMO !== '0'
    && !existsSync(join(env.DATA_DIR, 'almostsocial.sqlite'));
  await start('web', env);
  if (seed) {
    const { seedDemo } = await import('./seed-portable.mjs');
    await seedDemo(env);
  }
  session.signal.throwIfAborted();
  await start('worker', env);
  console.log('\nAlmostSocial is ready at ' + url + '\nKeep this window open. Press Ctrl+C to stop.');
  if (!process.argv.includes('--no-browser')) openBrowser(url);
  if (!session.signal.aborted) await once(session.signal, 'abort');
  session.signal.throwIfAborted();
} catch (error) {
  if (error?.name !== 'AbortError') {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
} finally {
  session.abort();
  await Promise.all(children.map(stop));
}
