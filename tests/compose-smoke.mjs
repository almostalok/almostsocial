import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:3000';
const project = 'almostsocial-smoke-' + randomUUID().slice(0,8);
const overrides = `services:
  web:
    environment:
      APP_URL: ${origin}
      TEXT_PROVIDER: demo
      SEARCH_PROVIDER: none
      IMAGE_PROVIDER: none
`;

function compose(...args) {
  execFileSync('docker', ['compose', '--project-name', project, '-f', 'compose.yaml', '-f', '-', ...args], {
    input: overrides, stdio: ['pipe', 'inherit', 'inherit'],
  });
}

async function request(path, init) {
  // Each request opens a new connection, including the first one after container recreation.
  const response = await fetch(origin + path, { ...init, headers: { ...init?.headers, Connection: 'close' },
    signal: AbortSignal.timeout(8000) });
  assert.ok(response.ok, `${path} returned HTTP ${response.status}`);
  return response;
}

try {
  compose('up', '--build', '-d', '--wait');
  const health = await (await request('/api/health')).json();
  assert.equal(health.status, 'ok');
  const bootstrap = await request('/api/bootstrap');
  const { csrf, config } = await bootstrap.json();
  assert.equal(config.demo, true);
  const headers = { Origin: origin, Cookie: bootstrap.headers.get('set-cookie').split(';')[0],
    'X-CSRF-Token': csrf, 'Content-Type': 'application/json' };
  const queued = await request('/api/runs', {
    method: 'POST', headers,
    body: JSON.stringify({ topic: 'Test a durable editorial workflow', autoSelect: true,
      targets: [{ platform: 'linkedin', format: 'post' }] }),
  });
  assert.equal(queued.status, 202);
  const runId = (await queued.json()).id;
  let run;
  for (let attempt = 0; attempt < 100; attempt++) {
    run = await (await request('/api/runs/' + runId)).json();
    if (run.state === 'completed') break;
    assert.notEqual(run.state, 'failed', JSON.stringify(run.jobs));
    await delay(150);
  }
  assert.equal(run.state, 'completed');
  const draftPath = '/api/drafts/' + run.drafts[0].id;
  const draft = await (await request(draftPath)).json();
  await request(draftPath + '/approve', { method: 'POST', headers, body: JSON.stringify({ revisionId: draft.current.id }) });
  const exportBefore = await (await request(draftPath + '/export')).text();
  assert.ok(exportBefore.trim().length > 50);

  compose('down');
  compose('up', '--no-build', '-d', '--wait');
  const afterRestart = await (await request(draftPath)).json();
  assert.equal(afterRestart.status, 'approved');
  assert.equal(afterRestart.approved_revision_id, draft.current.id);
  assert.equal(await (await request(draftPath + '/export')).text(), exportBefore);
  console.log('Container generated and approved a LinkedIn draft, then retained its revision and export after recreation.');
} catch (error) {
  try { compose('logs', '--no-color', '--tail', '40'); } catch {}
  throw error;
} finally {
  compose('down', '--volumes');
}
