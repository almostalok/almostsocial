import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Download, Fingerprint, Globe2, KeyRound, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { platforms, platformNames, terminalJobs } from '../shared/catalog.js';
import type { Platform, Profile, Style } from '../shared/contracts.js';
import type { Sample } from '../server/db.js';
import type { PublicJob } from '../server/store.js';
import { activeJobs, api, dateText, type Collection, useAction, useResource } from './client.js';
import { Empty, ErrorNote, Field, Header, JobLine, Panel, Status, useWorkspace } from './ui.js';

export type Source = {id:string;kind:'rss'|'manual';title:string;url:string|null;note:string|null;enabled:boolean;last_checked_at:string|null;error:string|null};
type BrandDetail = {profile:Profile;inferredStyle:Style|null;inferredAt:string|null;jobs:PublicJob[];feedback:{id:string;kind:string;details:string}[]};
const sampleList = '/brand/samples?limit=100';
const tones = ['Conversational and specific','Clear and analytical','Warm and reflective','Direct and practical'];
const lists = (value:string) => value.split(/\n|,/).map(entry=>entry.trim()).filter(Boolean);
const lines = (value:string) => value.split('\n').map(entry=>entry.trim()).filter(Boolean);
export function ProfileForm({initial,onSave,button='Save brand profile',compact=false}:{initial:Profile;onSave:(profile:Profile)=>Promise<void>;button?:string;compact?:boolean}) {
  const [enabled,setEnabled] = useState(initial.platforms);
  const [tone,setTone] = useState(initial.tone);
  const [saved,setSaved] = useState(false);
  const action = useAction();
  function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (name:string) => String(data.get(name) ?? '');
    setSaved(false);
    void action.run(async()=>{
      await onSave({...initial,name:get('name'),bio:get('bio'),niche:get('niche'),audience:get('audience'),interests:lists(get('interests')),
        goals:lines(get('goals')),tone,language:get('language'),timezone:get('timezone'),preferred:lines(get('preferred')),
        excluded:lines(get('excluded')),facts:lines(get('facts')),confirmedStyle:get('confirmedStyle'),platforms:enabled,setupComplete:true});
      setSaved(true);
    });
  }
  return <form className="field-stack" onSubmit={save}>
    <div className="grid-2"><Field label="Brand name"><input name="name" defaultValue={initial.setupComplete ? initial.name : initial.name === 'My brand' ? '' : initial.name} placeholder="Your name or brand" required maxLength={240}/></Field>
      <Field label="Niche"><input name="niche" defaultValue={initial.niche} placeholder="e.g. Indie software and developer tools" maxLength={240}/></Field></div>
    <Field label="Bio"><textarea name="bio" defaultValue={initial.bio} rows={3} maxLength={4000}/></Field>
    <Field label="Audience"><input name="audience" defaultValue={initial.audience} maxLength={1000} placeholder="Who are you writing for?"/></Field>
    <div className="grid-2"><Field label="Topic interests" hint="Separate interests with commas."><input name="interests" defaultValue={initial.interests.join(', ')} placeholder="Open source, product launches"/></Field>
      <Field label="Goals" hint="One goal per line."><textarea name="goals" rows={2} defaultValue={initial.goals.join('\n')} placeholder="Share concrete lessons from building"/></Field></div>
    <div className="grid-2"><Field label="Language"><input name="language" defaultValue={initial.language} required maxLength={240}/></Field>
      <Field label="Timezone" hint="Use an IANA timezone."><input name="timezone" defaultValue={!initial.setupComplete && initial.timezone === 'UTC' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : initial.timezone} list="timezone-options" required/>
        <datalist id="timezone-options">{['UTC','Asia/Kolkata','America/New_York','America/Los_Angeles','Europe/London','Europe/Berlin','Asia/Tokyo','Australia/Sydney'].map(zone=><option key={zone} value={zone}/>)}</datalist></Field></div>
    <Field label="Tone"><input name="tone" value={tone} onChange={e=>setTone(e.target.value)} maxLength={500}/></Field>
    <div className="choices">{tones.map(item=><button key={item} type="button" className={'secondary small'+(tone===item ? ' selected':'')} onClick={()=>setTone(item)}>{item}</button>)}</div>
    <details className="profile-details" open={!compact}>
      <summary>Voice preferences and confirmed facts</summary>
      <div className="field-stack">
        <div className="grid-2"><Field label="Preferred phrases"><textarea name="preferred" defaultValue={initial.preferred.join('\n')} rows={3} placeholder="One phrase per line"/></Field>
          <Field label="Avoided phrases"><textarea name="excluded" defaultValue={initial.excluded.join('\n')} rows={3} placeholder="One phrase per line"/></Field></div>
        <Field label="Confirmed facts" hint="Add known facts or constraints, one per line."><textarea name="facts" defaultValue={initial.facts.join('\n')} rows={3}/></Field>
        <Field label="Confirmed writing style"><textarea name="confirmedStyle" defaultValue={initial.confirmedStyle} rows={3} maxLength={4000}/></Field>
      </div>
    </details>
    <fieldset className="bare"><legend>Enabled platforms</legend><div className="choices">{platforms.map(platform=><label className="choice" key={platform}><input type="checkbox" checked={enabled.includes(platform)} onChange={e=>setEnabled(e.target.checked ? [...enabled,platform] : enabled.filter(item=>item!==platform))}/>{platformNames[platform]}</label>)}</div></fieldset>
    <ErrorNote error={action.error}/>
    <div className="actions"><button className="primary" disabled={action.busy || !enabled.length}>{action.busy ? 'Saving…' : button}<ArrowRight size={17}/></button>{saved && <span role="status" className="success-text"><Check size={16}/> Saved</span>}</div>
  </form>;
}

export function Samples({compact=false}:{compact?:boolean}) {
  const list = useResource<Collection<Sample>>(sampleList), action = useAction();
  const [editing,setEditing] = useState(compact);
  const [text,setText] = useState('');
  function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    void action.run(async()=>{await api('/brand/samples','POST',{platform:values.get('platform'),text});setText('');list.refresh();if (!compact) setEditing(false);});
  }
  return <Panel title="Writing samples" action={!compact && <button className="secondary small" onClick={()=>setEditing(!editing)}><Plus size={16}/> Add sample</button>}>
    <p className="muted">Use writing you own. The text provider receives relevant samples during generation.</p>
    {editing && <form className="field-stack" onSubmit={save}>
      <Field label="Sample platform"><select name="platform">{platforms.map(platform=><option key={platform} value={platform}>{platformNames[platform]}</option>)}</select></Field>
      <Field label="Writing sample"><textarea name="text" value={text} onChange={e=>setText(e.target.value)} rows={4} required maxLength={12000} placeholder="Paste a post in your own voice"/></Field>
      <button className="secondary fit" disabled={action.busy}>Save sample</button>
    </form>}
    <ErrorNote error={action.error || list.error}/>
    {list.data?.items.map(sample=><details className="sample-item" key={sample.id}><summary>{platformNames[sample.platform as Platform]} · {sample.text.slice(0,65)}</summary><p className="preline">{sample.text}</p><button className="secondary small" disabled={action.busy} onClick={()=>{
      if (window.confirm('Delete this sample from your brand profile?')) void action.run(async()=>{await api('/brand/samples/' + sample.id,'DELETE');list.refresh();});
    }}><Trash2 size={15}/> Delete sample</button></details>)}
  </Panel>;
}
function ProviderItem({type,label,brief}:{type:'text'|'search'|'image';label:string;brief:string}) {
  const {boot} = useWorkspace();
  const [jobId,setJobId] = useState<string>();
  const action = useAction();
  const job = useResource<PublicJob>(jobId ? '/jobs/' + jobId : null,data=>!terminalJobs.includes(data.state));
  const state = boot.config[type];
  function verify() {
    if (!boot.config.demo || type !== 'text') {
      if (!window.confirm('This sends a small test request to the configured provider and may incur charges. Continue?')) return;
    }
    void action.run(async()=>{const response = await api<{id:string}>('/providers/test','POST',{provider:type,consent:true});setJobId(response.id);});
  }
  return <div className="provider-item"><div className="row-between"><div><strong>{label}</strong><p className="muted">{brief}</p></div><Status value={type === 'text' && boot.config.demo ? 'Demo fixtures' : state.ready ? 'ready' : 'not configured'}/></div>
    <div className="actions"><button className="secondary small" disabled={!state.ready || action.busy || Boolean(jobId && (!job.data || !terminalJobs.includes(job.data.state)))} onClick={verify}>Test {type} connection</button>
      {job.data && !terminalJobs.includes(job.data.state) && <button className="secondary small" onClick={()=>void action.run(async()=>{await api('/jobs/' + jobId + '/cancel','POST');job.refresh();})}>Cancel test</button>}</div>
    <ErrorNote error={action.error || job.error}/>
    {job.data && <ol className="jobs"><JobLine job={job.data}/></ol>}
  </div>;
}
function Providers({compact=false}:{compact?:boolean}) {
  const {boot} = useWorkspace();
  return <Panel title="Provider readiness" action={<KeyRound size={18} className="muted"/>}>
    <p className="muted">Configure live providers in the server environment and restart the app. Live connection tests may incur charges.</p>
    <ProviderItem type="text" label="Text generation" brief={boot.config.demo ? 'Deterministic demo fixtures' : boot.config.text.model ? boot.config.text.model : 'OpenAI-compatible chat API'}/>
    {!compact && <><ProviderItem type="search" label="Web search" brief="Brave Search · optional"/><ProviderItem type="image" label="Image generation" brief={boot.config.image.model ?? 'OpenAI GPT Image · optional'}/></>}
  </Panel>;
}
function Sources({compact=false}:{compact?:boolean}) {
  const {boot} = useWorkspace();
  const resource = useResource<Collection<Source>>('/sources?limit=30');
  const [editing,setEditing] = useState<Source|null>();
  const [kind,setKind] = useState<'rss'|'manual'>('rss');
  const action = useAction();
  function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const url = String(form.get('url') ?? '').trim(), note = String(form.get('note') ?? '');
    const fields = {title:form.get('title'),url:url || (editing ? null : undefined),note,enabled:editing?.enabled ?? true};
    void action.run(async()=>{
      if (editing) await api('/sources/' + editing.id,'PATCH',fields);
      else await api('/sources','POST',{...fields,kind});
      setEditing(undefined);resource.refresh();
    });
  }
  return <Panel title={compact ? 'Optional sources' : 'Research sources'} action={<button className="secondary small" onClick={()=>{setKind('rss');setEditing(null);}}><Plus size={16}/> Add source</button>}>
    <p className="muted">Use public RSS or Atom feeds and manually curated notes.</p>
    {editing !== undefined && <form className="field-stack source-form" key={editing?.id ?? 'new'} onSubmit={save}>
      {!editing && <Field label="Source type"><select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="rss">RSS / Atom</option><option value="manual">Manual</option></select></Field>}
      <div className="grid-2"><Field label="Source name"><input name="title" required maxLength={240} defaultValue={editing?.title}/></Field>
        <Field label="Source URL"><input type="url" name="url" required={kind==='rss'} defaultValue={editing?.url ?? ''} placeholder="https://…"/></Field></div>
      {kind === 'manual' && <Field label="Source note"><textarea name="note" rows={3} maxLength={12000} defaultValue={editing?.note ?? ''}/></Field>}
      <div className="actions"><button className="primary small" disabled={action.busy}>Save source</button><button type="button" className="secondary small" onClick={()=>setEditing(undefined)}>Close</button></div>
    </form>}
    <ErrorNote error={action.error || resource.error}/>
    {resource.data?.items.map(source=><article className="source-row" key={source.id}>
      <div className="row-between"><div><strong>{source.title}</strong><div className="meta">{source.kind.toUpperCase()} · {source.last_checked_at ? 'Checked ' + dateText(source.last_checked_at,boot.profile.timezone,true) : 'Awaiting check'}</div></div><Status value={source.enabled ? 'enabled':'disabled'}/></div>
      {source.url && <a href={source.url} target="_blank" rel="noreferrer" className="source-url"><Globe2 size={14}/>{source.url}</a>}
      {source.error && <p className="inline-error">{source.error}</p>}
      <div className="actions"><button className="secondary small" onClick={()=>{setKind(source.kind);setEditing(source);}}>Edit source</button>
        <button className="secondary small" disabled={action.busy} onClick={()=>void action.run(async()=>{await api('/sources/' + source.id,'PATCH',{enabled:!source.enabled});resource.refresh();})}>{source.enabled ? 'Disable':'Enable'}</button>
        <button className="secondary small" disabled={action.busy} onClick={()=>{
          if (window.confirm('Remove this configured source? Past run evidence will remain.')) void action.run(async()=>{await api('/sources/' + source.id,'DELETE');resource.refresh();});
        }}>Delete</button></div>
    </article>)}
    {resource.data && !resource.data.items.length && editing === undefined && !compact && <Empty title="No saved sources" detail="Add a public feed or a note you want to reuse."/>}
  </Panel>;
}
export function Onboarding({continueTo}:{continueTo:string}) {
  const {boot,setProfile,navigate} = useWorkspace();
  const action = useAction();
  async function save(profile:Partial<Profile>) {
    const data = await api<{profile:Profile}>('/brand','PATCH',profile);
    setProfile(data.profile);navigate(continueTo);
  }
  return <main className="onboarding" id="main">
    <div className="onboarding-brand"><img src="/mark.svg" alt=""/>{boot.config.appName}</div>
    <Header title="Set up your workspace" detail="Build a brand profile, add an optional writing sample, and check the text provider before generating content."
      actions={<button className="secondary" disabled={action.busy} onClick={()=>void action.run(()=>save({setupComplete:true}))}>Skip setup</button>}/>
    <ErrorNote error={action.error}/>
    <div className="form-layout"><Panel title="Brand profile"><ProfileForm initial={boot.profile} onSave={save} button="Save and continue" compact/></Panel>
      <div className="stack"><Providers compact/><Samples compact/><Sources compact/></div></div>
  </main>;
}
export function BrandPage() {
  const {boot,setProfile} = useWorkspace();
  const brand = useResource<BrandDetail>('/brand',data=>activeJobs(data.jobs));
  const action = useAction();
  const [note,setNote] = useState('');
  const [kind,setKind] = useState('edit');
  const [key,setKey] = useState(0);
  async function save(profile:Profile) { const response = await api<{profile:Profile}>('/brand','PATCH',profile);setProfile(response.profile);brand.refresh(); }
  return <><Header title="Brand voice" detail="Give each draft your audience, confirmed facts, writing style, and editorial preferences."/>
    <div className="form-layout"><Panel title="Brand profile" action={<Fingerprint size={19} className="muted"/>}><ProfileForm key={key} initial={boot.profile} onSave={save}/></Panel>
      <div className="stack"><Samples/>
        <Panel title="Writing style suggestion">
          <p className="muted">Extract a reviewable suggestion from your samples. You decide which style details become confirmed preferences.</p>
          <button className="secondary" disabled={action.busy || !boot.config.text.ready} onClick={()=>{
            if (boot.config.demo || window.confirm('Send up to eight writing samples to the text provider? This may cost money.')) void action.run(async()=>{await api('/brand/style','POST',{consent:true});brand.refresh();});
          }}>Extract writing style</button>
          {brand.data?.inferredStyle && <div className="style-result"><p>{brand.data.inferredStyle.summary}</p><p className="muted">{brand.data.inferredStyle.characteristics.join(' · ')}</p><p className="muted">{brand.data.inferredStyle.limitations}</p>
            <button className="secondary small" disabled={action.busy} onClick={()=>void action.run(async()=>{
              const suggestion = brand.data?.inferredStyle;
              if (!suggestion) return;
              const response = await api<{profile:Profile}>('/brand','PATCH',{confirmedStyle:[suggestion.summary,...suggestion.characteristics].join('\n')});
              setProfile(response.profile);setKey(value=>value+1);brand.refresh();
            })}>Accept as confirmed style</button></div>}
          {!!brand.data?.jobs.length && <ol className="jobs">{brand.data.jobs.map(job=><JobLine key={job.id} job={job} actions={job.state==='failed' && job.error?.retryable ?
            <button className="secondary small" disabled={action.busy} onClick={()=>void action.run(async()=>{await api('/jobs/' + job.id + '/retry','POST');brand.refresh();})}>Retry</button> : undefined}/>)}</ol>}
        </Panel>
        <Panel title="Explicit feedback">
          <form className="field-stack" onSubmit={e=>{e.preventDefault();void action.run(async()=>{await api('/brand/feedback','POST',{kind,details:note});setNote('');brand.refresh();});}}>
            <Field label="Feedback type"><select value={kind} onChange={e=>setKind(e.target.value)}><option value="edit">Preference</option><option value="accept">Keep doing</option><option value="reject">Avoid doing</option></select></Field>
            <Field label="Preference"><textarea value={note} onChange={e=>setNote(e.target.value)} required maxLength={1000} rows={3}/></Field>
            <button className="secondary fit" disabled={action.busy}>Save preference</button>
          </form>
          <ErrorNote error={action.error || brand.error}/>
          {brand.data?.feedback.map(item=><div className="source-row row-between" key={item.id}><p>{item.details}</p><button className="icon-button" aria-label="Delete preference" onClick={()=>void action.run(async()=>{await api('/brand/feedback/' + item.id,'DELETE');brand.refresh();})}><Trash2 size={16}/></button></div>)}
        </Panel>
      </div></div></>;
}
export function Settings() {
  const {boot} = useWorkspace();
  const action = useAction();
  return <><Header title="Settings" detail="Check providers, manage research sources, and control the data stored on this machine."/>
    <div className="form-layout"><div className="stack"><Providers/><Sources/></div>
      <div className="stack"><Panel title="Privacy and cost" action={<ShieldCheck size={19} className="muted"/>}>
        <p>Brand, drafts, and uploaded assets are stored in your configured local data directory. Text generation sends the relevant brief, evidence, and voice context to your configured text service.</p>
        <p className="muted">Search and image requests run only when selected. Provider usage can incur charges. By default, serve this personal workspace on loopback.</p>
        <div className="meta">Version {boot.config.version} · Up to {boot.config.budgets.calls} provider requests per run · {boot.config.budgets.retries} automatic retries per step</div>
      </Panel><Panel title="Workspace data">
        <p>Download a ZIP containing a JSON workspace export and attached images. Keep a copy of the data directory for database recovery.</p>
        <a className="button secondary" href="/api/export" download><Download size={17}/> Export workspace</a>
        <div className="danger-zone"><h3>Delete workspace data</h3><p className="muted">Removes brand data, history, drafts, and saved assets from the active workspace.</p>
          <button className="danger" disabled={action.busy} onClick={()=>{
            if (window.prompt('Type DELETE to permanently delete workspace data.') === 'DELETE') void action.run(async()=>{await api('/brand','DELETE',{confirm:'DELETE'});window.location.assign('/workspace');});
          }}><Trash2 size={17}/> Delete workspace</button><ErrorNote error={action.error}/></div>
      </Panel></div></div></>;
}
