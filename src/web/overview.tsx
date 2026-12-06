import { useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarDays, Clock3, Compass, FileText, History, Plus, Sparkles } from 'lucide-react';
import { platformNames, platforms, terminalRuns, type Platform } from '../shared/contracts.js';
import type { DraftRow, RunView } from '../server/store.js';
import { dateText, localParts, type Collection, useResource } from './client.js';
import { Empty, ErrorNote, Field, Header, Link, Loading, More, Pager, Panel, PlatformMark, Status, useWorkspace } from './ui.js';

const activeCollection = (data:Collection<RunView>) => data.items.some(item => !terminalRuns.includes(item.state) && item.state !== 'awaiting_topic');
export const runTitle = (run:RunView) => run.input.topic || (run.input.kind === 'research' ? 'Topic discovery' : 'Research-backed content');
export function DraftList({items,calendar=false}:{items:DraftRow[];calendar?:boolean}) {
  const {boot} = useWorkspace();
  return <div className="item-list">{items.map(draft => <Link className="item-row" key={draft.id} href={'/studio/' + draft.id}>
    {calendar ? <span className="row-symbol"><CalendarDays size={18}/></span> : <PlatformMark platform={draft.platform}/>}
    <span className="row-main"><strong>{draft.title}</strong><span>{platformNames[draft.platform]}{calendar ? ' · ' + dateText(draft.planned_at,boot.profile.timezone,true) : ' · Updated ' + dateText(draft.updated_at,boot.profile.timezone)}</span></span>
    <Status value={draft.status}/><ArrowUpRight size={16} className="row-arrow"/></Link>)}</div>;
}
function RunList({items}:{items:RunView[]}) {
  const {boot} = useWorkspace();
  return <div className="item-list">{items.map(run => <Link className="item-row" key={run.id} href={'/runs/' + run.id}>
    <span className="row-symbol"><History size={17}/></span>
    <span className="row-main"><strong>{runTitle(run)}</strong><span>{run.input.kind === 'research' ? 'Discovery' : 'Content run'} · {dateText(run.created_at,boot.profile.timezone,true)}</span></span>
    <Status value={run.state}/><ArrowUpRight size={16} className="row-arrow"/></Link>)}</div>;
}
export function Dashboard() {
  const {boot} = useWorkspace();
  const recent = useResource<Collection<DraftRow>>('/drafts?limit=5');
  const runs = useResource<Collection<RunView>>('/runs?limit=5',activeCollection);
  const upcoming = useResource<Collection<DraftRow>>('/drafts?planned=true&limit=5&fromToday=true&unposted=true');
  const brand = boot.profile.setupComplete ? boot.profile.name : 'your workspace';
  const dayLabel = new Intl.DateTimeFormat('en',{timeZone:boot.profile.timezone,weekday:'long',month:'long',day:'numeric'}).format(new Date());
  return <>
    <Header title="Workspace overview" kicker={dayLabel} detail={'Research, write, and plan content for ' + brand + '.'}
      actions={<Link className="button primary" href="/new"><Plus size={19}/> New content</Link>}/>
    <div className="overview-grid">
      <Panel className="feature-panel">
        <div className="feature-text"><div className="feature-icon"><Compass size={22}/></div>
          <h2>Find your next angle</h2><p>Bring your sources into one place, weigh the evidence, and turn a topic into a content brief.</p>
          <Link className="button secondary feature-button" href="/trends">Explore topics <ArrowRight size={17}/></Link></div>
        <div className="feature-diagram" aria-hidden="true"><div className="diagram-line"/><span><Compass size={18}/></span><span><FileText size={18}/></span><span><Sparkles size={18}/></span></div>
      </Panel>
      <Panel title="Workspace setup" className="setup-panel" action={<Link className="icon-button" aria-label="Open settings" href="/settings"><ArrowUpRight size={18}/></Link>}>
        <div className="setup-rows">
          <div><span>Text provider</span><Status value={boot.config.demo ? 'Demo fixtures' : boot.config.text.ready ? 'ready' : 'setup required'}/></div>
          <div><span>Search provider</span><Status value={boot.config.search.ready ? 'ready' : 'Optional'}/></div>
          <div><span>Visual workflow</span><Status value={boot.config.image.ready ? 'ready' : 'Text briefs'}/></div>
        </div>
        <Link className="text-link" href="/settings">Manage providers <ArrowRight size={15}/></Link>
      </Panel>
      <Panel title="Recent drafts" action={<More href="/drafts">All drafts</More>}>
        <ErrorNote error={recent.error}/>{recent.loading && <Loading/>}{recent.data && (recent.data.items.length ? <DraftList items={recent.data.items}/> :
          <Empty title="Your first draft starts here" detail="Create content from a topic or your research sources." action={<Link className="text-link" href="/new">Start a draft <ArrowRight size={15}/></Link>}/>)}
      </Panel>
      <Panel title="Upcoming posts" action={<More href="/calendar">Calendar</More>}>
        <ErrorNote error={upcoming.error}/>{upcoming.loading && <Loading/>}{upcoming.data && (upcoming.data.items.length ? <DraftList calendar items={upcoming.data.items}/> :
          <Empty title="Nothing planned yet" detail="Add a planned date to a draft to see it here."/>)}
      </Panel>
      <Panel title="Recent runs" className="wide-panel" action={<More href="/runs">Run history</More>}>
        <ErrorNote error={runs.error}/>{runs.loading && <Loading/>}{runs.data && (runs.data.items.length ? <RunList items={runs.data.items}/> :
          <Empty title="No runs yet" detail="Research and generation progress appears here as soon as you start a run."/>)}
      </Panel>
    </div>
  </>;
}
export function DraftLibrary() {
  const [query,setQuery] = useState('');
  const [platform,setPlatform] = useState<Platform|''>('');
  const [state,setState] = useState('');
  const [date,setDate] = useState('');
  const [page,setPage] = useState(0);
  const params = new URLSearchParams({limit:'20',offset:String(page*20),q:query});
  if (platform) params.set('platform',platform);
  if (state) params.set('state',state);
  if (date) params.set('date',date);
  const resource = useResource<Collection<DraftRow>>('/drafts?' + params);
  return <><Header title="Draft library" detail="Find working drafts, approved revisions, and manually posted content."
    actions={<Link className="button primary" href="/new"><Plus size={18}/> New content</Link>}/>
    <Panel>
      <div className="filter-bar">
        <Field label="Search drafts"><input type="search" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} placeholder="Title or draft text"/></Field>
        <Field label="Platform"><select value={platform} onChange={e=>{setPlatform(e.target.value as Platform|'');setPage(0);}}><option value="">All platforms</option>{platforms.map(value => <option key={value} value={value}>{platformNames[value]}</option>)}</select></Field>
        <Field label="Status"><select value={state} onChange={e=>{setState(e.target.value);setPage(0);}}><option value="">All statuses</option><option value="review">In review</option><option value="approved">Approved</option><option value="posted">Manually posted</option></select></Field>
        <Field label="Created date (UTC)"><input type="date" value={date} onChange={e=>{setDate(e.target.value);setPage(0);}}/></Field>
      </div>
      <ErrorNote error={resource.error}/>{resource.loading && <Loading/>}{resource.data && (resource.data.items.length ? <DraftList items={resource.data.items}/> : <Empty title="No matching drafts" detail="Change your filters or create a new draft."/>)}
      <Pager page={page} more={resource.data?.hasMore} onChange={setPage}/>
    </Panel></>;
}
export function RunsPage() {
  const [page,setPage] = useState(0);
  const resource = useResource<Collection<RunView>>('/runs?limit=20&offset=' + page*20,activeCollection);
  return <><Header title="Run history" detail="Review research, workflow progress, request usage, and saved results." actions={<Link className="button primary" href="/new"><Plus size={18}/> New content</Link>}/>
    <Panel title="Generation runs"><ErrorNote error={resource.error}/>{resource.loading && <Loading/>}{resource.data && (resource.data.items.length ? <RunList items={resource.data.items}/> : <Empty title="No runs to show" detail="Your first research or content run will appear here."/>)}
      <Pager page={page} more={resource.data?.hasMore} onChange={setPage}/>
    </Panel></>;
}
export function CalendarPage() {
  const {boot} = useWorkspace();
  const [page,setPage] = useState(0);
  const calendar = useResource<Collection<DraftRow>>('/drafts?planned=true&limit=25&offset=' + page*25);
  const byDate = new Map<string,DraftRow[]>();
  for (const draft of calendar.data?.items ?? []) {
    const parts = localParts(draft.planned_at,boot.profile.timezone);
    const label = new Intl.DateTimeFormat('en',{timeZone:'UTC',weekday:'long',year:'numeric',month:'long',day:'numeric'})
      .format(new Date(parts.date + 'T12:00:00Z'));
    byDate.set(label,[...(byDate.get(label) ?? []),draft]);
  }
  return <><Header title="Editorial calendar" detail="See planned drafts and log posts after publishing them yourself." actions={<Link className="button secondary" href="/drafts"><FileText size={17}/> Draft library</Link>}/>
    <Panel title="Planned posts" action={<span className="meta inline"><Clock3 size={15}/> {boot.profile.timezone}</span>}>
      <ErrorNote error={calendar.error}/>{calendar.loading && <Loading/>}
      {calendar.data && (!byDate.size ? <Empty title="Your agenda is clear" detail="Open a draft and set a planned date to add it to this agenda."/> :
        [...byDate].map(([label,items]) => <section className="agenda-day" key={label}><h3>{label}</h3><DraftList items={items} calendar/></section>))}
      <Pager page={page} more={calendar.data?.hasMore} onChange={setPage}/>
    </Panel></>;
}
