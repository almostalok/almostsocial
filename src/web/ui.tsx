import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { ArrowRight, CircleAlert, Clock3, FileText, Globe2, BriefcaseBusiness, LoaderCircle, Play, Camera } from 'lucide-react';
import type { Bootstrap } from './client.js';
import { platformNames, stepLabels, terminalJobs } from '../shared/catalog.js';
import type { Platform, Profile } from '../shared/contracts.js';
import type { Evidence } from '../server/research.js';
import type { PublicJob } from '../server/store.js';
import { dateText } from './client.js';

export const Workspace = createContext<{boot:Bootstrap;setProfile:(profile:Profile)=>void;navigate:(path:string)=>void;setUnsaved:(value:boolean)=>void}>({} as never);
export const useWorkspace = () => useContext(Workspace);
export function Link({href,children,onClick,...props}:ComponentProps<'a'>) {
  const {navigate} = useWorkspace();
  return <a href={href} {...props} onClick={event => {
    onClick?.(event);
    if (event.defaultPrevented || !href?.startsWith('/') || href.startsWith('/api/') || props.download || props.target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault(); navigate(href);
  }}>{children}</a>;
}
export function Header({title,detail,actions,kicker}:{title:string;detail?:string;actions?:ReactNode;kicker?:string}) {
  return <header className="page-header"><div>{kicker && <div className="kicker">{kicker}</div>}<h1>{title}</h1>{detail && <p>{detail}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>;
}
export function Panel({title,children,action,className=''}:{title?:string;children:ReactNode;action?:ReactNode;className?:string}) {
  return <section className={'panel ' + className}>{(title || action) && <div className="panel-heading"><h2>{title}</h2>{action}</div>}{children}</section>;
}
export function Field({label,hint,children}:{label:string;hint?:string;children:ReactNode}) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function ErrorNote({error}:{error?:string}) {
  return error ? <p className="notice error" role="alert"><CircleAlert size={17}/><span>{error}</span></p> : null;
}
export function Notice({children}:{children:ReactNode}) {
  return <div className="notice"><CircleAlert size={16}/><div>{children}</div></div>;
}
export function Loading({children='Loading workspace…'}:{children?:ReactNode}) {
  return <div className="loading" role="status"><LoaderCircle size={18} className="spin"/>{children}</div>;
}
export function Empty({title,detail,action}:{title:string;detail:string;action?:ReactNode}) {
  return <div className="empty"><div className="empty-icon"><FileText size={20}/></div><strong>{title}</strong><p>{detail}</p>{action}</div>;
}
export const statusLabels:Record<string,string> = {
  queued:'Queued', running:'Running', succeeded:'Complete', retry_wait:'Waiting to retry', failed:'Failed', cancelled:'Cancelled',
  researching:'Researching',ranking:'Ranking topics',awaiting_topic:'Choose a topic',briefing:'Briefing',drafting:'Writing',
  reviewing:'Reviewing',preparing_visual:'Preparing visuals',completed:'Complete',partial_complete:'Partially complete',
  review:'In review',needs_review:'Needs review',approved:'Approved',posted:'Manually posted',ready:'Ready',current:'Current',
};
export function Status({value}:{value:string}) {
  const tone = ['succeeded','completed','approved','posted','fresh','ready'].includes(value) ? 'good' :
    ['failed','cancelled','future'].includes(value) ? 'bad' :
    ['retry_wait','partial_complete','awaiting_topic','review','stale','needs_review'].includes(value) ? 'warn' : '';
  return <span className={'status ' + tone}><i/>{statusLabels[value] || value.replaceAll('_',' ')}</span>;
}
const icons = {linkedin:BriefcaseBusiness,x:null,instagram:Camera,youtube:Play};
export function PlatformMark({platform,showName=false}:{platform:Platform;showName?:boolean}) {
  const Icon = icons[platform];
  return <span className="platform-mark"><span className={'platform-icon p-' + platform} aria-hidden="true">{Icon ? <Icon size={16}/> : '𝕏'}</span>{showName && platformNames[platform]}</span>;
}
export function More({href,children}:{href:string;children:ReactNode}) {
  return <Link className="text-link" href={href}>{children}<ArrowRight size={15}/></Link>;
}
export function Pager({page,more,onChange}:{page:number;more?:boolean;onChange:(number:number)=>void}) {
  if (!page && !more) return null;
  return <div className="pager"><button disabled={!page} className="secondary small" onClick={()=>onChange(page-1)}>Previous</button><span>Page {page+1}</span><button disabled={!more} className="secondary small" onClick={()=>onChange(page+1)}>Next</button></div>;
}
export function EvidenceCards({items}:{items:Evidence[]}) {
  const {boot} = useWorkspace();
  if (!items.length) return <p className="muted">No evidence records are attached.</p>;
  return <div className="evidence-list">{items.map(item => <details className="evidence" key={item.id}><summary><Globe2 size={16}/><span>{item.title}</span><Status value={item.freshness}/></summary>
    <div className="evidence-body"><p>{item.excerpt || 'Link only. The page content has not been fetched.'}</p>
      <div className="meta">{item.evidence_type === 'search' ? 'Search snippet' : item.evidence_type === 'rss' ? 'RSS excerpt' : 'User-supplied note'} · {item.published_at ? 'Published ' + dateText(item.published_at,boot.profile.timezone) : 'Publication date unavailable'} · Retrieved {dateText(item.retrieved_at,boot.profile.timezone,true)}</div>
      {item.canonical_url && <a href={item.canonical_url} target="_blank" rel="noreferrer">Open source <ArrowRight size={13}/></a>}
    </div></details>)}</div>;
}
export function JobLine({job,actions}:{job:PublicJob;actions?:ReactNode}) {
  const {boot} = useWorkspace();
  return <li className="job"><div className="job-icon">{terminalJobs.includes(job.state) ? <Clock3 size={16}/> : <Play size={15}/>}</div>
    <div className="job-content"><strong>{stepLabels[job.step_key] ?? 'Provider connection test'}</strong>
      <div className="meta">{job.attempts ? 'Attempt ' + job.attempts + ' of ' + job.max_attempts : 'Waiting for worker'}
        {job.calls_used > 0 && ' · ' + job.calls_used + ' request' + (job.calls_used === 1 ? '' : 's')}
        {job.usage?.totalTokens !== undefined && ' · ' + job.usage.totalTokens + ' tokens'}
        {job.state === 'retry_wait' && ' · Next attempt ' + dateText(job.available_at,boot.profile.timezone,true)}</div>
      {job.error && <p className="inline-error">{job.error.message}</p>}{actions && <div className="actions">{actions}</div>}
    </div><Status value={job.state}/></li>;
}
