import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowRight, Compass, FileText, Plus, RadioTower, X } from 'lucide-react';
import { formatNames, formats, platformNames, platforms, steps, stepLabels, terminalRuns } from '../shared/catalog.js';
import type { Platform, RunInput, Target } from '../shared/contracts.js';
import type { RunDetail, RunView } from '../server/store.js';
import { api, dateText, type Collection, useAction, useResource } from './client.js';
import { Empty, ErrorNote, EvidenceCards, Field, Header, JobLine, Link, Loading, Notice, Panel, PlatformMark, Status, useWorkspace } from './ui.js';
import { DraftList, runTitle } from './overview.js';
import type { Source } from './configuration.js';

type Manual = {title:string;url:string;note:string};
const blankSource = ():Manual => ({title:'',url:'',note:''});
export function Composer({discovery=false,starterTopic}:{discovery?:boolean;starterTopic?:string}) {
  const {boot,navigate} = useWorkspace();
  const sources = useResource<Collection<Source>>('/sources?limit=30');
  const action = useAction();
  const [targetMap,setTargets] = useState<Partial<Record<Platform,string>>>(() => starterTopic
    ? {linkedin:formats.linkedin[0]} : Object.fromEntries(boot.profile.platforms.map(platform => [platform,formats[platform][0]])));
  const [researchMode,setMode] = useState<'manual'|'research'>('research');
  const [sourceIds,setSourceIds] = useState<string[]|undefined>();
  const [manual,setManual] = useState<Manual[]>([]);
  const [search,setSearch] = useState(false);
  const [generateImage,setGenerateImage] = useState(false);
  const [auto,setAuto] = useState(false);
  const enabled = sources.data?.items.filter(source=>source.enabled) ?? [];
  const targets = Object.entries(targetMap).map(([platform,format])=>({platform,format})) as Target[];
  const selected = sourceIds ?? enabled.map(source => source.id);
  const isResearch = discovery || researchMode === 'research';
  const requests = 1 + targets.length * 4 + Number(isResearch && search) + Number(generateImage);
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key:string) => String(form.get(key) ?? '');
    const body:RunInput = {kind:discovery ? 'research':'content', topic:get('topic'),objective:get('objective'),audience:get('audience'),language:get('language'),
      region:get('region'),tone:get('tone'),context:get('context'),researchMode:isResearch ? 'research':'manual',days:Number(get('days')),
      sourceIds:selected,sources:manual.map(item => ({...item,url:item.url || undefined})), search:isResearch && search,autoSelect:!discovery && auto,generateImage:!discovery && generateImage,targets};
    void action.run(async () => {
      const run = await api<RunView>('/runs','POST',body);
      navigate('/runs/' + run.id + (discovery ? '' : '?open=studio'));
    });
  }
  return <><Header title={discovery ? 'Discover topics' : 'New content'} detail={discovery ? 'Gather evidence and compare angles before you start a draft.' : 'Give the workspace a direction, then choose the platforms you want to write for.'}
    actions={<Link className="button secondary" href={discovery ? '/runs' : '/trends'}>{discovery ? <RadioTower size={17}/> : <Compass size={17}/>} {discovery ? 'Run history' : 'Discover a topic'}</Link>}/>
    {!boot.config.text.ready && <Notice>Configure a text model to run this workflow. <Link href="/settings">Open settings</Link></Notice>}
    {boot.config.demo && <Notice>Demo mode uses deterministic writing fixtures. Configured research sources still follow your selections.</Notice>}
    <form className="form-layout" onSubmit={submit}>
      <div className="stack">
        <Panel title={discovery ? 'Research question' : 'Content direction'}>
          <div className="field-stack">
            <Field label={discovery ? 'Query' : 'Topic or brief'} hint={isResearch ? 'Leave blank to start from your brand interests.' : 'Enter the subject you want to write about.'}><input name="topic" defaultValue={starterTopic} maxLength={500} required={!isResearch} placeholder="e.g. How I keep a source trail for technical content"/></Field>
            {!discovery && <><Field label="Objective"><input name="objective" maxLength={1000} placeholder="What should the reader take away?"/></Field>
              <div className="grid-2"><Field label="Audience override"><input name="audience" maxLength={1000} placeholder={boot.profile.audience || 'Use brand audience'}/></Field><Field label="Tone override"><input name="tone" maxLength={500} placeholder={boot.profile.tone}/></Field></div>
              <Field label="Context and personal facts" hint="Include only details you are comfortable sending to the configured text provider."><textarea name="context" rows={4} maxLength={12000} placeholder="Product details, real observations, or claims to avoid"/></Field></>}
            <div className="grid-3"><Field label="Evidence window"><select name="days" defaultValue="30"><option value="7">Past 7 days</option><option value="30">Past 30 days</option><option value="90">Past 90 days</option><option value="365">Past year</option></select></Field>
              <Field label="Language"><input name="language" maxLength={100} placeholder={boot.profile.language}/></Field>
              <Field label="Region (optional)"><input name="region" maxLength={100} placeholder="e.g. IN or US"/></Field></div>
          </div>
        </Panel>
        <Panel title="Evidence" action={<Link className="text-link" href="/settings">Manage sources <ArrowRight size={15}/></Link>}>
          {!discovery && <div className="segmented" aria-label="Research mode">{(['research','manual'] as const).map(value => <button type="button" key={value} className={researchMode === value ? 'selected' : ''} onClick={()=>setMode(value)}>{value === 'research' ? 'Research sources' : 'Manual notes only'}</button>)}</div>}
          <ErrorNote error={sources.error}/>
          <div className="field-stack">
            {enabled.filter(source=>isResearch || source.kind==='manual').map(source => <label className="check-row" key={source.id}><input type="checkbox" checked={selected.includes(source.id)} onChange={e=>setSourceIds(e.target.checked ? [...selected,source.id] : selected.filter(id=>id!==source.id))}/><span>{source.title}<small>{source.kind === 'rss' ? 'RSS feed' : 'Manual source'}</small></span></label>)}
            {!enabled.length && !sources.loading && <p className="muted">Add a source note below, or configure reusable sources in Settings.</p>}
            {isResearch && <label className="check-row"><input type="checkbox" disabled={!boot.config.search.ready} checked={search} onChange={e=>setSearch(e.target.checked)}/><span>Include Brave Search<small>{boot.config.search.ready ? 'Sends the topic, niche, language, and region to Brave.' : 'Configure a Brave API key to enable search.'}</small></span></label>}
            {manual.map((source,i) => <div className="source-form" key={i}>
              <div className="row-between"><strong>Source note {i+1}</strong><button type="button" className="icon-button" aria-label={'Remove source note ' + (i+1)} onClick={()=>setManual(manual.filter((_,index)=>index!==i))}><X size={18}/></button></div>
              <div className="grid-2"><Field label="Source title"><input required value={source.title} maxLength={240} onChange={e=>setManual(patchAt(manual,i,{title:e.target.value}))}/></Field><Field label="Source URL"><input type="url" value={source.url} onChange={e=>setManual(patchAt(manual,i,{url:e.target.value}))}/></Field></div>
              <Field label="Evidence note"><textarea value={source.note} rows={3} maxLength={1800} onChange={e=>setManual(patchAt(manual,i,{note:e.target.value}))}/></Field>
            </div>)}
            {manual.length < 15 && <button type="button" className="secondary fit" onClick={()=>setManual([...manual,blankSource()])}><Plus size={17}/> Add source note</button>}
          </div>
        </Panel>
      </div>
      <div className="stack">
        <Panel title="Platforms and formats">
          <div className="target-list">{platforms.map(platform => <div className="target-item" key={platform}>
            <label><input type="checkbox" checked={Boolean(targetMap[platform])} onChange={e=>{
              const changed = {...targetMap};
              if (e.target.checked) changed[platform]=formats[platform][0]; else delete changed[platform];
              setTargets(changed);
            }}/><PlatformMark platform={platform} showName/></label>
            {targetMap[platform] && <select aria-label={platformNames[platform] + ' format'} value={targetMap[platform]} onChange={e=>setTargets({...targetMap,[platform]:e.target.value})}>
              {formats[platform].map(format => <option key={format} value={format}>{formatNames[format]}</option>)}</select>}</div>)}</div>
        </Panel>
        <Panel title="Run options">
          {!discovery && <div className="field-stack">
            <label className="check-row"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/><span>Auto-select the highest ranked angle<small>Otherwise the run pauses so you can choose.</small></span></label>
            <label className="check-row"><input type="checkbox" disabled={!boot.config.image.ready} checked={generateImage} onChange={e=>setGenerateImage(e.target.checked)}/><span>Generate one image<small>{boot.config.image.ready ? 'Sends the first platform’s visual prompt to OpenAI and may incur a charge.' : 'Text-only briefs included. Configure OpenAI to generate an image.'}</small></span></label>
          </div>}
          <div className="run-summary"><span>Estimated requests</span><strong>{discovery ? (1 + Number(search)) + ' before topic selection' : requests + ' before retries'}</strong></div>
          <p className="muted">{boot.config.demo ? 'The demo text adapter makes no AI provider calls.' : 'The text provider receives the brief, relevant evidence, writing samples, and brand settings. Usage may incur charges.'}</p>
          <ErrorNote error={action.error}/>
          <button className="primary full" disabled={action.busy || sources.loading || !targets.length || !boot.config.text.ready || requests > boot.config.budgets.calls}>{action.busy ? 'Queuing…' : discovery ? 'Discover topics' : 'Start content run'}<ArrowRight size={17}/></button>
          {requests > boot.config.budgets.calls && <p className="inline-error">Reduce platforms or optional calls to fit the configured budget of {boot.config.budgets.calls}.</p>}
        </Panel>
      </div>
    </form></>;
}
function patchAt<T>(items:T[],index:number,update:Partial<T>) { return items.map((value,i) => i === index ? {...value,...update} : value); }
const pollRun = (run:RunDetail) => !terminalRuns.includes(run.state) && run.state !== 'awaiting_topic';
export function RunPage({id}:{id:string}) {
  const {boot,navigate} = useWorkspace();
  const resource = useResource<RunDetail>('/runs/' + id,pollRun);
  const action = useAction();
  const [showEvidence,setShowEvidence] = useState(false);
  useEffect(() => { if (resource.data?.evidence.length) setShowEvidence(true); },[resource.data?.evidence.length]);
  useEffect(() => {
    const result = resource.data;
    if (!result || !['completed','partial_complete'].includes(result.state) || !result.drafts[0]) return;
    if (new URLSearchParams(window.location.search).get('open') !== 'studio') return;
    window.history.replaceState(window.history.state,'','/runs/' + id);
    navigate('/studio/' + result.drafts[0].id);
  },[resource.data,id,navigate]);
  if (!resource.data) return <><Header title="Run details"/><ErrorNote error={resource.error}/>{resource.loading && <Loading/>}</>;
  const run = resource.data;
  const done = terminalRuns.includes(run.state);
  const progress = run.jobs.filter(job => job.state === 'succeeded').length;
  const total = run.input.generateImage ? steps.length : steps.length-1;
  function change(path:string,body:unknown={}) { void action.run(async()=>{await api('/runs/' + id + path,'POST',body);resource.refresh();}); }
  return <><Header title={runTitle(run)} kicker={'Run ' + id.slice(0,8)} detail={'Started ' + dateText(run.created_at,boot.profile.timezone,true) + ' · ' + run.calls_used + ' of ' + run.calls_limit + ' provider requests reserved'}
    actions={<><Status value={run.state}/>{!done && <button className="secondary" disabled={action.busy} onClick={()=>change('/cancel')}>Cancel run</button>}
      {(done || run.state === 'awaiting_topic') && <button className="secondary" disabled={action.busy} onClick={()=>{
        if (window.confirm('Delete this run, its drafts, and their revision history?')) void action.run(async()=>{await api('/runs/' + id,'DELETE',{confirm:true});navigate('/runs');});
      }}>Delete run</button>}</>}/>
    <ErrorNote error={resource.error || action.error}/>
    {!!run.drafts.length && <Panel title="Saved drafts" className="section-gap"><DraftList items={run.drafts}/></Panel>}
    <div className="run-grid">
      <div className="stack">
      {!!run.candidates.length && <Panel title="Topic candidates" action={<span className="meta">Heuristic score / 100</span>}>
        <p className="muted">Scores use topical match (40), audience fit (25), freshness (20), and independent publisher groups (15).</p>
        {run.candidates.map(candidate => <article className={'candidate' + (run.selected_topic_id === candidate.id ? ' chosen' : '')} key={candidate.id}>
          <div className="row-between"><div><h3>{candidate.title}</h3><div className="meta">{candidate.angle}</div></div><div className="score" aria-label={'Score ' + candidate.score.total}>{candidate.score.total}</div></div>
          <p>{candidate.rationale.split('\n')[0]}</p>
          {candidate.limitations && <p className="muted">{candidate.limitations}</p>}
          <details className="score-detail"><summary>Scoring breakdown and evidence</summary>
            <div className="meta">Topical {candidate.score.topical}/40 · Audience {candidate.score.audience}/25 · Freshness {candidate.score.freshness}/20 · Diversity {candidate.score.diversity}/15</div>
            <p className="muted">{candidate.rationale.split('\n').slice(1).join(' ')}</p>
            <EvidenceCards items={run.evidence.filter(item=>candidate.evidenceIds.includes(item.id))}/>
          </details>
          {run.state === 'awaiting_topic' && <button className="secondary fit" disabled={action.busy} onClick={()=>change('/select-topic',{topicId:candidate.id})}>{run.input.kind === 'research' ? 'Create drafts from this topic' : 'Choose this angle'}<ArrowRight size={15}/></button>}
          {run.selected_topic_id === candidate.id && <Status value="selected"/>}
        </article>)}
      </Panel>}
      <Panel title="Research evidence" action={<button className="icon-button" aria-label={showEvidence ? 'Hide evidence' : 'Show evidence'} onClick={()=>setShowEvidence(!showEvidence)}><ArrowDown size={16}/></button>}>
        {run.events.filter(event => event.type === 'evidence_note').map(event => <Notice key={event.id}>{event.public_message}</Notice>)}
        {showEvidence ? <EvidenceCards items={run.evidence}/> : <p className="muted">{run.evidence.length} source records · {run.input.days}-day freshness window</p>}
      </Panel>
      </div>
      <Panel title="Workflow timeline">
        <div className="progress-summary"><progress max={total} value={progress}/><span>{progress} / {total} stages</span></div>
        {run.state === 'awaiting_topic' && <Notice>Choose a topic to continue.</Notice>}
        <ol className="jobs">{run.jobs.map(job => <JobLine job={job} key={job.id} actions={job.state === 'failed' && job.error?.retryable ?
          <button className="secondary small" disabled={action.busy} onClick={()=>change('/retry',{jobId:job.id})}>Retry step</button> : undefined}/>)}</ol>
        {steps.slice(run.jobs.length,total).map(step => <div className="pending-job" key={step}><FileText size={15}/>{stepLabels[step]}<span>Pending</span></div>)}
        {done && !run.drafts.length && <Empty title="No drafts saved" detail="Review the step outcomes and evidence above."/>}
      </Panel>
    </div></>;
}
