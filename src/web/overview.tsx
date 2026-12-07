import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarDays, Clock3, Compass, FileText, History, Plus } from 'lucide-react';
import { platformNames, platforms, terminalRuns } from '../shared/catalog.js';
import type { Platform } from '../shared/catalog.js';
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
  const upcoming = useResource<Collection<DraftRow>>('/drafts?planned=true&limit=3&fromToday=true&unposted=true');
  const brand = boot.profile.setupComplete ? boot.profile.name : 'your workspace';
  const zone = boot.profile.timezone;
  const dayLabel = new Intl.DateTimeFormat('en',{timeZone:zone,weekday:'long',month:'long',day:'numeric'}).format(new Date());
  const awaiting = runs.data?.items.find(run => run.state === 'awaiting_topic');
  const draft = recent.data?.items.find(item => item.status === 'review');
  const recommended = awaiting ? {title:runTitle(awaiting),status:awaiting.state,href:'/runs/' + awaiting.id,action:'Choose an angle'}
    : draft ? {title:draft.title,status:draft.status,href:'/studio/' + draft.id,action:'Continue editing'} : null;
  const events = upcoming.data?.items ?? [];
  const next = events[0];
  return <>
    <Header title="Workspace overview" kicker={dayLabel} detail={'Editorial desk for ' + brand + '.'}
      actions={<Link className="button primary mobile-create" href="/new"><Plus size={19}/> New content</Link>}/>
    {!boot.config.text.ready && <div className="overview-setup"><span>Connect a text provider to generate drafts.</span><More href="/settings">Set up provider</More></div>}
    <div className="overview-grid">
      <div className="stack overview-main">
        <section className="spotlight" aria-label="Next action">
          <div className="spotlight-context">
            <span><Compass size={16}/>{recommended ? 'Pick up where you left off' : 'Discover'}</span>
            {recommended && <Status value={recommended.status}/>}
          </div>
          <h2>{recommended?.title ?? 'Find your next angle'}</h2>
          <p>{awaiting ? 'Your research is ready for a topic decision.' : draft
            ? platformNames[draft.platform] + ' draft · Review, edit, and export when ready.'
            : 'Bring source notes together and turn a topic into a content brief.'}</p>
          <div className="actions">
            {recommended && <Link className="button primary" href={recommended.href}>{recommended.action}<ArrowRight size={17}/></Link>}
            <Link className="button secondary" href="/trends">Explore topics <ArrowRight size={16}/></Link>
          </div>
        </section>
        <Panel title="Recent drafts" action={<More href="/drafts">All drafts</More>}>
          <ErrorNote error={recent.error}/>{recent.loading && <Loading/>}{recent.data && (recent.data.items.length ? <DraftList items={recent.data.items}/> :
            <Empty title="Your first draft starts here" detail="Create content from a topic or your research sources." action={<More href="/new">Start a draft</More>}/>)}
        </Panel>
      </div>
      <div className="stack overview-side">
        <Panel title="Upcoming posts" action={<More href="/calendar">Calendar</More>}>
          <ErrorNote error={upcoming.error}/>{upcoming.loading && <Loading/>}
          {next && <Link className="next-post" href={'/studio/' + next.id}>
            <span className="next-date" aria-hidden="true">
              <span>{new Intl.DateTimeFormat('en',{month:'short',timeZone:zone}).format(new Date(next.planned_at!))}</span>
              <strong>{new Intl.DateTimeFormat('en',{day:'numeric',timeZone:zone}).format(new Date(next.planned_at!))}</strong>
            </span>
            <span className="next-detail"><strong>{next.title}</strong>
              <small>{platformNames[next.platform]} · {dateText(next.planned_at,zone,true)}</small>
              <Status value={next.status}/>
            </span>
          </Link>}
          {events.length > 1 && <DraftList calendar items={events.slice(1)}/>}
          {upcoming.data && !next && <Empty title="Nothing planned yet" detail="Add a planned date to a draft to see it here."/>}
        </Panel>
        <Panel title="Recent runs" action={<More href="/runs">Run history</More>}>
          <ErrorNote error={runs.error}/>{runs.loading && <Loading/>}{runs.data && (runs.data.items.length ? <RunList items={runs.data.items}/> :
            <Empty title="No runs yet" detail="Research and generation runs appear here."/>)}
        </Panel>
      </div>
    </div>
  </>;
}
export function DraftLibrary() {
  const [query,setQuery] = useState('');
  const [settledQuery,setSettledQuery] = useState('');
  const [platform,setPlatform] = useState<Platform|''>('');
  const [state,setState] = useState('');
  const [date,setDate] = useState('');
  const [page,setPage] = useState(0);
  useEffect(() => {
    const pending = setTimeout(() => setSettledQuery(query.trim()),200);
    return () => clearTimeout(pending);
  },[query]);
  const params = new URLSearchParams({limit:'20',offset:String(page*20),q:settledQuery});
  if (platform) params.set('platform',platform);
  if (state) params.set('state',state);
  if (date) params.set('date',date);
  const resource = useResource<Collection<DraftRow>>('/drafts?' + params);
  return <><Header title="Draft library" detail="Find working drafts, approved revisions, and manually posted content."
    actions={<Link className="button primary mobile-create" href="/new"><Plus size={18}/> New content</Link>}/>
    <Panel>
      <div className="filter-bar">
        <Field label="Search drafts"><input type="search" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} placeholder="Title or draft text" maxLength={120}/></Field>
        <Field label="Platform"><select value={platform} onChange={e=>{setPlatform(e.target.value as Platform|'');setPage(0);}}><option value="">All platforms</option>{platforms.map(value => <option key={value} value={value}>{platformNames[value]}</option>)}</select></Field>
        <Field label="Status"><select value={state} onChange={e=>{setState(e.target.value);setPage(0);}}><option value="">All statuses</option><option value="review">In review</option><option value="approved">Approved</option><option value="posted">Manually posted</option></select></Field>
        <Field label="Created date (UTC)"><input type="date" value={date} onChange={e=>{setDate(e.target.value);setPage(0);}}/></Field>
      </div>
      {(platform || state || date || query) && <button className="secondary small clear-filters" onClick={()=>{setQuery('');setSettledQuery('');setPlatform('');setState('');setDate('');setPage(0);}}>Clear filters</button>}
      <ErrorNote error={resource.error}/>{resource.loading && <Loading/>}{resource.data && (resource.data.items.length ? <DraftList items={resource.data.items}/> : <Empty title="No matching drafts" detail="Change your filters or create a new draft."/>)}
      <Pager page={page} more={resource.data?.hasMore} onChange={setPage}/>
    </Panel></>;
}
export function RunsPage() {
  const [page,setPage] = useState(0);
  const resource = useResource<Collection<RunView>>('/runs?limit=20&offset=' + page*20,activeCollection);
  return <><Header title="Run history" detail="Review research, workflow progress, request usage, and saved results." actions={<Link className="button primary mobile-create" href="/new"><Plus size={18}/> New content</Link>}/>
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
