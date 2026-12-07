import { readFile } from 'node:fs/promises';
import { Temporal } from '@js-temporal/polyfill';
import { profileSchema, runSchema } from '../dist-server/shared/contracts.js';
import { Db, brand, json, now, uuid } from '../dist-server/server/db.js';
import { readConfig } from '../dist-server/server/config.js';
import { claim, execute } from '../dist-server/server/jobs.js';
import { addRevision, createRun, enqueue, plannedInstant, requireRun, revision, runDetail } from '../dist-server/server/store.js';
import { assetTransaction, prepareAsset, saveAsset } from '../dist-server/server/assets.js';

async function runDemoJobs(db, cfg) {
  const owner = uuid();
  for (let job = claim(db, owner); job; job = claim(db, owner)) await execute(db, cfg, job, owner);
}

export async function seedDemo(env) {
  const cfg = readConfig(env);
  const db = new Db(cfg);
  try {
    // Opening a workspace manually while the launcher starts takes priority.
    if (db.get('SELECT id FROM brand_profiles LIMIT 1')) return;
    const timezone = Temporal.Now.timeZoneId();
    const profile = profileSchema.parse({
      name: 'Field Notes', bio: 'A sample workspace for exploring the AlmostSocial workflow.',
      audience: 'People documenting technical projects', interests: ['Writing', 'Developer tools'],
      goals: ['Share practical tips from building'], timezone, setupComplete: true,
      platforms: ['linkedin', 'x', 'instagram', 'youtube'],
    });
    const example = brand(db);
    db.transaction(() => {
      db.run('UPDATE brand_profiles SET profile_json=?,updated_at=? WHERE id=?', json(profile), now(), example.id);
      db.run('INSERT INTO writing_samples VALUES (?,?,?,?,?,?)', uuid(), example.id, 'linkedin',
        'I keep one source beside each claim and open it again during review.', 1, now());
    });
    const input = runSchema.parse({
      topic: 'Keep a source trail for technical writing',
      objective: 'Share a useful editorial habit',
      researchMode: 'manual', autoSelect: true,
      sources: [{
        title: 'Writing on GitHub', url: 'https://docs.github.com/en/get-started/writing-on-github',
        note: 'Example manual evidence. This guide describes the Markdown tools available on GitHub.',
      }],
      targets: [
        { platform: 'linkedin', format: 'post' }, { platform: 'x', format: 'thread' },
        { platform: 'instagram', format: 'carousel' }, { platform: 'youtube', format: 'video' },
      ],
    });
    // The shipped example runs locally with the built-in deterministic provider.
    const seedCfg = { ...cfg, MAX_RUN_CALLS: Math.max(17, cfg.MAX_RUN_CALLS) };
    const run = createRun(db, seedCfg, example, uuid(), input);
    await runDemoJobs(db, seedCfg);
    const result = runDetail(db, requireRun(db, example.id, run.id));
    const linkedin = result.drafts.find(draft => draft.platform === 'linkedin');
    if (!linkedin || result.state !== 'completed') throw new Error('Could not prepare the demo workspace.');
    const original = revision(db, linkedin);
    const tomorrow = Temporal.Now.plainDateISO(timezone).add({ days: 1 }).toString();
    const planned = plannedInstant(tomorrow, '12:00', timezone);
    const screenshot = await readFile(new URL('../demo-assets/discovery.png', import.meta.url));
    const image = await prepareAsset(screenshot);
    const selectedRevision = assetTransaction(db, files => {
      const content = { ...original.content, body: original.content.body + '\n\nSave the link where your reviewer can find it.' };
      const revisionId = addRevision(db, linkedin, content, original.brief, null, 'user');
      enqueue(db, seedCfg, { brandId: example.id, runId: run.id, draftId: linkedin.id, step: 'review-draft',
        key: revisionId + ':review', input: { revisionId }, calls: 4 });
      saveAsset(db, seedCfg, files, example.id, linkedin.id, image, {
        origin: 'upload', altText: 'AlmostSocial topic discovery and evidence panel',
      });
      return revisionId;
    });
    await runDemoJobs(db, seedCfg);
    if (!revision(db, linkedin, selectedRevision).review) throw new Error('Could not review the demo revision.');
    db.run("UPDATE drafts SET approved_revision_id=?,status='approved',planned_at=?,planned_timezone=? WHERE id=?",
      selectedRevision, planned, timezone, linkedin.id);
  } finally { db.close(); }
}
