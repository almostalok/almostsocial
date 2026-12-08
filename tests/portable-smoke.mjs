import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';

const [archive] = process.argv.slice(2);
if (!archive || process.platform !== 'linux') {
  console.error('Run on Linux with: node tests/portable-smoke.mjs PATH-TO-LINUX-ZIP');
  process.exit(2);
}

const fixture = await mkdtemp(join(tmpdir(), 'AlmostSocial portable '));
const occupiedPort = createServer();
let current;
let browser;

async function stop() {
  if (!current || current.exitCode !== null || current.signalCode !== null) return;
  const exited = once(current, 'exit');
  current.kill('SIGTERM');
  const [code] = await exited;
  assert.equal(code, 0);
}

async function launch(port) {
  const executable = join(fixture, 'AlmostSocial', 'Start-AlmostSocial.sh');
  const env = { PATH: '', DATA_DIR: join(fixture, 'workspace data') };
  if (port) env.PORT = String(port);
  current = spawn(executable, ['--no-browser'], {
    cwd: fixture, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [current.stdout, current.stderr])
    stream.on('data', chunk => { output += chunk; });
  for (let attempt = 0; attempt < 100; attempt++) {
    const address = output.match(/AlmostSocial is ready at (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (address) return address;
    if (current.exitCode !== null) throw new Error(output);
    await delay(150);
  }
  assert.fail(output || 'Portable application did not start.');
}

try {
  execFileSync('unzip', ['-q', resolve(archive), '-d', fixture]);
  occupiedPort.listen(3000, '127.0.0.1');
  try { await once(occupiedPort, 'listening'); }
  catch (error) { if (error.code !== 'EADDRINUSE') throw error; }
  const origin = await launch();
  assert.notEqual(new URL(origin).port, '3000');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ baseURL: origin });
  const offOrigin = [];
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin === origin) await route.continue();
    else {
      offOrigin.push(new URL(route.request().url()).origin);
      await route.abort();
    }
  });
  await page.goto('/');
  await page.getByRole('heading', { name: 'Workspace overview' }).waitFor();
  await page.getByRole('heading', { name: 'Upcoming posts' }).waitFor();
  const initialDrafts = await page.request.get('/api/drafts').then(response => response.json());
  assert.deepEqual(initialDrafts.items.map(draft => draft.platform).sort(), ['instagram', 'linkedin', 'x', 'youtube']);
  const linkedin = initialDrafts.items.find(draft => draft.platform === 'linkedin');
  assert.equal(linkedin.status, 'approved');
  assert.ok(linkedin.planned_at);
  const detail = await page.request.get('/api/drafts/' + linkedin.id).then(response => response.json());
  assert.equal(detail.revisions.length, 2);
  assert.ok(detail.current.review);
  assert.ok(detail.evidence.length && detail.concepts.length && detail.assets.length);
  await page.goto('/visuals/' + linkedin.id);
  await page.getByRole('heading', { name: 'Visual studio' }).waitFor();
  await page.getByRole('img', { name: 'AlmostSocial topic discovery and evidence panel' }).waitFor();

  const config = await page.request.get('/api/bootstrap').then(response => response.json());
  assert.equal(config.config.demo, true);
  const created = await page.request.post('/api/runs', {
    headers: { Origin: origin, 'X-CSRF-Token': config.csrf },
    data: { topic: 'Portable demo verification', autoSelect: true, targets: [{ platform: 'linkedin', format: 'post' }] },
  });
  assert.equal(created.status(), 202);
  const run = await created.json();
  let finished;
  for (let attempt = 0; attempt < 100; attempt++) {
    finished = await page.request.get('/api/runs/' + run.id).then(response => response.json());
    if (finished.state === 'completed') break;
    assert.notEqual(finished.state, 'failed', JSON.stringify(finished.jobs));
    await delay(150);
  }
  assert.equal(finished.state, 'completed');
  const exported = await page.request.get('/api/drafts/' + finished.drafts[0].id + '/export');
  assert.equal(exported.status(), 200);
  assert.ok((await exported.text()).trim().length > 50);
  assert.deepEqual(offOrigin, []);
  await browser.close();
  browser = undefined;
  await stop();
  assert.equal(await launch(new URL(origin).port), origin);
  const persisted = await fetch(origin + '/api/drafts').then(response => response.json());
  assert.equal(persisted.items.length, 5);
  assert.ok(persisted.items.some(draft => draft.id === finished.drafts[0].id));
  console.log('Bundled Linux runtime ran with an empty PATH and no provider settings, found a free port, generated and exported a draft, and retained it after restart.');
} finally {
  await browser?.close();
  await stop();
  if (occupiedPort.listening) await new Promise(resolveClose => occupiedPort.close(resolveClose));
  await rm(fixture, { recursive: true, force: true });
}
