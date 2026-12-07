import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardCheck, Copy, Download, Ellipsis, FileText, History, Image, PenLine, Plus, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react';
import { formatNames, platformNames, terminalJobs, terminalRuns } from '../shared/catalog.js';
import type { Concept, Content } from '../shared/contracts.js';
import { checks, plainText } from '../shared/formatting.js';
import type { DraftDetail, DraftRow, Revision } from '../server/store.js';
import { activeJobs, api, copy, dateText, downloadText, localParts, type Collection, useAction, useResource } from './client.js';
import { Empty, ErrorNote, EvidenceCards, Field, Header, JobLine, Link, Loading, Notice, Pager, Panel, PlatformMark, Status, useWorkspace } from './ui.js';

const pollDraft = (data:DraftDetail) => activeJobs(data.jobs) || (!terminalRuns.includes(data.runState) && data.runState !== 'awaiting_topic');
type Commit = (value:DraftDetail)=>void;
type Action = ReturnType<typeof useAction>;
function DraftJobs({draft,action,refresh}:{draft:DraftDetail;action:Action;refresh:()=>void}) {
  if (!draft.jobs.length) return null;
  return <Panel title="Draft jobs"><ol className="jobs">{draft.jobs.slice(0,8).map(job=><JobLine key={job.id} job={job} actions={!terminalJobs.includes(job.state) ?
    <button className="secondary small" disabled={action.busy} onClick={()=>void action.run(async()=>{await api('/jobs/' + job.id + '/cancel','POST');refresh();})}>Cancel job</button> :
    job.state === 'failed' && job.error?.retryable ?
      <button className="secondary small" disabled={action.busy} onClick={()=>void action.run(async()=>{await api('/jobs/' + job.id + '/retry','POST');refresh();})}>Retry job</button> : undefined}/>)}</ol></Panel>;
}
export function Studio({id}:{id:string}) {
  const {boot,navigate,setUnsaved} = useWorkspace();
  const detail = useResource<DraftDetail>('/drafts/' + id,pollDraft);
  const action = useAction();
  const [pane,setPane] = useState<'write'|'review'>('write');
  const [edited,setEdited] = useState(false);
  useEffect(() => {
    setUnsaved(edited);
    if (!edited) return;
    const leave = (event:BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload',leave);
    return () => {
      setUnsaved(false);
      window.removeEventListener('beforeunload',leave);
    };
  },[edited,setUnsaved]);
  if (!detail.data) return <><Header title="Content studio"/><ErrorNote error={detail.error}/>{detail.loading && <Loading/>}</>;
  const draft = detail.data;
  const active = draft.status !== 'posted';
  function change(path:string,body:unknown,method='POST') {
    return action.run(async()=>detail.replace(await api<DraftDetail>('/drafts/' + id + path,method,body)));
  }
  return <><div className="page-back"><Link className="text-link" href="/drafts"><ArrowLeft size={16}/> Draft library</Link><Link className="text-link" href={'/runs/' + draft.run_id}>View run <ArrowRight size={15}/></Link></div>
    <Header title={draft.title} kicker={platformNames[draft.platform] + ' · ' + formatNames[draft.format] + (boot.config.demo ? ' · Demo output' : '')} actions={<>
      <Status value={draft.status}/><Link className="button secondary" href={'/visuals/' + id}><Image size={18}/> Visual studio</Link></>}/>
    <ErrorNote error={detail.error || action.error}/>
    {draft.variants.length > 1 && <nav className="platform-tabs" aria-label="Platform variants">
      {draft.variants.map(item=><Link key={item.id} href={'/studio/' + item.id} aria-current={item.id === id ? 'page' : undefined}><PlatformMark platform={item.platform} showName/></Link>)}</nav>}
    <div className="studio-switch" role="group" aria-label="Studio section">
      <button aria-pressed={pane === 'write'} onClick={()=>setPane('write')}><PenLine size={16}/> Write</button>
      <button aria-pressed={pane === 'review'} onClick={()=>setPane('review')}><ClipboardCheck size={16}/> Review &amp; plan</button>
    </div>
    <div className="studio-grid studio-workspace" data-pane={pane}>
      <div className="stack writing-pane">
        <Editor key={draft.current.id} draft={draft} commit={detail.replace} action={action} refresh={detail.refresh} onDirty={setEdited}/>
        <Panel title="Revision history" action={<History size={18} className="muted"/>}>
          <div className="item-list">{draft.revisions.map((rev,i)=><RevisionItem key={rev.id} revision={rev} number={draft.revisions.length-i}
            current={rev.id === draft.current.id} canRestore={active && !action.busy && !edited}
            onRestore={()=>void change('/revisions/' + rev.id + '/restore',{baseRevisionId:draft.current.id})}/>)}</div>
        </Panel>
      </div>
      <div className="stack review-pane">
        <ReviewPanel draft={draft} action={action} refresh={detail.refresh}/>
        <Panel title="Brief and evidence">
          <h3>{draft.current.brief.bigIdea}</h3>
          <dl className="brief"><dt>Objective</dt><dd>{draft.current.brief.objective || '—'}</dd><dt>Audience</dt><dd>{draft.current.brief.audience || '—'}</dd><dt>Narrative</dt><dd>{draft.current.brief.narrativeArc || '—'}</dd><dt>Risk notes</dt><dd>{draft.current.brief.riskNotes || '—'}</dd></dl>
          {!!draft.current.brief.factualClaims.length && <><h3>Claims to verify</h3><ul className="bullet-list">{draft.current.brief.factualClaims.map((claim,i)=><li key={i}>{claim.text} <small>{claim.evidenceIds.length} source references</small></li>)}</ul></>}
          <EvidenceCards items={draft.evidence.filter(item=>draft.current.sourceRefs.includes(item.id) || draft.current.brief.factualClaims.some(claim=>claim.evidenceIds.includes(item.id)))}/>
          <Link className="text-link" href={'/runs/' + draft.run_id}>All run evidence <ArrowRight size={15}/></Link>
          {active && <details className="profile-details">
            <summary>Add evidence</summary><form className="field-stack" onSubmit={e=>{
              e.preventDefault();const form=e.currentTarget;const data = new FormData(form);
              void action.run(async()=>{
                detail.replace(await api<DraftDetail>('/drafts/' + id + '/evidence','POST',{title:data.get('title'),url:data.get('url') || undefined,note:data.get('note')}));
                form.reset();
              });
            }}><Field label="Source title"><input name="title" required maxLength={240}/></Field><Field label="Source URL"><input name="url" type="url"/></Field><Field label="Source note"><textarea name="note" rows={3} maxLength={1800}/></Field><button className="secondary fit" disabled={action.busy || edited}>Attach evidence as revision</button>
              {edited && <p className="muted">Save your draft edits before attaching evidence.</p>}</form>
          </details>}
        </Panel>
        <Planning key={draft.planned_at ?? 'unplanned'} draft={draft} action={action} change={change}/>
        <DraftJobs draft={draft} action={action} refresh={detail.refresh}/>
        <Panel><div className="row-between"><div><h3>Delete draft</h3><p className="muted">Removes its revisions and unshared attachments.</p></div><button className="danger small" disabled={action.busy} onClick={()=>{
          if (window.confirm('Delete this draft and its revision history?')) void action.run(async()=>{await api('/drafts/' + id,'DELETE',{confirm:true});setUnsaved(false);navigate('/drafts');});
        }}><Trash2 size={15}/> Delete</button></div></Panel>
      </div>
    </div></>;
}
function RevisionItem({revision,number,current,canRestore,onRestore}:{revision:Revision;number:number;current:boolean;canRestore:boolean;onRestore:()=>void}) {
  const {boot} = useWorkspace();
  const [open,setOpen] = useState(false);
  return <details className="revision" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary><strong>Revision {number}</strong><span className="meta">{revision.author_type === 'ai' ? 'Generated' : revision.author_type === 'restore' ? 'Restored' : 'Edited'} · {dateText(revision.created_at,boot.profile.timezone,true)}</span>{current && <Status value="current"/>}</summary>
    {open && <><pre className="preview-text">{plainText(revision.content)}</pre>
      <div className="actions"><a className="button secondary small" href={'/api/drafts/' + revision.draft_id + '/export?revision=' + revision.id} download>Download revision</a>
        {!current && <button className="secondary small" disabled={!canRestore} onClick={onRestore}><RotateCcw size={15}/> Restore as new revision</button>}</div></>}
  </details>;
}
function Editor({draft,commit,action,refresh,onDirty}:{draft:DraftDetail;commit:Commit;action:Action;refresh:()=>void;onDirty:(dirty:boolean)=>void}) {
  const {boot} = useWorkspace();
  const [content,setContent] = useState(draft.current.content);
  const [preview,setPreview] = useState(false);
  const [copied,setCopied] = useState(false);
  const [section,setSection] = useState(content.format === 'thread' ? 'blocks' : 'hook');
  const [instruction,setInstruction] = useState('');
  const [feedback,setFeedback] = useState('');
  const [feedbackSaved,setFeedbackSaved] = useState(false);
  const dirty = JSON.stringify(content) !== JSON.stringify(draft.current.content);
  const editable = draft.status !== 'posted';
  const result = useMemo(()=>checks(content,boot.profile.excluded),[content,boot.profile.excluded]);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  },[dirty,onDirty]);
  const actionsDisabled = action.busy || !editable;
  const directDownload = !dirty && draft.status !== 'review';
  const exportUrl = '/api/drafts/' + draft.id + '/export?revision=' + draft.current.id;
  function update<K extends keyof Content>(key:K,value:Content[K]) { setContent({...content,[key]:value}); }
  function save(reviewNow=false) { void action.run(async()=>{
    const data = await api<DraftDetail>('/drafts/' + draft.id,'PATCH',{baseRevisionId:draft.current.id,content,reviewNow});
    commit(data);setContent(data.current.content);
    if (reviewNow) refresh();
  }); }
  function useHook(text:string) {
    if (content.format === 'thread') {
      update('blocks',content.blocks.map((block,i)=>i ? block : {...block,text}));
    } else {
      const rest = content.body.split('\n').slice(1).join('\n').trimStart();
      update('body',rest ? text + '\n\n' + rest : text);
    }
  }
  return <>
    <Panel title="Content editor" className="editor-panel" action={<div className="segmented compact" role="group" aria-label="Editor view"><button aria-pressed={!preview} className={!preview ? 'selected' : ''} onClick={()=>setPreview(false)}>Edit</button><button aria-pressed={preview} className={preview ? 'selected' : ''} onClick={()=>setPreview(true)}>Preview</button></div>}>
      {preview ? <><p className="meta">Illustrative text preview</p><pre className="preview-text large">{plainText(content)}</pre></> :
        <div className="field-stack">
          <Field label="Draft title"><input value={content.title} onChange={e=>update('title',e.target.value)} disabled={!editable} maxLength={240}/></Field>
          {content.format !== 'thread' && <Field label={draft.platform === 'linkedin' || draft.platform === 'x' ? 'Post text' : draft.platform === 'youtube' ? 'Video description' : 'Caption'}>
            <textarea className="body-editor" value={content.body} onChange={e=>update('body',e.target.value)} disabled={!editable} maxLength={12000} rows={8}/></Field>}
          {!!content.blocks.length && <div className="field-stack">{content.blocks.map((block,i)=><div className="source-form" key={i}>
            <div className="row-between"><strong>{content.format==='thread' ? 'Post':'Section'} {i+1}</strong>{editable && <button className="icon-button" aria-label={'Remove section ' + (i+1)} onClick={()=>update('blocks',content.blocks.filter((_,index)=>i!==index))}><Trash2 size={16}/></button>}</div>
            {content.format !== 'thread' && <Field label="Section heading"><input value={block.heading} maxLength={240} disabled={!editable} onChange={e=>update('blocks',content.blocks.map((current,index)=>index===i ? {...current,heading:e.target.value} : current))}/></Field>}
            <Field label={content.format === 'thread' ? 'Post ' + (i+1) + ' text' : 'Section ' + (i+1) + ' text'}><textarea value={block.text} maxLength={12000} disabled={!editable} rows={3} onChange={e=>update('blocks',content.blocks.map((current,index)=>index===i ? {...current,text:e.target.value} : current))}/></Field>
          </div>)}</div>}
          {editable && ['thread','carousel','reel','video'].includes(content.format) && <button className="secondary fit" onClick={()=>update('blocks',[...content.blocks,{heading:'',text:''}])}><Plus size={16}/> Add {content.format==='thread' ? 'post':'section'}</button>}
          <div className="grid-2"><Field label="Call to action"><input value={content.cta} disabled={!editable} onChange={e=>update('cta',e.target.value)} maxLength={600}/></Field>
            <Field label="Hashtags"><TagInput key={draft.current.id} tags={content.hashtags} disabled={!editable} onChange={value=>update('hashtags',value)}/></Field></div>
        </div>}
      {!!result.warnings.length && <ul className="warning-list">{result.warnings.map(warning=><li key={warning}>{warning}</li>)}</ul>}
      <footer className="editor-footer">
        <div className="editor-meta"><span>{result.measure}</span><span role="status" className={dirty ? 'edit-dirty' : 'edit-saved'}>{copied ? 'Copied to clipboard' : dirty ? 'Unsaved changes' : 'Saved revision'}</span></div>
        <div className="actions editor-actions">
          {editable && <button className="primary" disabled={actionsDisabled || !dirty} onClick={()=>save()}><Check size={17}/> Save revision</button>}
          {editable && draft.status === 'review' && <button className="secondary" disabled={actionsDisabled || dirty}
            onClick={()=>void action.run(async()=>commit(await api<DraftDetail>('/drafts/' + draft.id + '/approve','POST',{revisionId:draft.current.id})))}>Approve revision</button>}
          {directDownload && <a className="button secondary" href={exportUrl} download><Download size={16}/> Download text</a>}
          <details className="editor-more" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }} onKeyDown={event=>{
            if (event.key !== 'Escape' || !event.currentTarget.open) return;
            event.preventDefault();
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }}>
            <summary className="button secondary" aria-label="More draft actions"><Ellipsis size={17}/> More</summary>
            <div className="editor-menu">
              {editable && <button className="secondary" disabled={actionsDisabled || !dirty || !boot.config.text.ready} onClick={()=>save(true)}>
                <ClipboardCheck size={16}/> Save and request review
              </button>}
              <button className="secondary" disabled={action.busy} onClick={()=>void action.run(async()=>{await copy(plainText(content));setCopied(true);setTimeout(()=>setCopied(false),1700);})}>
                <Copy size={16}/> Copy text
              </button>
              {!directDownload && (dirty ? <button className="secondary" disabled title="Save your edits before downloading"><Download size={16}/> Download text</button>
                : <a className="button secondary" href={exportUrl} download><Download size={16}/> Download text</a>)}
            </div>
          </details>
        </div>
      </footer>
    </Panel>
    <Panel title="Hook variations" action={<Sparkles size={18} className="muted"/>}>
      {draft.current.brief.hooks.map((hook,index)=><div className="hook-row" key={index}><div><strong>{hook.text}</strong><p className="muted">{hook.technique} · {hook.whyItFits}</p>{hook.riskNotes && <p className="muted">{hook.riskNotes}</p>}</div>
        {editable && <button className="secondary small" onClick={()=>useHook(hook.text)}>Use hook</button>}</div>)}
      {editable && <details className="profile-details">
        <summary>Regenerate a section</summary>
        <form className="field-stack" onSubmit={e=>{
          e.preventDefault();void action.run(async()=>{await api('/drafts/' + draft.id + '/regenerate','POST',{baseRevisionId:draft.current.id,section,instruction});refresh();});
        }}><Field label="Section"><select value={section} onChange={e=>setSection(e.target.value)}>
          {content.format !== 'thread' && <><option value="hook">Opening hook</option><option value="body">Main text</option></>}
          <option value="cta">Call to action</option>{!!content.blocks.length && <option value="blocks">Structured sections</option>}</select></Field>
          <Field label="Direction or tone change"><input value={instruction} maxLength={1000} onChange={e=>setInstruction(e.target.value)} placeholder="e.g. Make the opening more concrete"/></Field>
          <button className="secondary fit" disabled={dirty || action.busy || !boot.config.text.ready}>Generate new revision</button>
          {dirty && <p className="muted">Save your edits before regenerating.</p>}
        </form>
      </details>}
    </Panel>
    <Panel title="Editorial feedback">
      <form className="field-stack" onSubmit={e=>{
        e.preventDefault();const values = new FormData(e.currentTarget);
        void action.run(async()=>{await api('/brand/feedback','POST',{kind:values.get('kind'),details:feedback,revisionId:draft.current.id});setFeedback('');setFeedbackSaved(true);});
      }}><Field label="Feedback type"><select name="kind"><option value="edit">Edit preference</option><option value="accept">Keep doing</option><option value="reject">Avoid doing</option></select></Field>
        <Field label="Preference for future drafts"><input value={feedback} maxLength={1000} required onChange={e=>{setFeedback(e.target.value);setFeedbackSaved(false);}}/></Field>
        <div className="actions"><button className="secondary" disabled={action.busy}>Save feedback</button>{feedbackSaved && <span role="status" className="success-text"><Check size={15}/> Saved</span>}</div></form>
    </Panel>
  </>;
}
function TagInput({tags,disabled,onChange}:{tags:string[];disabled:boolean;onChange:(tags:string[])=>void}) {
  const [input,setInput] = useState(tags.join(' '));
  return <input value={input} disabled={disabled} onChange={e=>{setInput(e.target.value);onChange(e.target.value.trim().split(/[\s,]+/).filter(Boolean));}}/>;
}
function ReviewPanel({draft,action,refresh}:{draft:DraftDetail;action:Action;refresh:()=>void}) {
  const {boot} = useWorkspace();
  const review = draft.current.review;
  return <Panel title="Advisory review" action={review && <Status value={review.status}/>}>
    {review ? <>
      {!review.findings.length && <p className="muted">The reviewer returned no findings.</p>}
      {review.findings.map((finding,i)=><div className={'finding ' + finding.severity} key={i}>
        <strong>{finding.category}</strong><p>{finding.reason}</p>{finding.excerpt && <blockquote>{finding.excerpt}</blockquote>}{finding.proposedFix && <small>{finding.proposedFix}</small>}
      </div>)}
      {!!review.unsupportedClaims.length && <><h3>Unsupported claims</h3><ul className="bullet-list">{review.unsupportedClaims.map(claim=><li key={claim}>{claim}</li>)}</ul></>}
      {review.suggestedRevision && <details className="profile-details"><summary>Suggested revision</summary><p className="preline">{review.suggestedRevision}</p></details>}
    </> : <p className="muted">This revision has no current advisory review.</p>}
    <p className="muted">Verify factual claims and publication requirements yourself before approving.</p>
    {draft.status !== 'posted' && <button className="secondary small" disabled={action.busy || !boot.config.text.ready || draft.jobs.some(job=>job.step_key==='review-draft' && !terminalJobs.includes(job.state))} onClick={()=>void action.run(async()=>{await api('/drafts/' + draft.id + '/review','POST',{revisionId:draft.current.id,consent:true});refresh();})}>Request review</button>}
  </Panel>;
}
function Planning({draft,action,change}:{draft:DraftDetail;action:Action;change:(path:string,body:unknown)=>Promise<void>}) {
  const {boot} = useWorkspace();
  const plannedZone = draft.planned_timezone || boot.profile.timezone;
  const parts = localParts(draft.planned_at,plannedZone);
  return <Panel title="Publication plan" action={<CalendarDays size={18} className="muted"/>}>
    {draft.planned_at && <p>Planned for {dateText(draft.planned_at,plannedZone,true)} · {plannedZone}</p>}
    {draft.status === 'posted'
      ? <p>Posted {dateText(draft.posted_at,boot.profile.timezone,true)}{draft.external_post_url && <> · <a href={draft.external_post_url} target="_blank" rel="noreferrer">Open post</a></>}</p>
      : <>
        <form className="field-stack" onSubmit={e=>{
          e.preventDefault();const data = new FormData(e.currentTarget);
          void change('/plan',{date:data.get('date'),time:data.get('time'),timezone:plannedZone});
        }}>
          <div className="grid-2"><Field label="Planned date"><input type="date" name="date" required defaultValue={parts.date}/></Field>
            <Field label="Planned time"><input type="time" name="time" required defaultValue={parts.time}/></Field></div>
          <p className="meta">{plannedZone}</p>
          <div className="actions"><button className="secondary small" disabled={action.busy}>Save planned date</button>
            {draft.planned_at && <button type="button" className="secondary small" disabled={action.busy} onClick={()=>void change('/plan',{clear:true})}>Clear date</button>}</div>
        </form>
        {draft.status === 'approved' && <details className="profile-details"><summary>Log manual publication</summary>
          <form className="field-stack" onSubmit={e=>{
            e.preventDefault();const data = new FormData(e.currentTarget);
            if (window.confirm('Confirm you personally published this approved revision.')) void change('/mark-posted',{confirm:true,url:data.get('url') || undefined});
          }}><Field label="Published post URL (optional)"><input type="url" name="url" placeholder="https://…"/></Field><button className="secondary small fit" disabled={action.busy}>Mark as posted</button></form>
        </details>}
      </>}
  </Panel>;
}

type LibraryAsset = {id:string;alt_text:string;origin:string;width:number;height:number};
export function Visuals({draftId}:{draftId?:string}) {
  const [page,setPage] = useState(0);
  const drafts = useResource<Collection<DraftRow>>(draftId ? null : '/drafts?limit=20&offset=' + page*20);
  const detail = useResource<DraftDetail>(draftId ? '/drafts/' + draftId : null,pollDraft);
  if (!draftId) return <><Header title="Visual studio" detail="Develop image prompts, attach owned images, and download production assets."/>
    <Panel title="Choose a draft"><ErrorNote error={drafts.error}/>{drafts.loading && <Loading/>}{drafts.data && (!drafts.data.items.length ?
      <Empty title="No draft to design for" detail="Generate a draft to start exploring visual concepts." action={<Link className="text-link" href="/new">Create content <ArrowRight size={15}/></Link>}/> :
      <div className="item-list">{drafts.data.items.map(draft=><Link className="item-row" href={'/visuals/' + draft.id} key={draft.id}><PlatformMark platform={draft.platform}/><span className="row-main"><strong>{draft.title}</strong><span>{platformNames[draft.platform]}</span></span><ArrowRight size={17}/></Link>)}</div>)}
      <Pager page={page} more={drafts.data?.hasMore} onChange={setPage}/></Panel></>;
  if (!detail.data) return <><Header title="Visual studio"/><ErrorNote error={detail.error}/>{detail.loading && <Loading/>}</>;
  const concepts = detail.data.concepts;
  return <><div className="page-back"><Link className="text-link" href={'/studio/' + draftId}><ArrowLeft size={16}/> Content studio</Link><Link className="text-link" href="/visuals">All visual drafts <ArrowRight size={16}/></Link></div>
    <Header title="Visual studio" kicker={platformNames[detail.data.platform]} detail={detail.data.title}/>
    <VisualWorkspace key={draftId + ':' + concepts.length} draft={{...detail.data,concepts}} refresh={detail.refresh}/></>;
}
function VisualWorkspace({draft,refresh}:{draft:DraftDetail;refresh:()=>void}) {
  const {boot} = useWorkspace();
  const action = useAction();
  const available = useResource<Collection<LibraryAsset>>('/assets?limit=100');
  const open = draft.concepts[0];
  const [index,setIndex] = useState(0);
  const [prompt,setPrompt] = useState(open?.prompt ?? '');
  const [altText,setAlt] = useState(open?.altText ?? '');
  const [aspectRatio,setAspect] = useState<Concept['aspectRatio']>(open?.aspectRatio ?? '1:1');
  const [file,setFile] = useState<File>();
  const [altUpload,setAltUpload] = useState('');
  const [rights,setRights] = useState(false);
  const [approval,setApproval] = useState(false);
  const [attach,setAttach] = useState('');
  const [browse,setBrowse] = useState(false);
  const [copied,setCopied] = useState(false);
  const visual = draft.concepts[index];
  const exportPrompt = [
    visual?.concept, 'Aspect ratio: ' + aspectRatio, visual?.layout, visual?.artDirection, visual?.overlayText ? 'Overlay: ' + visual.overlayText : '',
    prompt,'Alt text: ' + altText, visual?.negativeGuidance, visual?.requiredAssets.length ? 'Required assets: ' + visual.requiredAssets.join(', ') : '',visual?.disclosureNotes,
  ].filter(Boolean).join('\n\n');
  const unattached = available.data?.items.filter(asset=>!draft.assets.some(attached=>asset.id===attached.id)) ?? [];
  return <div className="studio-grid"><div className="stack">
    <Panel title="Visual concepts" action={<Sparkles size={18} className="muted"/>}>
      {draft.concepts.length ? <div className="segmented concept-tabs">{draft.concepts.map((concept,i)=><button key={i} className={i===index?'selected':''} onClick={()=>{setIndex(i);setPrompt(concept.prompt);setAlt(concept.altText);setAspect(concept.aspectRatio);}}>{concept.concept}</button>)}</div> :
        <Notice>There is no generated concept yet. You can write and export your own image prompt below.</Notice>}
      {visual && <dl className="brief"><dt>Layout</dt><dd>{visual.layout}</dd><dt>Overlay text</dt><dd>{visual.overlayText || 'None'}</dd><dt>Art direction</dt><dd>{visual.artDirection}</dd>
        <dt>Negative guidance</dt><dd>{visual.negativeGuidance || 'None'}</dd><dt>Required assets</dt><dd>{visual.requiredAssets.join(', ') || 'None'}</dd><dt>Disclosure</dt><dd>{visual.disclosureNotes || 'Review for your intended use.'}</dd></dl>}
      <form className="field-stack" onSubmit={e=>{
        e.preventDefault();void action.run(async()=>{await api('/assets/generate','POST',{draftId:draft.id,prompt,altText,aspectRatio,consent:true});setApproval(false);refresh();});
      }}>
        <Field label="Image prompt"><textarea value={prompt} onChange={e=>setPrompt(e.target.value)} required rows={7} maxLength={12000}/></Field>
        <div className="grid-2"><Field label="Aspect ratio"><select value={aspectRatio} onChange={e=>setAspect(e.target.value as Concept['aspectRatio'])}><option>1:1</option><option>2:3</option><option>3:2</option></select></Field>
          <Field label="Accessibility alt text"><input value={altText} onChange={e=>setAlt(e.target.value)} required maxLength={500}/></Field></div>
        {boot.config.image.ready ? <label className="check-row"><input type="checkbox" checked={approval} onChange={e=>setApproval(e.target.checked)}/><span>Send this prompt to OpenAI<small>Image generation may incur charges. Check the prompt for private information.</small></span></label> : <Notice>Image provider unavailable. Copy or download this visual brief to use with your own tools.</Notice>}
        <div className="actions">
          <button className="primary" disabled={!approval || !boot.config.image.ready || action.busy}><Image size={17}/> Generate image</button>
          <button className="secondary" type="button" disabled={!prompt.trim()} onClick={()=>void action.run(async()=>{await copy(exportPrompt);setCopied(true);setTimeout(()=>setCopied(false),1500);})}><Copy size={16}/> {copied ? 'Copied':'Copy brief'}</button>
          <button className="secondary" type="button" disabled={!prompt.trim()} onClick={()=>downloadText('visual-brief.txt',exportPrompt + '\n')}><Download size={17}/> Download brief</button>
        </div>
      </form><ErrorNote error={action.error}/>
    </Panel>
    <DraftJobs draft={draft} action={action} refresh={()=>{refresh();available.refresh();}}/>
  </div><div className="stack">
    <Panel title="Attached assets">
      {!draft.assets.length && <Empty title="No image attached" detail="Upload an owned image or generate one with a configured image provider."/>}
      {draft.assets.map(asset=><figure className="asset-card" key={asset.id}>
        <img src={'/api/assets/' + asset.id} alt={asset.alt_text} loading="lazy"/><figcaption>{asset.alt_text}<small>{asset.origin === 'generated' ? 'Generated' : 'Owned upload'} · {asset.width} × {asset.height}</small></figcaption>
        <div className="actions"><a className="button secondary small" href={'/api/assets/' + asset.id + '?download=1'} download><Download size={15}/> Download</a>
          <button className="secondary small" disabled={action.busy} onClick={()=>{
            if (window.confirm('Remove this attachment from the draft? A file without any remaining attachments will be deleted.')) void action.run(async()=>{await api('/assets/' + asset.id,'DELETE',{draftId:draft.id,confirm:true});refresh();available.refresh();});
          }}><Trash2 size={15}/> Remove</button></div>
      </figure>)}
      <button className="secondary small" onClick={()=>setBrowse(!browse)}><Plus size={16}/> Attach existing asset</button>
      {browse && (unattached.length ? <form className="field-stack source-form" onSubmit={e=>{
        e.preventDefault();void action.run(async()=>{await api('/assets/' + attach + '/attach','POST',{draftId:draft.id});setAttach('');setBrowse(false);refresh();});
      }}><Field label="Existing asset"><select value={attach} onChange={e=>setAttach(e.target.value)} required><option value="">Choose an image</option>{unattached.map(asset=><option key={asset.id} value={asset.id}>{asset.alt_text}</option>)}</select></Field><button className="secondary small fit" disabled={action.busy}>Attach image</button></form> :
        <p className="muted">No other saved images are available.</p>)}
    </Panel>
    <Panel title="Upload owned image"><form className="field-stack" onSubmit={(e:FormEvent<HTMLFormElement>)=>{
      e.preventDefault();const form = e.currentTarget;
      if (!file || !rights) return;
      void action.run(async()=>{
        await api('/assets/upload?draftId=' + draft.id,'POST',file,{'X-Asset-Alt':encodeURIComponent(altUpload),'X-Asset-Rights':'owned'});
        setAltUpload('');setFile(undefined);setRights(false);form.reset();refresh();available.refresh();
      });
    }}><Field label="Image file" hint="PNG, JPEG or WebP still images, up to 8 MB."><input type="file" accept="image/png,image/jpeg,image/webp" required onChange={e=>setFile(e.target.files?.[0])}/></Field>
      <Field label="Upload alt text"><input value={altUpload} onChange={e=>setAltUpload(e.target.value)} required maxLength={500}/></Field>
      <label className="check-row"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)}/><span>I own this image or have permission to use it.</span></label>
      <button className="secondary fit" disabled={!file || !rights || action.busy}><Upload size={17}/> Upload image</button>
    </form></Panel>
    <Panel><Link className="text-link" href={'/studio/' + draft.id}><FileText size={16}/> Return to content draft <ArrowRight size={15}/></Link></Panel>
  </div></div>;
}
