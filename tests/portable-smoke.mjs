import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [archive, mode] = process.argv.slice(2);
if (!archive) {
  console.error('Usage: node tests/portable-smoke.mjs PATH-TO-ZIP [--browser]');
  process.exit(2);
}

const windows = process.platform === 'win32';
const systemRoot = process.env.SystemRoot || 'C:\\Windows';
const fixture = await mkdtemp(join(tmpdir(), 'AlmostSocial portable '));
const bundle = join(fixture, 'AlmostSocial');
const workspace = join(fixture, 'workspace data');
const occupiedPort = createServer();
let current;
let browser;

function launch({ port, data = workspace } = {}) {
  const env = { PATH: '', DATA_DIR: data };
  if (port) env.PORT = port;
  if (windows) env.SystemRoot = systemRoot;
  const runtime = join(bundle, 'runtime', windows ? 'node.exe' : 'node');
  const child = fork(join(bundle, 'app', 'scripts', 'start-portable.mjs'), ['--no-browser'], {
    cwd: fixture, env, execPath: runtime, execArgv: [], stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const started = { child, output: '', closed: once(child, 'close', { signal: AbortSignal.timeout(90_000) }) };
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => { started.output += chunk; });
  }
  current = started;
  return started;
}

async function stop() {
  if (!current) return;
  const { child, closed } = current;
  if (child.connected) child.send('shutdown');
  const [code, signal] = await closed;
  current = undefined;
  assert.equal(signal, null);
  assert.equal(code, 0);
}

async function ready(options) {
  const { child } = launch(options);
  for (let attempt = 0; attempt < 120; attempt++) {
    const origin = current.output.match(/AlmostSocial is ready at (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (origin) return origin;
    if (child.exitCode !== null || child.signalCode !== null) break;
    await delay(250);
  }
  assert.fail(current.output || 'Portable application did not start.');
}

async function get(origin, path, init) {
  const response = await fetch(origin + path, { ...init, signal: AbortSignal.timeout(8000) });
  assert.ok(response.ok, `${path} returned HTTP ${response.status}`);
  return response;
}

try {
  // Git Bash can put GNU tar ahead of the native extractor on Windows.
  if (windows) execFileSync(join(systemRoot, 'System32', 'tar.exe'), ['-xf', resolve(archive), '-C', fixture]);
  else execFileSync('unzip', ['-q', resolve(archive), '-d', fixture]);

  const seedImage = join(bundle, 'app', 'demo-assets', 'discovery.png');
  await rename(seedImage, seedImage + '.hidden');
  const broken = launch();
  assert.deepEqual(await broken.closed, [1, null]);
  current = undefined;
  assert.match(broken.output, /discovery\.png/);
  assert.equal(existsSync(workspace), false);
  assert.ok(!(await readdir(fixture)).some(name => name.startsWith('.almostsocial-demo-')));
  await rename(seedImage + '.hidden', seedImage);

  occupiedPort.listen(3000, '127.0.0.1');
  try { await once(occupiedPort, 'listening'); }
  catch (error) { if (error.code !== 'EADDRINUSE') throw error; }
  const origin = await ready();
  assert.notEqual(new URL(origin).port, '3000');
  const document = await get(origin, '/');
  assert.match(document.headers.get('content-security-policy') ?? '', /script-src 'self' 'nonce-/);
  const chunk = (await document.text()).match(/src="(\/_next\/static\/[^" ]+\.js)"/)?.[1];
  assert.ok(chunk);
  assert.match((await get(origin, chunk)).headers.get('content-type') ?? '', /javascript/);

  const initialDrafts = await (await get(origin, '/api/drafts')).json();
  assert.deepEqual(initialDrafts.items.map(draft => draft.platform).sort(), ['instagram', 'linkedin', 'x', 'youtube']);
  const linkedin = initialDrafts.items.find(draft => draft.platform === 'linkedin');
  assert.equal(linkedin.status, 'approved');
  assert.ok(linkedin.planned_at);
  const detail = await (await get(origin, '/api/drafts/' + linkedin.id)).json();
  assert.equal(detail.revisions.length, 2);
  assert.ok(detail.current.review && detail.evidence.length && detail.concepts.length && detail.assets.length);
  const image = await get(origin, '/api/assets/' + detail.assets[0].id);
  assert.equal(image.headers.get('content-type'), 'image/webp');
  assert.equal(Buffer.from(await image.arrayBuffer()).subarray(8, 12).toString(), 'WEBP');

  if (mode === '--browser' || process.env.CHROMIUM_PATH) {
    const { chromium } = await import('@playwright/test');
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    const page = await browser.newPage({ baseURL: origin });
    const offOrigin = [];
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) await route.continue();
      else { offOrigin.push(url.origin); await route.abort(); }
    });
    await page.goto('/');
    await page.getByRole('heading', { name: 'Good ideas deserve a second draft.' }).waitFor();
    await page.getByRole('main').getByRole('link', { name: 'Open workspace' }).click();
    await page.getByRole('heading', { name: 'Workspace overview' }).waitFor();
    await page.getByRole('heading', { name: 'Upcoming posts' }).waitFor();
    await page.goto('/visuals/' + linkedin.id);
    await page.getByRole('heading', { name: 'Visual studio' }).waitFor();
    await page.getByRole('img', { name: 'AlmostSocial topic discovery and evidence panel' }).waitFor();
    assert.deepEqual(offOrigin, []);
    await browser.close();
    browser = undefined;
  }

  const bootstrap = await get(origin, '/api/bootstrap');
  const { csrf, config } = await bootstrap.json();
  assert.equal(config.demo, true);
  const created = await get(origin, '/api/runs', {
    method: 'POST',
    headers: { Origin: origin, 'X-CSRF-Token': csrf, Cookie: bootstrap.headers.get('set-cookie').split(';')[0],
      'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: 'Portable demo verification', autoSelect: true, targets: [{ platform: 'linkedin', format: 'post' }] }),
  });
  assert.equal(created.status, 202);
  const run = await created.json();
  let finished;
  for (let attempt = 0; attempt < 100; attempt++) {
    finished = await (await get(origin, '/api/runs/' + run.id)).json();
    if (finished.state === 'completed') break;
    assert.notEqual(finished.state, 'failed', JSON.stringify(finished.jobs));
    await delay(150);
  }
  assert.equal(finished.state, 'completed');
  const draftId = finished.drafts[0].id;
  const exported = await get(origin, '/api/drafts/' + draftId + '/export');
  assert.ok((await exported.text()).trim().length > 50);
  await stop();

  const port = new URL(origin).port;
  assert.equal(await ready({ port }), origin);
  assert.ok((await (await get(origin, '/api/drafts/' + draftId)).json()).current.content.body.trim());
  await stop();

  const restored = join(fixture, 'restored workspace');
  await cp(workspace, restored, { recursive: true });
  assert.equal(await ready({ port, data: restored }), origin);
  const persisted = await (await get(origin, '/api/drafts')).json();
  assert.equal(persisted.items.length, 5);
  assert.ok(persisted.items.some(draft => draft.id === draftId));
  assert.equal((await get(origin, '/api/assets/' + detail.assets[0].id)).headers.get('content-type'), 'image/webp');
  console.log('Portable runtime recovered a failed first run, generated and exported a draft with an empty PATH, and verified restart and backup restore.');
} finally {
  await browser?.close();
  if (current) {
    const { child } = current;
    try { await stop(); }
    finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }
  }
  if (occupiedPort.listening) await new Promise(resolveClose => occupiedPort.close(resolveClose));
  await rm(fixture, { recursive: true, force: true });
}
