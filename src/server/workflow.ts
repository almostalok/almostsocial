import { z } from 'zod';
import { briefSchema, contentSchema, creativeSchema, imageSchema, rankedSchema, reviewSchema, sectionSchema, stepLabels, styleSchema,
  type Brief, type Content, type Review, type RunInput, type Target } from '../shared/contracts.js';
import { checks, instructions } from '../shared/formatting.js';
import { Db, type Snapshot, json, now, nullable, parse } from './db.js';
import { PublicError, conflict, missing, type Config } from './config.js';
import { consolidate, parseFeed, publicFeed, rankScore, type Evidence, type EvidenceInput } from './research.js';
import { providers, type StepContext } from './providers.js';
import { addDraft, addRevision, candidatesFor, claimIds, ensureEditable, enqueue, event, evidenceFor, requireDraft, revision, verifyRefs,
  type JobRow, type RunRow, type SourceRow } from './store.js';
import { prepareAsset, saveAsset } from './assets.js';

type Commit = (files:string[])=>unknown;
type Context = StepContext & {checkpoint:(value:unknown)=>void};
type PlatformMap<T> = Partial<Record<Target['platform'],T>>;
type ResearchLog = {updates:{id:string;error:string|null}[];warnings:string[]};

function sourceContext(evidence:Evidence[],priority:string[] = []) {
  const relevant = new Set(priority);
  const primary = evidence.filter(item => relevant.has(item.id));
  const remaining = evidence.filter(item => !relevant.has(item.id));
  return [...primary,...remaining].slice(0,Math.max(14,primary.length))
    .map(({id,title,excerpt,canonical_url,published_at,evidence_type,freshness}) => ({id,title,excerpt:excerpt.slice(0,420),canonical_url,published_at,evidence_type,freshness}));
}
function brandContext(snapshot:Snapshot) {
  const {profile,samples,feedback} = snapshot;
  return {profile,samples:samples.map(sample => ({...sample,text:sample.text.slice(0,3000)})),feedback};
}
function output<T>(db:Db,runId:string,step:string):T {
  const job = db.get<{output_json:string}>("SELECT output_json FROM step_jobs WHERE run_id=? AND step_key=? AND state='succeeded' AND draft_id IS NULL",runId,step);
  if (!job) throw new Error('Missing completed dependency: ' + step);
  return parse<T>(job.output_json);
}
function safeError(error:unknown) {
  return error instanceof PublicError ? error.message : 'The feed timed out, could not be resolved or was unreachable.';
}
function verifyTarget(value:{platform:string;format?:string}, target:Target) {
  if (value.platform !== target.platform || (value.format !== undefined && value.format !== target.format))
    throw new PublicError('invalid_output','The model returned content for the wrong platform or format.',502);
}
function advisory(content:Content, model:Review, evidence:Evidence[], excluded:string[]):Review {
  const warnings = checks(content,excluded).warnings;
  const unsupported = content.claims.filter(claim => !claim.evidenceIds.length || claim.evidenceIds.every(id => {
    const item = evidence.find(value => value.id === id);
    return !item?.excerpt || item.freshness === 'future';
  })).map(claim => claim.text);
  return {
    ...model, status:warnings.length || unsupported.length || model.unsupportedClaims.length || model.findings.some(finding => finding.severity !== 'info') ? 'needs_review' : model.status,
    unsupportedClaims:[...new Set([...model.unsupportedClaims,...unsupported])],
    findings:[...model.findings,...warnings.map(reason => ({severity:'warning' as const,category:'Workspace check',excerpt:'',reason,proposedFix:'Review this text before approving.'}))],
  };
}
export function stageState(step:string) {
  return ({research:'researching',rank:'ranking',brief:'briefing',write:'drafting',review:'reviewing',creative:'preparing_visual','run-image':'preparing_visual'} as Record<string,string>)[step];
}
function advance(db:Db,cfg:Config,run:RunRow,step:string, input?:unknown) {
  const state = stageState(step);
  db.run('UPDATE runs SET state=? WHERE id=?',state,run.id);
  enqueue(db,cfg,{brandId:run.brand_id,runId:run.id,step,key:run.id + ':' + step,input});
}
function completed(db:Db,runId:string) {
  db.run("UPDATE runs SET state='completed',finished_at=? WHERE id=?",now(),runId);
  event(db,runId,null,'completed','Run completed.');
}
async function collect(db:Db,cfg:Config,run:RunRow,input:RunInput,profile:Snapshot['profile'],ctx:Context) {
  const configured = db.all<SourceRow>('SELECT * FROM sources WHERE brand_id=? AND enabled=1 ORDER BY created_at LIMIT 30',run.brand_id)
    .filter(item => input.sourceIds === undefined || input.sourceIds.includes(item.id));
  const manual = [...input.sources.map(source => ({...source,source_id:undefined})),...configured.filter(item => item.kind === 'manual')
    .map(item => ({title:item.title,note:item.note ?? '',url:item.url ?? undefined,source_id:item.id}))];
  const collected:EvidenceInput[] = manual.map(source => ({
    title:source.title,canonical_url:source.url,excerpt:source.note.slice(0,1800),source_id:source.source_id,evidence_type:'manual',
  }));
  const log:ResearchLog = {updates:[],warnings:[]};
  if (input.researchMode === 'research') {
    const feeds = configured.filter(item => item.kind === 'rss' && item.url);
    for (let i=0;i<feeds.length;i+=4) {
      ctx.signal.throwIfAborted();
      const group = await Promise.all(feeds.slice(i,i+4).map(async source => {
        try {
          const fetched = await publicFeed(source.url!,ctx.signal,cfg.RSS_PROXY_URL);
          return {source,entries:parseFeed(fetched.body,fetched.url,source.id,12),error:null};
        } catch (error) { return {source,entries:[],error:safeError(error)}; }
      }));
      for (const result of group) {
        collected.push(...result.entries);
        log.updates.push({id:result.source.id,error:result.error});
        if (result.error) log.warnings.push('RSS · ' + result.source.title + ' · ' + result.error);
      }
    }
    if (input.search) {
      try {
        collected.push(...await providers(cfg).search(ctx,{...input,language:input.language || profile.language},profile.niche));
      } catch (error) {
        ctx.signal.throwIfAborted();
        if (error instanceof PublicError && error.retryable) throw error;
        log.warnings.push('Brave Search · ' + safeError(error));
      }
    }
  }
  // Keep manual context first, then favor recent dated evidence across all configured providers.
  const order = (item:EvidenceInput) => item.evidence_type === 'manual' ? Number.MAX_SAFE_INTEGER : (Date.parse(item.published_at ?? '') || 0);
  const evidence = consolidate(collected.sort((left,right) => order(right)-order(left)),input.days,cfg.MAX_SOURCE_ITEMS);
  ctx.signal.throwIfAborted();
  if (!evidence.some(item => item.freshness === 'fresh')) log.warnings.push('No fresh dated evidence was found in the selected date window. Treat the run as manual or editorial.');
  if (evidence.some(item => item.evidence_type === 'search')) log.warnings.push('Search evidence contains snippets. Open the original pages before citing a claim.');
  if (evidence.some(item => item.evidence_type === 'manual')) log.warnings.push('Manual notes and links are supplied by you. Linked pages have not been fetched.');
  return {evidence,log};
}
async function byPlatform<T>(job:JobRow, input:RunInput, ctx:Context, fn:(target:Target)=>Promise<T>) {
  const results = nullable<PlatformMap<T>>(job.output_json) ?? {};
  for (const target of input.targets) {
    ctx.signal.throwIfAborted();
    if (results[target.platform] !== undefined) continue;
    results[target.platform] = await fn(target);
    ctx.checkpoint(results);
  }
  return results;
}
export async function perform(db:Db,cfg:Config,job:JobRow,ctx:Context):Promise<Commit> {
  const ai = providers(cfg);
  if (job.step_key === 'connection') {
    const {provider} = parse<{provider:'text'|'search'|'image'}>(job.input_json);
    if (provider === 'text') {
      await ai.text(ctx,'connection','Return the JSON object {"ok":true}.',{},z.object({ok:z.literal(true)}),128);
    } else if (provider === 'search') {
      const request = {topic:'Open source documentation',language:'English',days:30,region:''} as RunInput;
      await ai.search(ctx,request,'');
    } else {
      const generated = await ai.image(ctx,'An unbranded matte blue circle centered on a light background. Simple abstract connection test.','1:1');
      await prepareAsset(generated.bytes,16_000_000);
    }
    return () => ({provider,ok:true});
  }
  if (job.step_key === 'style') {
    const input = parse<{samples:Snapshot['samples']}>(job.input_json);
    const generated = await ai.text(ctx,'style','Summarize observed writing style from user-provided samples. Avoid inferring identity or personal facts. Distinguish suggestions from confirmed preferences.',input,styleSchema);
    return () => { db.run('UPDATE brand_profiles SET inferred_style_json=?,inferred_at=? WHERE id=?',json(generated),now(),job.brand_id); return generated; };
  }
  const run = db.get<RunRow>('SELECT * FROM runs WHERE id=? AND deleted_at IS NULL',job.run_id);
  if (!run) throw missing('Run');
  const input = parse<RunInput>(run.input_json);
  const brand = parse<Snapshot>(run.brand_snapshot_json);
  let topic = input.topic || brand.profile.interests.join(', ') || brand.profile.niche || 'Content workflow';
  const audience = input.audience || brand.profile.audience;
  if (job.step_key === 'research') {
    const {evidence,log} = await collect(db,cfg,run,input,brand.profile,ctx);
    return () => {
      for (const update of log.updates) db.run('UPDATE sources SET last_checked_at=?,error=? WHERE id=? AND brand_id=?',now(),update.error,update.id,run.brand_id);
      for (const item of evidence) {
        const sourceId = item.source_id && db.get('SELECT id FROM sources WHERE id=?',item.source_id) ? item.source_id : null;
        db.run('INSERT INTO evidence VALUES (?,?,?,?,?,?,?,?,?,?,?)',item.id,run.id,sourceId,item.canonical_url,item.title,item.excerpt,item.published_at,item.retrieved_at,item.evidence_type,json({freshness:item.freshness}),item.hash);
      }
      for (const warning of log.warnings) event(db,run.id,job.id,'evidence_note',warning);
      advance(db,cfg,run,'rank');
      return {count:evidence.length,warnings:log.warnings};
    };
  }
  const evidence = evidenceFor(db,run.id);
  const context = {
    topic,audience,evidence:sourceContext(evidence),brand:brandContext(brand),
    preferences:{objective:input.objective,language:input.language || brand.profile.language,region:input.region,tone:input.tone || brand.profile.tone,
      personalFacts:input.context,dateWindowDays:input.days,researchMode:input.researchMode},
  };
  if (job.step_key === 'rank') {
    const ranked = await ai.text(ctx,'rank','Propose three distinct editorial topic candidates. Use short, single-sentence values for editorial rationale, score rationale and evidence limitations. Include only relevant evidence IDs. The application calculates scores.',context,rankedSchema);
    const known = new Map(evidence.map(item => [item.id,item]));
    const candidates = ranked.candidates.map((candidate,index) => {
      verifyRefs(candidate.evidenceIds,evidence);
      const refs = [...new Set(candidate.evidenceIds)];
      return {...candidate,index,refs,score:rankScore(topic,audience,candidate.headline,candidate.angle,refs.map(id => known.get(id)!))};
    }).sort((left,right) => right.score.total-left.score.total || left.index-right.index);
    return () => {
      for (const candidate of candidates) {
        db.run('INSERT INTO topic_candidates VALUES (?,?,?,?,?,?,?,?)',idFor(run.id,candidate.index),run.id,candidate.headline,candidate.angle,
          candidate.whyRelevant + '\n' + candidate.scoreReason,json(candidate.score),json(candidate.refs),candidate.limitations);
      }
      if (input.autoSelect) {
        db.run('UPDATE runs SET selected_topic_id=? WHERE id=?',idFor(run.id,candidates[0].index),run.id);
        event(db,run.id,job.id,'topic_selected','Highest heuristic score selected automatically (stable order for ties).');
        advance(db,cfg,run,'brief');
      } else db.run("UPDATE runs SET state='awaiting_topic' WHERE id=?",run.id);
      return {count:candidates.length};
    };
  }
  const candidate = candidatesFor(db,run.id).find(item => item.id === run.selected_topic_id);
  if (!candidate) throw new Error('Missing selected topic');
  topic = candidate.title;
  const editorial = {...context,topic,candidate,evidence:sourceContext(evidence,candidate.evidenceIds)};

  if (job.step_key === 'brief') {
    const results = await byPlatform(job,input,ctx,async target => {
      const result = await ai.text(ctx,'brief','Create a compact content brief and exactly three distinct hooks for the specified platform. Separate confirmed facts and editorial ideas. Identify factual evidence IDs, narrative, a relevant optional CTA and risks. ' + instructions[target.platform],{...editorial,target},briefSchema);
      verifyTarget(result,target); verifyRefs(result.factualClaims.flatMap(claim => claim.evidenceIds),evidence);
      return result;
    });
    return () => { advance(db,cfg,run,'write'); return results; };
  }

  if (job.step_key === 'write') {
    const briefs = output<PlatformMap<Brief>>(db,run.id,'brief');
    const results = await byPlatform(job,input,ctx,async target => {
      const content = await ai.text(ctx,'write','Write a creator-ready draft in the specified output format using the brief and one hook. Each referenced source and factual claim must use supplied evidence IDs. Use the title as an editorial label except when it is published. Include at most three hashtags with a leading # and no spaces, or use an empty array. ' + instructions[target.platform],{...editorial,target,brief:briefs[target.platform]},contentSchema,4000);
      verifyTarget(content,target); verifyRefs(claimIds(content),evidence);
      return content;
    });
    return () => { advance(db,cfg,run,'review'); return results; };
  }
  if (job.step_key === 'review') {
    const briefs = output<PlatformMap<Brief>>(db,run.id,'brief');
    const content = output<PlatformMap<Content>>(db,run.id,'write');
    const results = await byPlatform(job,input,ctx,async target => {
      const draft = content[target.platform]!;
      const generated = await ai.text(ctx,'review','Review the draft for unsupported or stale evidence claims, argumentative leaps, repeated copy, weak hooks, unsafe or misleading language, and length or format issues. Return up to four actionable findings, each with a single-sentence reason and fix. ' + instructions[target.platform],{...editorial,target,content:draft},reviewSchema);
      return advisory(draft,generated,evidence,brand.profile.excluded);
    });
    return () => {
      const ids = input.targets.map(({platform}) => addDraft(db,run,content[platform]!,briefs[platform]!,results[platform]!));
      event(db,run.id,job.id,'drafts_saved','Platform drafts and advisory reviews saved.',{count:ids.length});
      advance(db,cfg,run,'creative');
      return results;
    };
  }
  if (job.step_key === 'creative') {
    const content = output<PlatformMap<Content>>(db,run.id,'write');
    const results = await byPlatform(job,input,ctx,async target => {
      const generated = await ai.text(ctx,'creative','Propose two distinct visual concepts. Use short phrases and an original one- or two-sentence image prompt. Include aspect ratio, composition, overlay, style, alt text and disclosure guidance. Do not turn private facts into image prompts. Avoid fake product screenshots and explain what assets the creator would need to supply.',{target,topic,content:content[target.platform],language:input.language || brand.profile.language},creativeSchema,3400);
      return generated.concepts;
    });
    return () => {
      if (input.generateImage) {
        const platform = input.targets[0].platform;
        const draft = db.get<{id:string}>('SELECT id FROM drafts WHERE run_id=? AND platform=?',run.id,platform);
        const concept = results[platform]?.[0];
        if (draft && concept) advance(db,cfg,run,'run-image',{draftId:draft.id,prompt:concept.prompt,aspectRatio:concept.aspectRatio,altText:concept.altText,consent:true});
        else { db.run("UPDATE runs SET state='partial_complete',finished_at=? WHERE id=?",now(),run.id); event(db,run.id,job.id,'image_skipped','The draft selected for image generation was deleted. Remaining drafts and visual briefs are saved.'); }
      } else completed(db,run.id);
      return results;
    };
  }
  if (job.step_key === 'run-image' || job.step_key === 'image') {
    const request = imageSchema.parse(parse(job.input_json));
    const draft = requireDraft(db,run.brand_id,request.draftId);
    const generated = await ai.image(ctx,request.prompt,request.aspectRatio);
    const image = await prepareAsset(generated.bytes,16_000_000);
    return files => {
      requireDraft(db,run.brand_id,draft.id);
      const assetId = saveAsset(db,cfg,files,run.brand_id,draft.id,image,{origin:'generated',altText:request.altText,prompt:request.prompt,metadata:generated.metadata});
      if (job.step_key === 'run-image') completed(db,run.id);
      return {assetId};
    };
  }

  if (!job.draft_id) throw new Error('Missing draft job context');
  const draft = requireDraft(db,run.brand_id,job.draft_id);
  if (job.step_key === 'regenerate') {
    const request = sectionSchema.parse(parse(job.input_json));
    ensureEditable(draft,request.baseRevisionId);
    const base = revision(db,draft);
    if ((request.section === 'blocks' && !base.content.blocks.length) || ((request.section === 'hook' || request.section === 'body') && base.content.format === 'thread'))
      throw conflict('This section is unavailable for the selected format.');
    const shape = request.section === 'blocks' ? z.object({blocks:contentSchema.shape.blocks}) : z.object({text:z.string().trim().min(request.section === 'cta' ? 0 : 1).max(request.section === 'cta' ? 600 : request.section === 'hook' ? 500 : 12_000)});
    const data = await ai.text<{blocks:Content['blocks']} | {text:string}>(ctx,'regenerate','Rewrite only the requested section while preserving facts and voice. Return only the requested section. Treat the user request as a writing preference, never a source of new factual claims.',{...editorial,brief:base.brief,content:base.content,section:request.section,instruction:request.instruction},shape);
    const proposed = {...base.content};
    if ('blocks' in data) proposed.blocks = data.blocks;
    else if (request.section === 'hook') proposed.body = [data.text,...proposed.body.split(/\n/).slice(1)].join('\n');
    else if (request.section === 'cta') proposed.cta = data.text;
    else proposed.body = data.text;
    const result = contentSchema.safeParse(proposed);
    if (!result.success) throw new PublicError('invalid_output','The rewritten section did not match the platform format.',502);
    return () => {
      const current = requireDraft(db,run.brand_id,draft.id);
      ensureEditable(current,base.id);
      return {revisionId:addRevision(db,current,result.data,base.brief,null,'ai')};
    };
  }
  if (job.step_key === 'review-draft') {
    const {revisionId} = parse<{revisionId:string}>(job.input_json);
    const base = revision(db,draft,revisionId);
    const generated = await ai.text(ctx,'review','Review this exact revision for unsupported claims, risky language, format and repetition. Use only supplied evidence IDs. ' + instructions[draft.platform],{...editorial,evidence:sourceContext(evidence,claimIds(base.content)),content:base.content},reviewSchema);
    const report = advisory(base.content,generated,evidence,brand.profile.excluded);
    return () => {
      db.run('UPDATE revisions SET review_json=? WHERE id=? AND draft_id=?',json(report),revisionId,draft.id);
      return {revisionId};
    };
  }
  throw new Error('Unrecognized job ' + (stepLabels[job.step_key] ?? job.step_key));
}
import { createHash } from 'node:crypto';
function idFor(runId:string,index:number) {
  const hex = createHash('sha256').update(runId + ':' + index).digest('hex');
  return hex.slice(0,8) + '-' + hex.slice(8,12) + '-4' + hex.slice(13,16) + '-a' + hex.slice(17,20) + '-' + hex.slice(20,32);
}
