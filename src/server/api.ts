import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { once } from 'node:events';
import express, { type Request, type Response, type NextFunction } from 'express';
import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import { z } from 'zod';
import { id, imageSchema, profileSchema, runSchema, sampleSchema, sectionSchema, sourceSchema,
  terminalJobs, terminalRuns, tz, updateDraftSchema, webUrl } from '../shared/contracts.js';
import { plainText } from '../shared/formatting.js';
import { assetPath, assetTransaction, MAX_UPLOAD, prepareAsset, prune, removeFiles, requireAsset, saveAsset, type Asset } from './assets.js';
import { type Config, conflict, missing, PublicError, ready } from './config.js';
import { brand, Db, json, now, nullable, parse, snapshot, uuid, type Sample, type Snapshot } from './db.js';
import { feedUrl, normalizeUrl } from './research.js';
import { addRevision, cancelRun, claimIds, createRun, currentDayStart, draftDetail, ensureEditable, enqueue, evidenceFor, jobView, pageSchema,
  plannedInstant, requireDraft, requireJob, requireRun, retryJob, revision, runDetail, runView, selectTopic, submit, verifyRefs,
  type DraftRow, type JobRow, type RunRow, type SourceRow } from './store.js';

const scoped = (req:Request) => id.parse(req.params.id);
const schemaBody = <T>(schema:z.ZodType<T>,req:Request) => schema.parse(req.body);
const consent = z.object({consent:z.literal(true)});
const textReady = (cfg:Config) => { if (!ready(cfg).text.ready) throw new PublicError('text_unconfigured','Configure the text provider before starting this action.',409); };
const requestKey = (req:Request) => {
  const key = req.get('Idempotency-Key') ?? uuid();
  return z.string().min(8).max(120).regex(/^[a-zA-Z0-9_-]+$/).parse(key);
};
const sourcePublic = (source:SourceRow) => ({...source,enabled:Boolean(source.enabled)});
const apiHeaders = (req:Request,res:Response,next:NextFunction) => {
  res.set('Cache-Control','no-store');
  res.set('X-Request-Id',uuid());
  next();
};
export function hostGuard(cfg:Config) {
  const expected = new URL(cfg.APP_URL);
  const aliases = new Set([expected.host,'localhost:' + cfg.PORT,'127.0.0.1:' + cfg.PORT,'[::1]:' + cfg.PORT]);
  return (req:Request,res:Response,next:NextFunction) => {
    const host = req.get('Host')?.toLowerCase();
    if (!host || !aliases.has(host)) {
      res.status(403).json({error:{code:'invalid_host',message:'Request host is outside the configured app origin.',requestId:uuid()}});
      return;
    }
    next();
  };
}
function cookies(req:Request) { return req.get('Cookie')?.split(';').map(value => value.trim()) ?? []; }
const csrfCookie = 'almostsocial_csrf';
function csrfToken(req:Request) {
  const value = cookies(req).find(value => value.startsWith(csrfCookie + '='))?.slice(csrfCookie.length + 1);
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}
function csrf(cfg:Config) {
  const expected = new URL(cfg.APP_URL);
  const valid = new Set([expected.origin,...['localhost','127.0.0.1','[::1]'].map(host => 'http://' + host + ':' + cfg.PORT)]);
  return (req:Request,_res:Response,next:NextFunction) => {
    if (['GET','HEAD','OPTIONS'].includes(req.method)) { next(); return; }
    const origin = req.get('Origin');
    const cookie = csrfToken(req);
    const header = req.get('X-CSRF-Token');
    const originHost = origin && valid.has(origin) ? new URL(origin).host : null;
    if (!originHost || (originHost !== req.get('Host') && origin !== expected.origin) || !cookie || !header || header.length !== cookie.length ||
      Buffer.byteLength(header) !== cookie.length || !timingSafeEqual(Buffer.from(header),Buffer.from(cookie)))
      throw new PublicError('csrf','Request did not pass the same-origin security check. Reload the workspace.',403);
    next();
  };
}
const providersTest = z.object({provider:z.enum(['text','search','image']),consent:z.literal(true)});
const feedbackInput = z.object({kind:z.enum(['accept','reject','edit']),details:z.string().trim().min(1).max(1000),revisionId:id.optional()});
const assetAttachment = z.object({draftId:id});
const draftList = pageSchema.extend({
  platform:z.enum(['linkedin','x','instagram','youtube']).optional(), state:z.enum(['review','approved','posted']).optional(),
  q:z.string().trim().max(120).default(''), date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  from:z.iso.datetime().optional(), to:z.iso.datetime().optional(), planned:z.enum(['true','false']).optional(),
  fromToday:z.literal('true').optional(), unposted:z.literal('true').optional(),
});
const manualEvidence = z.object({title:z.string().trim().min(1).max(240),url:webUrl.optional(),note:z.string().trim().max(1800).default('')})
  .refine(data => Boolean(data.url || data.note),'Provide a source note or URL');
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function makeApi(cfg:Config,db:Db) {
  const router = express.Router();
  router.use(apiHeaders);
  router.use(csrf(cfg));
  router.use(express.json({limit:'400kb'}));
  router.get('/health',(_req,res) => {
    db.get('SELECT 1');
    res.json({status:'ok',version:ready(cfg).version});
  });
  router.get('/bootstrap',(req,res) => {
    const current = brand(db);
    const existing = csrfToken(req);
    const token = existing ?? createHash('sha256').update(uuid() + uuid()).digest('hex');
    if (!existing) {
      const secure = new URL(cfg.APP_URL).protocol === 'https:' && req.get('Host') !== 'localhost:' + cfg.PORT && req.get('Host') !== '127.0.0.1:' + cfg.PORT;
      res.cookie(csrfCookie,token,{httpOnly:true,sameSite:'strict',secure,path:'/'});
    }
    res.json({csrf:token,config:ready(cfg),profile:profileSchema.parse(parse(current.profile_json))});
  });
  router.get('/brand',(_req,res) => {
    const row = brand(db);
    res.json({id:row.id,profile:profileSchema.parse(parse(row.profile_json)),inferredStyle:nullable(row.inferred_style_json),inferredAt:row.inferred_at,
      feedback:db.all('SELECT id,kind,details,draft_revision_id,created_at FROM feedback WHERE brand_id=? ORDER BY rowid DESC LIMIT 100',row.id),
      jobs:db.all<JobRow>("SELECT * FROM step_jobs WHERE brand_id=? AND step_key='style' ORDER BY rowid DESC LIMIT 5",row.id).map(jobView)});
  });
  router.patch('/brand',(req,res) => {
    const data = schemaBody(profileSchema.partial().strict(),req);
    brand(db);
    const profile = db.transaction(() => {
      const current = brand(db,false);
      const updated = profileSchema.parse({...parse<Snapshot['profile']>(current.profile_json),...data});
      db.run('UPDATE brand_profiles SET profile_json=?,updated_at=? WHERE id=?',json(updated),now(),current.id);
      return updated;
    });
    res.json({profile});
  });
  router.delete('/brand',(req,res) => {
    schemaBody(z.object({confirm:z.literal('DELETE')}),req);
    const current = brand(db);
    const keys = db.transaction(() => {
      const assets = db.all<{storage_key:string}>('SELECT storage_key FROM assets WHERE brand_id=?',current.id);
      db.run('DELETE FROM brand_profiles WHERE id=?',current.id);
      return assets.map(asset => asset.storage_key);
    });
    removeFiles(cfg,keys);
    res.status(204).end();
  });
  router.get('/brand/samples',(req,res) => {
    const {limit,offset} = pageSchema.parse(req.query);
    res.json({items:db.all<Sample>('SELECT * FROM writing_samples WHERE brand_id=? ORDER BY rowid DESC LIMIT ? OFFSET ?',brand(db).id,limit,offset)});
  });
  router.post('/brand/samples',(req,res) => {
    const value = schemaBody(sampleSchema,req);
    const current = brand(db);
    const row = {id:uuid(),brand_id:current.id,...value,user_provided:1,created_at:now()};
    db.run('INSERT INTO writing_samples (id,brand_id,platform,text,user_provided,created_at) VALUES (?,?,?,?,?,?)',row.id,row.brand_id,row.platform,row.text,row.user_provided,row.created_at);
    res.status(201).json(row);
  });
  router.delete('/brand/samples/:id',(req,res) => {
    if (!db.run('DELETE FROM writing_samples WHERE id=? AND brand_id=?',scoped(req),brand(db).id).changes) throw missing('Writing sample');
    res.status(204).end();
  });
  router.post('/brand/style',(req,res) => {
    schemaBody(consent,req); textReady(cfg);
    const row = brand(db);
    const samples = snapshot(db,row).samples.map(sample => ({...sample,text:sample.text.slice(0,3000)}));
    if (!samples.length) throw new PublicError('no_samples','Add a writing sample before requesting a style suggestion.',409);
    const key = requestKey(req);
    const jobId = submit(db,row.id,'style',key,{samples},() => enqueue(db,cfg,{brandId:row.id, step:'style',key:row.id + ':style:' + key,input:{samples},calls:4}));
    res.status(202).json({id:jobId});
  });
  router.post('/brand/feedback',(req,res) => {
    const data = schemaBody(feedbackInput,req);
    const current = brand(db);
    if (data.revisionId && !db.get('SELECT r.id FROM revisions r JOIN drafts d ON d.id=r.draft_id WHERE r.id=? AND d.brand_id=?',data.revisionId,current.id)) throw missing('Revision');
    const fid = uuid();
    db.run('INSERT INTO feedback VALUES (?,?,?,?,?,?)',fid,current.id,data.revisionId ?? null,data.kind,data.details,now());
    res.status(201).json({id:fid});
  });
  router.delete('/brand/feedback/:id',(req,res) => {
    if (!db.run('DELETE FROM feedback WHERE id=? AND brand_id=?',scoped(req),brand(db).id).changes) throw missing('Feedback');
    res.status(204).end();
  });

  router.get('/sources',(req,res) => {
    const {limit,offset} = pageSchema.parse(req.query);
    res.json({items:db.all<SourceRow>('SELECT * FROM sources WHERE brand_id=? ORDER BY created_at LIMIT ? OFFSET ?',brand(db).id,limit,offset).map(sourcePublic)});
  });
  router.post('/sources',(req,res) => {
    const data = schemaBody(sourceSchema,req);
    if (data.kind === 'rss') feedUrl(data.url);
    const current = brand(db);
    const normalized = data.url ? normalizeUrl(data.url) : null;
    const sid = uuid();
    db.transaction(() => {
      if ((db.get<{count:number}>('SELECT count(*) AS count FROM sources WHERE brand_id=?',current.id)?.count ?? 0) >= 30) throw conflict('The workspace supports up to 30 sources.');
      if (data.kind === 'rss' && db.get("SELECT id FROM sources WHERE brand_id=? AND normalized_url=? AND kind='rss'",current.id,normalized)) throw conflict('This feed already exists.');
      db.run('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?,?,?,?)',sid,current.id,data.kind,data.title,data.url ?? null,normalized,data.note,Number(data.enabled),null,null,now());
    });
    res.status(201).json(sourcePublic(db.get<SourceRow>('SELECT * FROM sources WHERE id=?',sid)!));
  });
  router.patch('/sources/:id',(req,res) => {
    const sid = scoped(req), current = brand(db);
    const data = schemaBody(z.object({title:z.string().trim().min(1).max(240).optional(),url:webUrl.nullable().optional(),note:z.string().trim().max(12_000).optional(),enabled:z.boolean().optional()}).strict(),req);
    const result = db.transaction(() => {
      const existing = db.get<SourceRow>('SELECT * FROM sources WHERE id=? AND brand_id=?',sid,current.id);
      if (!existing) throw missing('Source');
      const updated = sourceSchema.parse({kind:existing.kind,title:data.title ?? existing.title,url:data.url === null ? undefined : data.url ?? existing.url ?? undefined,note:data.note ?? existing.note ?? '',enabled:data.enabled ?? Boolean(existing.enabled)});
      if (updated.kind === 'rss') feedUrl(updated.url);
      const normalized = updated.url ? normalizeUrl(updated.url) : null;
      if (updated.kind === 'rss' && db.get("SELECT id FROM sources WHERE brand_id=? AND normalized_url=? AND kind='rss' AND id!=?",current.id,normalized,sid)) throw conflict('This feed already exists.');
      const changedUrl = (updated.url ?? null) !== existing.url;
      db.run('UPDATE sources SET title=?,url=?,normalized_url=?,note=?,enabled=?,last_checked_at=?,error=? WHERE id=?',updated.title,updated.url ?? null,normalized,updated.note,Number(updated.enabled),changedUrl ? null : existing.last_checked_at,changedUrl ? null : existing.error,sid);
      return sourcePublic(db.get<SourceRow>('SELECT * FROM sources WHERE id=?',sid)!);
    });
    res.json(result);
  });
  router.delete('/sources/:id',(req,res) => {
    if (!db.run('DELETE FROM sources WHERE id=? AND brand_id=?',scoped(req),brand(db).id).changes) throw missing('Source');
    res.status(204).end();
  });

  router.post('/providers/test',(req,res) => {
    const data = schemaBody(providersTest,req);
    if (!ready(cfg)[data.provider].ready) throw new PublicError('provider_unconfigured','Configure this provider before testing it.',409);
    const current = brand(db),key = requestKey(req);
    const jobId = submit(db,current.id,'connection',key,data,() => enqueue(db,cfg,{brandId:current.id,step:'connection',key:current.id + ':connection:' + key,input:data,calls:1}));
    res.status(202).json({id:jobId});
  });
  router.get('/jobs/:id',(req,res) => res.json(jobView(requireJob(db,brand(db).id,scoped(req)))));
  router.post('/jobs/:id/retry',(req,res) => res.status(202).json(retryJob(db,brand(db).id,scoped(req))));
  router.post('/jobs/:id/cancel',(req,res) => {
    const current = brand(db), jobId = scoped(req);
    const result = db.transaction(() => {
      const job = requireJob(db,current.id,jobId);
      if (job.run_id && !job.draft_id) throw conflict('Cancel this step from its run.');
      if (!terminalJobs.includes(job.state)) db.run("UPDATE step_jobs SET state='cancelled',cancellation_requested=1,lease_until=NULL,lease_owner=NULL,finished_at=? WHERE id=?",now(),jobId);
      return jobView(requireJob(db,current.id,jobId));
    });
    res.json(result);
  });

  router.post('/runs',(req,res) => {
    const input = schemaBody(runSchema,req), current = brand(db);
    textReady(cfg);
    const config = ready(cfg);
    if (input.search && !config.search.ready) throw new PublicError('search_unconfigured','Configure Brave Search or turn off search for this run.',409);
    if (input.generateImage && !config.image.ready) throw new PublicError('image_unconfigured','Configure an image provider or leave image generation off.',409);
    if (input.sourceIds?.some(sid => !db.get('SELECT id FROM sources WHERE id=? AND brand_id=? AND enabled=1',sid,current.id))) throw missing('Enabled research source');
    const baseCalls = 1 + input.targets.length * 4 + Number(input.search) + Number(input.generateImage);
    if (baseCalls > cfg.MAX_RUN_CALLS) throw new PublicError('budget','This run needs at least ' + baseCalls + ' provider calls. Reduce platforms or update the request budget.',422);
    res.status(202).json(createRun(db,cfg,current,requestKey(req),input));
  });
  router.get('/runs',(req,res) => {
    const {limit,offset} = pageSchema.parse(req.query), current = brand(db);
    const rows = db.all<RunRow>('SELECT * FROM runs WHERE brand_id=? AND deleted_at IS NULL ORDER BY rowid DESC LIMIT ? OFFSET ?',current.id,limit+1,offset);
    res.json({items:rows.slice(0,limit).map(runView),hasMore:rows.length > limit});
  });
  router.get('/runs/:id',(req,res) => res.json(runDetail(db,requireRun(db,brand(db).id,scoped(req)))));
  router.post('/runs/:id/select-topic',(req,res) => res.status(202).json(selectTopic(db,cfg,brand(db).id,scoped(req),schemaBody(z.object({topicId:id}),req).topicId)));
  router.post('/runs/:id/cancel',(req,res) => res.json(cancelRun(db,brand(db).id,scoped(req))));
  router.post('/runs/:id/retry',(req,res) => {
    const current = brand(db), runId = scoped(req);
    const requested = schemaBody(z.object({jobId:id}),req);
    const job = requireJob(db,current.id,requested.jobId);
    if (job.run_id !== runId || job.draft_id) throw missing('Run step');
    res.status(202).json(retryJob(db,current.id,job.id));
  });
  router.delete('/runs/:id',(req,res) => {
    schemaBody(z.object({confirm:z.literal(true)}),req);
    const current = brand(db);
    const keys = db.transaction(() => {
      const run = requireRun(db,current.id,scoped(req));
      if (!terminalRuns.includes(run.state) && run.state !== 'awaiting_topic') throw conflict('Cancel this active run before deleting it.');
      db.run('DELETE FROM submissions WHERE brand_id=? AND (resource_id=? OR resource_id IN (SELECT id FROM step_jobs WHERE run_id=?))',current.id,run.id,run.id);
      db.run('DELETE FROM runs WHERE id=?',run.id);
      return prune(db,current.id);
    });
    removeFiles(cfg,keys);
    res.status(204).end();
  });

  router.get('/drafts',(req,res) => {
    const data = draftList.parse(req.query), current = brand(db);
    const safe = '%' + data.q.replace(/[\\%_]/g,'\\$&') + '%';
    const clauses:string[] = ['brand_id=?'];
    const args:(string|number)[] = [current.id];
    if (data.platform) { clauses.push('platform=?'); args.push(data.platform); }
    if (data.state) { clauses.push('status=?'); args.push(data.state); }
    if (data.q) { clauses.push("(title LIKE ? ESCAPE '\\' OR current_revision_id IN (SELECT id FROM revisions WHERE content_json LIKE ? ESCAPE '\\'))"); args.push(safe,safe); }
    if (data.date) { clauses.push("substr(created_at,1,10)=?"); args.push(data.date); }
    if (data.planned === 'true') clauses.push('planned_at IS NOT NULL');
    if (data.planned === 'false') clauses.push('planned_at IS NULL');
    if (data.unposted) clauses.push("status!='posted'");
    if (data.fromToday) { clauses.push('planned_at>=?'); args.push(currentDayStart(profileSchema.parse(parse(current.profile_json)).timezone)); }
    if (data.from) { clauses.push('planned_at>=?'); args.push(new Date(data.from).toISOString()); }
    if (data.to) { clauses.push('planned_at<?'); args.push(new Date(data.to).toISOString()); }
    const order = data.planned === 'true' ? 'planned_at ASC,rowid DESC' : 'updated_at DESC,rowid DESC';
    const drafts = db.all<DraftRow>('SELECT * FROM drafts WHERE ' + clauses.join(' AND ') + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?',...args,data.limit+1,data.offset);
    res.json({items:drafts.slice(0,data.limit),hasMore:drafts.length > data.limit});
  });
  router.get('/drafts/:id',(req,res) => res.json(draftDetail(db,requireDraft(db,brand(db).id,scoped(req)))));
  router.patch('/drafts/:id',(req,res) => {
    const data = schemaBody(updateDraftSchema,req), current = brand(db);
    if (data.reviewNow) textReady(cfg);
    const result = db.transaction(() => {
      const draft = requireDraft(db,current.id,scoped(req));
      ensureEditable(draft,data.baseRevisionId);
      if (data.content.platform !== draft.platform || data.content.format !== draft.format) throw conflict('A revision must retain its platform and format.');
      verifyRefs(claimIds(data.content),evidenceFor(db,draft.run_id));
      const base = revision(db,draft);
      const updatedId = addRevision(db,draft,data.content,base.brief,null,'user');
      if (data.reviewNow) enqueue(db,cfg,{draftId:draft.id,brandId:current.id,runId:draft.run_id,step:'review-draft',key:updatedId + ':review',input:{revisionId:updatedId},calls:4});
      return draftDetail(db,requireDraft(db,current.id,draft.id));
    });
    res.json(result);
  });
  router.delete('/drafts/:id',(req,res) => {
    schemaBody(z.object({confirm:z.literal(true)}),req);
    const current = brand(db);
    const keys = db.transaction(() => {
      const draft = requireDraft(db,current.id,scoped(req));
      db.run('DELETE FROM submissions WHERE brand_id=? AND resource_id IN (SELECT id FROM step_jobs WHERE draft_id=?)',current.id,draft.id);
      db.run('DELETE FROM drafts WHERE id=?',draft.id);
      return prune(db,current.id);
    });
    removeFiles(cfg,keys);
    res.status(204).end();
  });
  router.post('/drafts/:id/review',(req,res) => {
    const data = schemaBody(z.object({revisionId:id,consent:z.literal(true)}),req), current = brand(db);
    textReady(cfg);
    const key = requestKey(req), did = scoped(req);
    const jobId = submit(db,current.id,'review:' + did,key,data,() => {
      const draft = requireDraft(db,current.id,did);
      revision(db,draft,data.revisionId);
      return enqueue(db,cfg,{draftId:did,brandId:current.id,runId:draft.run_id,step:'review-draft',key:did + ':review:' + key,input:data,calls:4});
    });
    res.status(202).json({id:jobId});
  });
  router.post('/drafts/:id/regenerate',(req,res) => {
    const data = schemaBody(sectionSchema,req), current = brand(db), did = scoped(req), key = requestKey(req);
    textReady(cfg);
    const jobId = submit(db,current.id,'regenerate:' + did,key,data,() => {
      const draft = requireDraft(db,current.id,did);
      ensureEditable(draft,data.baseRevisionId);
      return enqueue(db,cfg,{draftId:did,brandId:current.id,runId:draft.run_id,step:'regenerate',key:did + ':regenerate:' + key,input:data,calls:4});
    });
    res.status(202).json({id:jobId});
  });
  router.post('/drafts/:id/approve',(req,res) => {
    const {revisionId} = schemaBody(z.object({revisionId:id}),req), current = brand(db);
    const result = db.transaction(() => {
      const draft = requireDraft(db,current.id,scoped(req));
      ensureEditable(draft,revisionId);
      db.run("UPDATE drafts SET approved_revision_id=?,status='approved',updated_at=? WHERE id=?",revisionId,now(),draft.id);
      return draftDetail(db,requireDraft(db,current.id,draft.id));
    });
    res.json(result);
  });
  router.post('/drafts/:id/plan',(req,res) => {
    const value = schemaBody(z.union([z.object({date:z.string().regex(datePattern),time:z.string().regex(/^\d\d:\d\d$/),timezone:tz}),z.object({clear:z.literal(true)})]),req);
    const instant = 'clear' in value ? null : plannedInstant(value.date,value.time,value.timezone);
    const current = brand(db);
    const result = db.transaction(() => {
      const draft = requireDraft(db,current.id,scoped(req));
      if (draft.status === 'posted') throw conflict('A manually posted draft is read-only.');
      db.run('UPDATE drafts SET planned_at=?,planned_timezone=?,updated_at=? WHERE id=?',instant,'clear' in value ? null : value.timezone,now(),draft.id);
      return draftDetail(db,requireDraft(db,current.id,draft.id));
    });
    res.json(result);
  });
  router.post('/drafts/:id/mark-posted',(req,res) => {
    const value = schemaBody(z.object({confirm:z.literal(true),url:webUrl.optional()}),req), current = brand(db);
    const result = db.transaction(() => {
      const draft = requireDraft(db,current.id,scoped(req));
      if (draft.status === 'posted' && draft.external_post_url === (value.url ?? null)) return draftDetail(db,draft);
      if (draft.status !== 'approved' || draft.approved_revision_id !== draft.current_revision_id) throw conflict('Approve the current revision before marking it posted.');
      db.run("UPDATE drafts SET status='posted',external_post_url=?,posted_at=?,updated_at=? WHERE id=?",value.url ?? null,now(),now(),draft.id);
      return draftDetail(db,requireDraft(db,current.id,draft.id));
    });
    res.json(result);
  });
  router.get('/drafts/:id/revisions',(req,res) => {
    const draft = requireDraft(db,brand(db).id,scoped(req));
    const {limit,offset} = pageSchema.parse(req.query);
    const ids = db.all<{id:string}>('SELECT id FROM revisions WHERE draft_id=? ORDER BY rowid DESC LIMIT ? OFFSET ?',draft.id,limit,offset);
    res.json({items:ids.map(item => revision(db,draft,item.id))});
  });
  router.post('/drafts/:id/revisions/:revisionId/restore',(req,res) => {
    const current = brand(db),did = scoped(req),rid = id.parse(req.params.revisionId);
    const {baseRevisionId} = schemaBody(z.object({baseRevisionId:id}),req);
    const updated = db.transaction(() => {
      const draft = requireDraft(db,current.id,did);
      ensureEditable(draft,baseRevisionId);
      const older = revision(db,draft,rid);
      addRevision(db,draft,older.content,older.brief,older.review,'restore');
      return draftDetail(db,requireDraft(db,current.id,did));
    });
    res.json(updated);
  });
  router.post('/drafts/:id/evidence',(req,res) => {
    const data = schemaBody(manualEvidence,req), current = brand(db), did = scoped(req);
    const result = db.transaction(() => {
      const draft = requireDraft(db,current.id,did);
      if (draft.status === 'posted') throw conflict('A manually posted draft is read-only.');
      const sourceId = uuid(),url = data.url ? normalizeUrl(data.url) : null;
      const hash = createHash('sha256').update((data.title + '\n' + data.note).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()).digest('hex');
      if (evidenceFor(db,draft.run_id).length >= 100) throw conflict('This run already has 100 evidence records.');
      const inserted = db.run("INSERT INTO evidence VALUES (?,?,?,?,?,?,NULL,?,'manual',?,?) ON CONFLICT DO NOTHING",sourceId,draft.run_id,null,url,data.title,data.note,now(),json({freshness:'undated'}),hash);
      if (!inserted.changes) throw conflict('This evidence already exists in the run.');
      const base = revision(db,draft);
      if (base.sourceRefs.length >= 40) throw conflict('This revision already references 40 sources.');
      addRevision(db,draft,{...base.content,sourceRefs:[...base.sourceRefs,sourceId]},base.brief,null,'user');
      return draftDetail(db,requireDraft(db,current.id,did));
    });
    res.status(201).json(result);
  });
  router.get('/drafts/:id/export',(req,res) => {
    const draft = requireDraft(db,brand(db).id,scoped(req));
    const data = revision(db,draft,req.query.revision ? id.parse(req.query.revision) : draft.current_revision_id);
    res.type('text/plain').attachment(draft.platform + '-draft.txt').send(plainText(data.content) + '\n');
  });

  router.post('/assets/upload',express.raw({type:'application/octet-stream',limit:MAX_UPLOAD}),async (req,res) => {
    const draftId = id.parse(req.query.draftId), current = brand(db);
    const altText = z.string().trim().min(1).max(500).parse(req.get('X-Asset-Alt') ? decodeURIComponent(req.get('X-Asset-Alt')!) : '');
    z.literal('owned').parse(req.get('X-Asset-Rights'));
    requireDraft(db,current.id,draftId);
    if (!Buffer.isBuffer(req.body)) throw new PublicError('asset_format','Use application/octet-stream for owned image uploads.',415);
    const image = await prepareAsset(req.body);
    const assetId = assetTransaction(db,files => {
      requireDraft(db,current.id,draftId);
      return saveAsset(db,cfg,files,current.id,draftId,image,{origin:'upload',altText});
    });
    res.status(201).json({id:assetId});
  });
  router.post('/assets/generate',(req,res) => {
    if (!ready(cfg).image.ready) throw new PublicError('image_unconfigured','Configure an image provider to generate images. Visual prompt export is available now.',409);
    const data = schemaBody(imageSchema,req), current = brand(db),key = requestKey(req);
    const jid = submit(db,current.id,'image:' + data.draftId,key,data,() => {
      const draft = requireDraft(db,current.id,data.draftId);
      return enqueue(db,cfg,{brandId:current.id,runId:draft.run_id,draftId:draft.id,step:'image',key:draft.id + ':image:' + key,input:data,calls:4});
    });
    res.status(202).json({id:jid});
  });
  router.get('/assets',(req,res) => {
    const {limit,offset} = pageSchema.parse(req.query);
    res.json({items:db.all<Asset>('SELECT * FROM assets WHERE brand_id=? ORDER BY rowid DESC LIMIT ? OFFSET ?',brand(db).id,limit,offset)
      .map(({storage_key:_key,sha256:_hash,provider_metadata_json:_metadata,...asset}) => asset)});
  });
  router.get('/assets/:id',(req,res) => {
    const asset = requireAsset(db,brand(db).id,scoped(req));
    const path = assetPath(cfg,asset.storage_key);
    if (!existsSync(path)) throw missing('Asset file');
    if (req.query.download === '1') res.attachment(asset.id + '.webp');
    res.type(asset.mime).sendFile(path,{acceptRanges:false,cacheControl:false});
  });
  router.post('/assets/:id/attach',(req,res) => {
    const data = schemaBody(assetAttachment,req), current = brand(db);
    db.transaction(() => {
      const asset = requireAsset(db,current.id,scoped(req));
      const draft = requireDraft(db,current.id,data.draftId);
      db.run('INSERT OR IGNORE INTO draft_assets VALUES (?,?,COALESCE((SELECT max(sort_order)+1 FROM draft_assets WHERE draft_id=?),0))',draft.id,asset.id,draft.id);
    });
    res.status(204).end();
  });
  router.delete('/assets/:id',(req,res) => {
    const data = schemaBody(z.object({draftId:id,confirm:z.literal(true)}),req), current = brand(db);
    const files = db.transaction(() => {
      const asset = requireAsset(db,current.id,scoped(req));
      requireDraft(db,current.id,data.draftId);
      if (!db.run('DELETE FROM draft_assets WHERE draft_id=? AND asset_id=?',data.draftId,asset.id).changes) throw missing('Attachment');
      return prune(db,current.id);
    });
    removeFiles(cfg,files);
    res.status(204).end();
  });

  router.get('/export',async (_req,res) => {
    const current = brand(db);
    // The database export has a consistent snapshot, with assets already normalized and named by UUID.
    const {assets,data} = db.transaction(() => {
      const rows = db.all<Asset>('SELECT * FROM assets WHERE brand_id=?',current.id);
      const sourceRows = db.all<SourceRow>('SELECT * FROM sources WHERE brand_id=?',current.id).map(sourcePublic);
      const runs = db.all<RunRow>('SELECT * FROM runs WHERE brand_id=? AND deleted_at IS NULL ORDER BY rowid',current.id).map(run => ({
        ...runDetail(db,run), brandSnapshot:parse<Snapshot>(run.brand_snapshot_json),
      }));
      const drafts = db.all<DraftRow>('SELECT * FROM drafts WHERE brand_id=? ORDER BY rowid',current.id).map(draft => draftDetail(db,draft));
      return {assets:rows,data:{version:ready(cfg).version,exportedAt:now(),brand:{...snapshot(db,current).profile,styleSuggestion:nullable(current.inferred_style_json)},
        samples:db.all('SELECT * FROM writing_samples WHERE brand_id=?',current.id),sources:sourceRows,
        feedback:db.all('SELECT * FROM feedback WHERE brand_id=?',current.id),runs,drafts,
        assets:rows.map(item => ({...item,file:'assets/' + item.id + '.webp'}))}};
    });
    const missingAsset = assets.some(asset => !existsSync(assetPath(cfg,asset.storage_key)));
    if (missingAsset) throw new PublicError('asset_missing','An asset file is missing from local storage. Restore it before exporting.',409);
    res.type('application/zip').attachment('almostsocial-export.zip');
    let zipError:unknown;
    const zip = new Zip((error,bytes,final) => {
      if (error) { zipError = error; return; }
      if (bytes.length) res.write(bytes);
      if (final) res.end();
    });
    const write = async (file:ZipPassThrough,bytes:Uint8Array,final:boolean) => {
      file.push(bytes,final);
      if (zipError) throw zipError;
      if (res.writableNeedDrain) {
        if (res.destroyed) throw new Error('Export disconnected');
        await once(res,'drain',{signal:AbortSignal.timeout(30_000)});
      }
    };
    try {
      const manifest = new ZipPassThrough('workspace.json');
      zip.add(manifest);
      await write(manifest,strToU8(JSON.stringify(data,null,2)),true);
      for (const asset of assets) {
        const file = new ZipPassThrough('assets/' + asset.id + '.webp');
        zip.add(file);
        for await (const chunk of createReadStream(assetPath(cfg,asset.storage_key))) await write(file,chunk,false);
        await write(file,new Uint8Array(),true);
      }
      zip.end();
    } catch (error) {
      zip.terminate();
      if (res.headersSent) res.destroy();
      else throw error;
    }
  });
  router.use((_req,_res) => { throw missing('API route'); });
  return router;
}
export function apiError(error:unknown,_req:Request,res:Response,_next:NextFunction) {
  if (res.headersSent) { res.destroy(); return; }
  let problem = error instanceof PublicError ? error : null;
  if (error instanceof z.ZodError) problem = new PublicError('validation',error.issues.slice(0,4).map(issue => [issue.path.join('.'),issue.message].filter(Boolean).join(' · ')).join(' / '),422);
  if (!problem && error && typeof error === 'object' && 'type' in error) {
    if (error.type === 'entity.too.large') problem = new PublicError('request_size','Request exceeds the permitted size.',413);
    if (error.type === 'entity.parse.failed') problem = new PublicError('validation','Request body contains invalid JSON.',400);
  }
  if (!problem) console.error('Request failed',res.getHeader('X-Request-Id'),error instanceof Error ? error.name : 'unknown');
  const final = problem ?? new PublicError('internal','The request failed. Check the local server logs.',500);
  res.status(final.status).json({error:{code:final.code,message:final.message,requestId:res.getHeader('X-Request-Id') ?? uuid(),retryable:final.retryable}});
}
