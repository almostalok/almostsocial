import { createHash } from 'node:crypto';
import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import { type Brief, type Concept, type Content, type Review, type RunInput, terminalRuns, workflowVersion } from '../shared/contracts.js';
import { checks } from '../shared/formatting.js';
import { Db, type BrandRow, type Snapshot, json, now, nullable, parse, snapshot, uuid } from './db.js';
import { conflict, missing, PublicError, type Config } from './config.js';
import type { Evidence } from './research.js';
import type { Usage } from './providers.js';

export type RunRow = {id:string; brand_id:string; state:string; input_json:string; brand_snapshot_json:string; selected_topic_id:string|null;
  calls_used:number; calls_limit:number; cancellation_requested:number; workflow_version:string; created_at:string; finished_at:string|null; deleted_at:string|null};
export type JobRow = {id:string; run_id:string|null; brand_id:string; draft_id:string|null; step_key:string; state:string; attempts:number; max_attempts:number;
  available_at:string; lease_owner:string|null; lease_until:string|null; started_at:string|null; finished_at:string|null; input_json:string;
  output_json:string|null; error_json:string|null; usage_json:string|null; calls_used:number; calls_limit:number; cancellation_requested:number };
export type CandidateRow = {id:string; run_id:string; title:string; angle:string; rationale:string; score_json:string; evidence_ids_json:string; limitations:string};
export type SourceRow = { id:string; brand_id:string; kind:'rss'|'manual'; title:string; url:string|null; note:string|null; enabled:number;
  last_checked_at:string|null; error:string|null; created_at:string };
export type DraftRow = {id:string; brand_id:string; run_id:string; platform:Content['platform']; format:string; title:string;
  current_revision_id:string|null; approved_revision_id:string|null; status:'review'|'approved'|'posted'; planned_at:string|null; planned_timezone:string|null;
  external_post_url:string|null; posted_at:string|null; created_at:string; updated_at:string };
type RevisionRow = {id:string; draft_id:string; parent_revision_id:string|null; content_json:string; brief_json:string; review_json:string|null;
  source_refs_json:string; author_type:'ai'|'user'|'restore'; created_at:string };
export type StoredError = {code:string;message:string;retryable:boolean};
export type Revision = ReturnType<typeof revisionView>;
export type RunView = ReturnType<typeof runView>;
export type RunDetail = ReturnType<typeof runDetail>;
export type DraftDetail = ReturnType<typeof draftDetail>;
export type Candidate = ReturnType<typeof candidateView>;
export type PublicJob = ReturnType<typeof jobView>;

export function event(db:Db,runId:string|null,jobId:string|null,type:string,message:string,metadata:unknown={}) {
  db.run('INSERT INTO events VALUES (?,?,?,?,?,?,?)',uuid(),runId,jobId,type,message,json(metadata),now());
}
export function requireRun(db:Db,brandId:string,id:string) {
  const run = db.get<RunRow>('SELECT * FROM runs WHERE id=? AND brand_id=? AND deleted_at IS NULL',id,brandId);
  if (!run) throw missing('Run');
  return run;
}
export function requireJob(db:Db,brandId:string,id:string) {
  const job = db.get<JobRow>('SELECT * FROM step_jobs WHERE id=? AND brand_id=?',id,brandId);
  if (!job) throw missing('Job');
  return job;
}
export function requireDraft(db:Db,brandId:string,id:string) {
  const draft = db.get<DraftRow>('SELECT * FROM drafts WHERE id=? AND brand_id=?',id,brandId);
  if (!draft) throw missing('Draft');
  return draft;
}
export function revisionView(row:RevisionRow) {
  const {content_json,brief_json,review_json,source_refs_json,...metadata} = row;
  return {...metadata,content:parse<Content>(content_json),brief:parse<Brief>(brief_json),review:nullable<Review>(review_json),sourceRefs:parse<string[]>(source_refs_json)};
}
export function revision(db:Db,draft:DraftRow,id = draft.current_revision_id) {
  const row = db.get<RevisionRow>('SELECT * FROM revisions WHERE draft_id=? AND id=?',draft.id,id);
  if (!row) throw missing('Revision');
  return revisionView(row);
}
export function addRevision(db:Db,draft:DraftRow,content:Content,brief:Brief,review:Review|null,author:RevisionRow['author_type']) {
  const id = uuid();
  const timestamp = now();
  db.run('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)',id,draft.id,draft.current_revision_id,json(content),json(brief),review ? json(review) : null,json(content.sourceRefs),author,timestamp);
  db.run("UPDATE drafts SET current_revision_id=?,approved_revision_id=NULL,status='review',title=?,updated_at=? WHERE id=?",id,content.title,timestamp,draft.id);
  return id;
}
export function addDraft(db:Db,run:RunRow,content:Content,brief:Brief,review:Review) {
  const existing = db.get<DraftRow>('SELECT * FROM drafts WHERE run_id=? AND platform=?',run.id,content.platform);
  if (existing) return existing.id;
  const id = uuid();
  const at = now();
  db.run("INSERT INTO drafts (id,brand_id,run_id,platform,format,title,status,created_at,updated_at) VALUES (?,?,?,?,?,?,'review',?,?)",id,run.brand_id,run.id,content.platform,content.format,content.title,at,at);
  addRevision(db,requireDraft(db,run.brand_id,id),content,brief,review,'ai');
  return id;
}
export const claimIds = (content:Content) => [...content.sourceRefs,...content.claims.flatMap(claim => claim.evidenceIds)];
export function verifyRefs(refs:string[], evidence:Evidence[]) {
  const known = new Set(evidence.map(item => item.id));
  if (refs.some(ref => !known.has(ref))) throw new PublicError('invalid_evidence','One or more evidence IDs do not belong to this run.',422);
}
export function evidenceFor(db:Db,runId:string) {
  return db.all<Omit<Evidence,'freshness'> & {metadata_json:string}>('SELECT * FROM evidence WHERE run_id=? ORDER BY rowid',runId).map(item => {
    const {metadata_json,...rest} = item;
    return {...rest,...parse<{freshness:Evidence['freshness']}>(metadata_json)};
  });
}
export function candidateView(row:CandidateRow) {
  const {score_json,evidence_ids_json,...rest} = row;
  return {...rest,score:parse<{total:number;topical:number;audience:number;freshness:number;diversity:number}>(score_json), evidenceIds:parse<string[]>(evidence_ids_json)};
}
export function candidatesFor(db:Db,runId:string) {
  return db.all<CandidateRow>('SELECT * FROM topic_candidates WHERE run_id=? ORDER BY rowid',runId).map(candidateView);
}
export function jobView(row:JobRow) {
  const {id,run_id,draft_id,step_key,state,attempts,max_attempts,available_at,started_at,finished_at,error_json,usage_json,calls_used,calls_limit,cancellation_requested} = row;
  return {id,run_id,draft_id,step_key,state,attempts,max_attempts,available_at,started_at,finished_at,calls_used,calls_limit,cancellation_requested,
    error:nullable<StoredError>(error_json),usage:nullable<Usage>(usage_json)};
}
export function runView(row:RunRow) {
  const {input_json,...rest} = row;
  const {id,brand_id,state,selected_topic_id,calls_used,calls_limit,cancellation_requested,workflow_version,created_at,finished_at} = rest;
  return {id,brand_id,state,selected_topic_id,calls_used,calls_limit,cancellation_requested,workflow_version,created_at,finished_at,input:parse<RunInput>(input_json)};
}
export function visualsFor(db:Db,runId:string) {
  const row = db.get<{output_json:string|null}>("SELECT output_json FROM step_jobs WHERE run_id=? AND step_key='creative' AND state='succeeded'",runId);
  return row ? nullable<Partial<Record<Content['platform'],Concept[]>>>(row.output_json) : null;
}
export function runDetail(db:Db,run:RunRow) {
  return {...runView(run),jobs:db.all<JobRow>('SELECT * FROM step_jobs WHERE run_id=? AND draft_id IS NULL ORDER BY rowid',run.id).map(jobView),
    evidence:evidenceFor(db,run.id),candidates:candidatesFor(db,run.id),drafts:db.all<DraftRow>('SELECT * FROM drafts WHERE run_id=? ORDER BY rowid',run.id),
    visuals:visualsFor(db,run.id), events:db.all<{id:string;type:string;public_message:string;created_at:string}>('SELECT id,type,public_message,created_at FROM events WHERE run_id=? ORDER BY rowid',run.id)};
}
export function draftDetail(db:Db,draft:DraftRow) {
  const current = revision(db,draft);
  const run = requireRun(db,draft.brand_id,draft.run_id);
  return {...draft,current,revisions:db.all<RevisionRow>('SELECT * FROM revisions WHERE draft_id=? ORDER BY rowid DESC',draft.id).map(revisionView),
    runState:run.state,variants:db.all<Pick<DraftRow,'id'|'platform'>>('SELECT id,platform FROM drafts WHERE run_id=? ORDER BY rowid',run.id),
    evidence:evidenceFor(db,run.id),concepts:visualsFor(db,run.id)?.[draft.platform] ?? [],jobs:db.all<JobRow>('SELECT * FROM step_jobs WHERE draft_id=? ORDER BY rowid DESC LIMIT 30',draft.id).map(jobView),
    assets:db.all<{id:string;alt_text:string;origin:string;mime:string;width:number;height:number;bytes:number}>(`SELECT a.id,a.alt_text,a.origin,a.mime,a.width,a.height,a.bytes
      FROM assets a JOIN draft_assets da ON da.asset_id=a.id WHERE da.draft_id=? ORDER BY da.sort_order,a.created_at`,draft.id),
    warnings:checks(current.content,parse<Snapshot>(run.brand_snapshot_json).profile.excluded)};
}
export function enqueue(db:Db,cfg:Config,options:{brandId:string; runId?:string|null; draftId?:string; step:string; key:string; input?:unknown; calls?:number}) {
  const id = uuid();
  db.run(`INSERT INTO step_jobs (id,run_id,brand_id,draft_id,step_key,idempotency_key,state,max_attempts,available_at,input_json,calls_limit)
    VALUES (?,?,?,?,?,?,'queued',?,?,?,?)`,id,options.runId ?? null,options.brandId,options.draftId ?? null,options.step,options.key,
    cfg.MAX_STEP_RETRIES + 1,now(),json(options.input ?? {}),options.calls ?? cfg.MAX_RUN_CALLS);
  return id;
}
export function submit(db:Db,brandId:string,scope:string,key:string,body:unknown,create:()=>string) {
  const hash = createHash('sha256').update(json(body)).digest('hex');
  return db.transaction(() => {
    const existing = db.get<{resource_id:string;request_hash:string}>('SELECT resource_id,request_hash FROM submissions WHERE brand_id=? AND scope=? AND key=?',brandId,scope,key);
    if (existing) {
      if (existing.request_hash !== hash) throw conflict('This idempotency key already belongs to another request.');
      return existing.resource_id;
    }
    const id = create();
    db.run('INSERT INTO submissions VALUES (?,?,?,?,?,?)',brandId,scope,key,id,hash,now());
    return id;
  });
}
export function createRun(db:Db,cfg:Config,row:BrandRow,key:string,input:RunInput,discovery?:string) {
  const id = submit(db,row.id,discovery ? 'discover:' + discovery : 'run',key,input,() => {
    const brandNow = db.get<BrandRow>('SELECT * FROM brand_profiles WHERE id=?',row.id);
    if (!brandNow) throw missing('Brand');
    const rid = uuid();
    db.run('INSERT INTO runs (id,brand_id,state,input_json,brand_snapshot_json,workflow_version,calls_limit,created_at) VALUES (?,?,?,?,?,?,?,?)',
      rid,row.id,'queued',json(input),json(snapshot(db,brandNow)),workflowVersion,cfg.MAX_RUN_CALLS,now());
    enqueue(db,cfg,{brandId:row.id,runId:rid,step:'research',key:rid + ':research'});
    event(db,rid,null,'queued','Run queued.');
    return rid;
  });
  return runView(requireRun(db,row.id,id));
}
export function selectTopic(db:Db,cfg:Config,brandId:string,runId:string,topicId:string) {
  return db.transaction(() => {
    const run = requireRun(db,brandId,runId);
    if (run.selected_topic_id === topicId) return runView(run);
    if (run.state !== 'awaiting_topic') throw conflict('Only a run waiting for a topic can advance.');
    const candidate = db.get('SELECT id FROM topic_candidates WHERE id=? AND run_id=?',topicId,runId);
    if (!candidate) throw missing('Topic');
    db.run("UPDATE runs SET state='briefing',selected_topic_id=? WHERE id=?",topicId,runId);
    enqueue(db,cfg,{brandId,runId,step:'brief',key:runId + ':brief'});
    event(db,runId,null,'topic_selected','Topic selected.');
    return runView(requireRun(db,brandId,runId));
  });
}
export function cancelRun(db:Db,brandId:string,runId:string) {
  return db.transaction(() => {
    const run = requireRun(db,brandId,runId);
    if (terminalRuns.includes(run.state)) return runView(run);
    db.run("UPDATE runs SET state='cancelled',cancellation_requested=1,finished_at=? WHERE id=?",now(),runId);
    db.run("UPDATE step_jobs SET state='cancelled',cancellation_requested=1,lease_until=NULL,lease_owner=NULL,finished_at=? WHERE run_id=? AND draft_id IS NULL AND state IN ('queued','retry_wait','running')",now(),runId);
    event(db,runId,null,'cancelled','Cancellation requested. Saved drafts remain available.');
    return runView(requireRun(db,brandId,runId));
  });
}
export function retryJob(db:Db,brandId:string,jobId:string) {
  return db.transaction(() => {
    const job = requireJob(db,brandId,jobId);
    const error = nullable<StoredError>(job.error_json);
    if (job.state !== 'failed' || !error?.retryable) throw conflict('This job is not eligible for retry.');
    if (job.run_id && !job.draft_id) {
      const run = requireRun(db,brandId,job.run_id);
      if (!['failed','partial_complete'].includes(run.state)) throw conflict('This run cannot be retried.');
      if (run.calls_used >= run.calls_limit) throw conflict('This run has reached its provider request budget.');
      db.run("UPDATE runs SET state='queued',finished_at=NULL WHERE id=?",job.run_id);
    }
    if (job.calls_used >= job.calls_limit) throw conflict('This job has reached its provider request budget.');
    db.run("UPDATE step_jobs SET state='queued',max_attempts=attempts+1,available_at=?,finished_at=NULL WHERE id=?",now(),jobId);
    event(db,job.run_id,job.id,'retry','One manual retry queued.');
    return jobView(requireJob(db,brandId,jobId));
  });
}
export function ensureEditable(draft:DraftRow,base:string) {
  if (draft.status === 'posted') throw conflict('A manually posted draft is read-only.');
  if (draft.current_revision_id !== base) throw conflict('This draft has a newer revision. Reload before applying changes.');
}
export function currentDayStart(timezone:string) {
  return Temporal.Now.zonedDateTimeISO(timezone).startOfDay().toInstant().toString({fractionalSecondDigits:3});
}
export function plannedInstant(date:string,time:string,timezone:string) {
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new RangeError();
    return Temporal.PlainDateTime.from(date + 'T' + time).toZonedDateTime(timezone,{disambiguation:'reject'}).toInstant().toString({fractionalSecondDigits:3});
  } catch { throw new PublicError('invalid_planned_date','Choose a valid local date and time outside ambiguous daylight-saving intervals.',422); }
}
export const pageSchema = z.object({limit:z.coerce.number().int().min(1).max(100).default(30),offset:z.coerce.number().int().min(0).max(100_000).default(0)});
