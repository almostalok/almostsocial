import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const bundleDir = resolve(appDir, '..');
const settings = join(bundleDir, '.env');
const session = new AbortController();
let child;

process.once('SIGINT', () => session.abort());
process.once('SIGTERM', () => session.abort());
if (process.connected) {
  process.on('message', message => { if (message === 'shutdown') session.abort(); });
  process.once('disconnect', () => session.abort());
}

async function availablePort(preferred) {
  const probe = createServer();
  probe.listen(preferred, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolveClose => probe.close(resolveClose));
  return port;
}

async function defaultPort() {
  try { return await availablePort(3000); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    return availablePort(0);
  }
}

async function readSettings() {
  if (existsSync(settings)) process.loadEnvFile(settings);
  const rawPort = process.env.PORT;
  const port = rawPort ? Number(rawPort) : await defaultPort();
  if (rawPort && (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1024 || port > 65535))
    throw new Error('Set PORT in .env to an integer from 1024 to 65535.');
  const url = 'http://127.0.0.1:' + port;
  const env = {
    ...process.env, PORT: String(port), APP_URL: url, BIND_HOST: '127.0.0.1',
    DATA_DIR: resolve(bundleDir, process.env.DATA_DIR || 'data'),
    TEXT_PROVIDER: process.env.TEXT_PROVIDER || 'demo',
  };
  return { url, env };
}

async function seedWorkspace(env) {
  if (env.TEXT_PROVIDER !== 'demo' || env.SEED_DEMO === '0' || existsSync(env.DATA_DIR)) return;
  const parent = dirname(env.DATA_DIR);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(parent, '.almostsocial-demo-'));
  try {
    const { seedDemo } = await import('./seed-portable.mjs');
    await seedDemo({ ...env, DATA_DIR: staging });
    session.signal.throwIfAborted();
    try { await rename(staging, env.DATA_DIR); }
    catch (error) {
      // Another launch may have opened or seeded the workspace first.
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code) || !existsSync(env.DATA_DIR)) throw error;
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function start(env) {
  child = fork(join(appDir, 'dist-server', 'server', 'web.js'), [], {
    cwd: appDir, env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  child.once('error', error => session.abort(error));
  child.once('exit', (status, signal) => {
    session.abort(new Error('AlmostSocial stopped (' + (signal || status) + '). If the port is in use, set PORT in .env and try again.'));
  });
  const startup = AbortSignal.any([session.signal, AbortSignal.timeout(20_000)]);
  try {
    const [message] = await once(child, 'message', { signal: startup });
    if (message !== 'ready') throw new Error('Unexpected startup response from AlmostSocial.');
  } catch (error) {
    if (startup.reason?.name === 'TimeoutError') throw new Error('AlmostSocial did not start within 20 seconds.');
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
  const { url, env } = await readSettings();
  await seedWorkspace(env);
  session.signal.throwIfAborted();
  await start(env);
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
  if (child) await stop(child);
  if (process.connected) process.disconnect();
}
