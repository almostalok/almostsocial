import { setTimeout as sleep } from 'node:timers/promises';
import { Db, isoAfter, json, now, nullable, uuid } from './db.js';
import { type Config, PublicError } from './config.js';
import { event, type JobRow, type RunRow, type StoredError } from './store.js';
import { perform, stageState } from './workflow.js';
import { assetTransaction } from './assets.js';
import type { Usage } from './providers.js';

const leaseMs = 15_000;
const interrupted = new PublicError('lease_lost','The job was interrupted.',409,true);
const isImage = (job:JobRow) => ['image','run-image'].includes(job.step_key);
const stored = (error:PublicError):StoredError => ({code:error.code,message:error.message,retryable:error.retryable});

function updateFailure(db:Db,job:JobRow,error:PublicError,epoch = Date.now()) {
  const run = job.run_id && !job.draft_id ? db.get<RunRow>('SELECT * FROM runs WHERE id=?',job.run_id) : undefined;
  const budget = run ? run.calls_used < run.calls_limit : job.calls_used < job.calls_limit;
  const retryable = error.retryable && budget;
  const retry = retryable && job.attempts < job.max_attempts;
  const delay = Math.max(error.retryAfterMs ?? 0,Math.min(30_000,1000 * 2 ** Math.max(0,job.attempts-1)) + Math.random() * 600);
  db.run('UPDATE step_jobs SET state=?,error_json=?,available_at=?,finished_at=?,lease_owner=NULL,lease_until=NULL WHERE id=?',
    retry ? 'retry_wait' : 'failed',json({...stored(error),retryable}),isoAfter(Math.min(delay,86_400_000),epoch),retry ? null : isoAfter(0,epoch),job.id);
  if (run && !retry) {
    const drafts = db.get<{count:number}>('SELECT count(*) AS count FROM drafts WHERE run_id=?',run.id)?.count ?? 0;
    db.run('UPDATE runs SET state=?,finished_at=? WHERE id=?',drafts ? 'partial_complete' : 'failed',isoAfter(0,epoch),run.id);
  }
  event(db,job.run_id,job.id,retry ? 'retry_wait' : 'failed',error.message + (retry ? ' Retry queued.' : ''));
}

export function claim(db:Db,owner:string,epoch = Date.now()) {
  return db.transaction(() => {
    const timestamp = isoAfter(0,epoch);
    for (const expired of db.all<JobRow>("SELECT * FROM step_jobs WHERE state='running' AND lease_until<=?",timestamp)) {
      const error = (isImage(expired) && expired.calls_used > 0)
        ? new PublicError('image_uncertain','The image worker lost its lease after sending a request. Check provider usage before requesting another.',502)
        : new PublicError('lease_expired','The worker lease expired before the step finished.',503,true);
      updateFailure(db,expired,error,epoch);
    }
    const next = db.get<JobRow>("SELECT * FROM step_jobs WHERE state IN ('queued','retry_wait') AND cancellation_requested=0 AND available_at<=? ORDER BY available_at,rowid LIMIT 1",timestamp);
    if (!next) return undefined;
    db.run("UPDATE step_jobs SET state='running',lease_owner=?,lease_until=?,attempts=attempts+1,started_at=COALESCE(started_at,?) WHERE id=?",
      owner,isoAfter(leaseMs,epoch),timestamp,next.id);
    if (next.run_id && !next.draft_id) {
      const state = stageState(next.step_key);
      db.run('UPDATE runs SET state=? WHERE id=?',state,next.run_id);
    }
    event(db,next.run_id,next.id,'started','Step started.',{step:next.step_key,attempt:next.attempts+1});
    return db.get<JobRow>('SELECT * FROM step_jobs WHERE id=?',next.id)!;
  });
}
function owned(db:Db,jobId:string,owner:string) {
  const current = db.get<JobRow>("SELECT * FROM step_jobs WHERE id=? AND state='running' AND lease_owner=? AND lease_until>? AND cancellation_requested=0",jobId,owner,now());
  if (!current) throw interrupted;
  return current;
}
function total(previous:number|undefined, incoming:number|undefined) {
  return previous === undefined && incoming === undefined ? undefined : (previous ?? 0) + (incoming ?? 0);
}
export async function execute(db:Db,cfg:Config,job:JobRow,owner:string, shutdown?:AbortSignal) {
  const controller = new AbortController();
  const timer = setInterval(() => {
    try {
      const result = db.run("UPDATE step_jobs SET lease_until=? WHERE id=? AND state='running' AND lease_owner=? AND lease_until>? AND cancellation_requested=0",
        isoAfter(leaseMs),job.id,owner,now());
      if (!result.changes) controller.abort(interrupted);
    } catch { controller.abort(interrupted); }
  },2000);
  const signal = shutdown ? AbortSignal.any([controller.signal,shutdown]) : controller.signal;
  try {
    const commit = await perform(db,cfg,job,{
      signal,
      checkpoint: value => db.transaction(() => {
        owned(db,job.id,owner);
        db.run('UPDATE step_jobs SET output_json=? WHERE id=?',json(value),job.id);
      }),
      spend: () => db.transaction(() => {
        signal.throwIfAborted();
        const current = owned(db,job.id,owner);
        if (job.run_id && !job.draft_id) {
          const changed = db.run('UPDATE runs SET calls_used=calls_used+1 WHERE id=? AND calls_used<calls_limit AND cancellation_requested=0',job.run_id);
          if (!changed.changes) throw new PublicError('budget','Run provider request budget exhausted.',409);
        }
        if (current.calls_used >= current.calls_limit) throw new PublicError('budget','Step provider request budget exhausted.',409);
        db.run('UPDATE step_jobs SET calls_used=calls_used+1 WHERE id=?',job.id);
      }),
      record: usage => db.transaction(() => {
        const current = owned(db,job.id,owner);
        const old = nullable<Usage>(current.usage_json);
        db.run('UPDATE step_jobs SET usage_json=? WHERE id=?',json({
          calls:(old?.calls ?? 0) + usage.calls,
          promptTokens:total(old?.promptTokens,usage.promptTokens),
          completionTokens:total(old?.completionTokens,usage.completionTokens),
          totalTokens:total(old?.totalTokens,usage.totalTokens),
        }),job.id);
      }),
    });
    assetTransaction(db,files => {
      owned(db,job.id,owner);
      signal.throwIfAborted();
      const output = commit(files);
      db.run("UPDATE step_jobs SET state='succeeded',output_json=?,error_json=NULL,finished_at=?,lease_owner=NULL,lease_until=NULL WHERE id=?",json(output),now(),job.id);
      event(db,job.run_id,job.id,'succeeded','Step finished.',{step:job.step_key});
    });
  } catch (failure) {
    db.transaction(() => {
      let current:JobRow;
      try { current = owned(db,job.id,owner); } catch { return; }
      let error = failure instanceof PublicError ? failure : new PublicError('step_failed','The step failed unexpectedly. Check configuration and local storage.',500);
      if (shutdown?.aborted || failure === interrupted) {
        error = isImage(job) && current.calls_used > job.calls_used
          ? new PublicError('image_uncertain','The image worker stopped after sending a request. Check provider usage before requesting another.',502) : interrupted;
      }
      if (error.code === 'step_failed') console.error('Unexpected step failure for',job.step_key,job.id,failure instanceof Error ? failure.name : 'unknown');
      updateFailure(db,current,error);
    });
  } finally { clearInterval(timer); }
}
export async function work(db:Db,cfg:Config,signal:AbortSignal) {
  const owner = uuid();
  while (!signal.aborted) {
    try {
      const job = claim(db,owner);
      if (job) await execute(db,cfg,job,owner,signal);
      else await sleep(450,undefined,{signal});
    } catch {
      if (!signal.aborted) {
        console.error('Worker could not access the job queue. Retrying.');
        await sleep(1000);
      }
    }
  }
}
