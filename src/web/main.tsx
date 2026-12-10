'use client';

import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, CalendarDays, ChevronRight, CircleHelp, Clapperboard, Compass, FileText, History, LayoutGrid, Menu, Plus, Settings2, X, Fingerprint } from 'lucide-react';
import { bootstrap, message, type Bootstrap } from './client.js';
import { ErrorNote, Header, Link, Loading, Workspace } from './ui.js';
import { Dashboard, CalendarPage, DraftLibrary, RunsPage } from './overview.js';
import { findStarter } from '../shared/starter.js';

const loadRuns = () => import('./runs.js');
const loadStudio = () => import('./studio.js');
const loadConfiguration = () => import('./configuration.js');
const Composer = lazy(async () => ({default:(await loadRuns()).Composer}));
const RunPage = lazy(async () => ({default:(await loadRuns()).RunPage}));
const Studio = lazy(async () => ({default:(await loadStudio()).Studio}));
const Visuals = lazy(async () => ({default:(await loadStudio()).Visuals}));
const BrandPage = lazy(async () => ({default:(await loadConfiguration()).BrandPage}));
const Onboarding = lazy(async () => ({default:(await loadConfiguration()).Onboarding}));
const Settings = lazy(async () => ({default:(await loadConfiguration()).Settings}));

class RouteBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  render() {
    return this.state.failed ? <div className="panel"><ErrorNote error="This screen could not load."/>
      <button className="secondary" onClick={()=>window.location.reload()}>Reload page</button></div> : this.props.children;
  }
}
const menu = [
  {href:'/dashboard',label:'Overview',icon:LayoutGrid}, {href:'/trends',label:'Discover',icon:Compass},
  {href:'/drafts',label:'Draft library',icon:FileText},{href:'/visuals',label:'Visual studio',icon:Clapperboard},
  {href:'/calendar',label:'Calendar',icon:CalendarDays},{href:'/runs',label:'Run history',icon:History},
];
const settings = [{href:'/brand',label:'Brand voice',icon:Fingerprint},{href:'/settings',label:'Settings',icon:Settings2}];
function locationPath() { return window.location.pathname.replace(/\/$/,'') || '/'; }
function currentUrl() { return window.location.pathname + window.location.search; }
function historyPosition(value:unknown) {
  return value && typeof value === 'object' && 'workspacePosition' in value && typeof value.workspacePosition === 'number'
    ? value.workspacePosition : null;
}
export default function App({ initialPath }: { initialPath: string }) {
  const [boot,setBoot] = useState<Bootstrap>();
  const [error,setError] = useState('');
  const [path,setPath] = useState(initialPath);
  const [drawer,setDrawer] = useState(false);
  const unsaved = useRef(false);
  const history = useRef({url:initialPath,position:0});
  const main = useRef<HTMLElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const openMenu = useRef<HTMLButtonElement>(null);
  const closeMenu = useRef<HTMLButtonElement>(null);
  const focusOnRoute = useRef(false);
  const setUnsaved = useCallback((value:boolean) => { unsaved.current = value; },[]);
  const confirmLeave = useCallback(() => !unsaved.current || window.confirm('Leave this draft and discard your unsaved edits?'),[]);
  function closeDrawer() {
    setDrawer(false);
    window.requestAnimationFrame(()=>openMenu.current?.focus());
  }
  function navigate(location:string) {
    const destination = new URL(location,window.location.origin);
    const url = destination.pathname + destination.search;
    if (url === history.current.url) { closeDrawer(); return; }
    if (!confirmLeave()) return;
    unsaved.current = false;
    const position = history.current.position + 1;
    window.history.pushState({workspacePosition:position},'',location);
    history.current = {url,position};
    focusOnRoute.current = true;
    setPath(locationPath());
    setDrawer(false);
    window.scrollTo({top:0});
  }
  useEffect(() => {
    void bootstrap().then(data => { setBoot(data); document.title = data.config.appName; }).catch(failure => setError(message(failure)));
    const position = historyPosition(window.history.state);
    history.current = {url:currentUrl(),position:position ?? 0};
    if (position === null) window.history.replaceState({workspacePosition:0},'');
    const pop = (event:PopStateEvent) => {
      const url = currentUrl();
      if (url === history.current.url) return;
      const position = historyPosition(event.state);
      if (!confirmLeave()) {
        if (position !== null && position !== history.current.position) window.history.go(history.current.position - position);
        else window.history.pushState({workspacePosition:history.current.position},'',history.current.url);
        return;
      }
      unsaved.current = false;
      history.current = {url,position:position ?? 0};
      focusOnRoute.current = true;
      setPath(locationPath());
      setDrawer(false);
    };
    window.addEventListener('popstate',pop);
    return () => window.removeEventListener('popstate',pop);
  },[confirmLeave]);
  useEffect(() => {
    if (focusOnRoute.current) { focusOnRoute.current = false; main.current?.focus({preventScroll:true}); }
  },[path]);
  useEffect(() => {
    if (!drawer) return;
    closeMenu.current?.focus();
    const desktop = window.matchMedia('(min-width: 851px)');
    const resize = () => { if (desktop.matches) setDrawer(false); };
    const keyboard = (event:KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawer(false);
        window.requestAnimationFrame(()=>openMenu.current?.focus());
      }
      if (event.key !== 'Tab') return;
      const controls = sidebar.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length-1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown',keyboard);
    desktop.addEventListener('change',resize);
    return () => {
      window.removeEventListener('keydown',keyboard);
      desktop.removeEventListener('change',resize);
    };
  },[drawer]);
  if (!boot) return <main className="startup">{error ? <><ErrorNote error={error}/><button className="secondary" onClick={()=>window.location.reload()}>Reload</button></> : <Loading/>}</main>;
  const starter = path === '/workspace' || path === '/new' ? findStarter(new URLSearchParams(window.location.search).get('example')) : undefined;
  const welcome = path === '/onboarding' || (path === '/workspace' && !boot.profile.setupComplete);
  const route = path === '/workspace' ? starter ? '/new' : '/dashboard' : path;
  let view;
  let label = '';
  if (route === '/dashboard') { view = <Dashboard/>; label = 'Overview'; }
  else if (route === '/new' || route === '/trends') { view = <Composer key={route + (starter?.id ?? '')} discovery={route === '/trends'} starterTopic={starter?.topic}/>; label = route === '/trends' ? 'Discover' : 'New content'; }
  else if (route === '/drafts') { view = <DraftLibrary/>; label = 'Draft library'; }
  else if (route === '/visuals' || route.startsWith('/visuals/')) { view = <Visuals key={route} draftId={route.split('/')[2]}/>; label = 'Visual studio'; }
  else if (route === '/calendar') { view = <CalendarPage/>; label = 'Calendar'; }
  else if (route === '/runs') { view = <RunsPage/>; label = 'Run history'; }
  else if (route.startsWith('/runs/')) { view = <RunPage key={route} id={route.split('/')[2]}/>; label = 'Run details'; }
  else if (route.startsWith('/studio/')) { view = <Studio key={route} id={route.split('/')[2]}/>; label = 'Content studio'; }
  else if (route === '/brand') { view = <BrandPage/>; label = 'Brand voice'; }
  else if (route === '/settings') { view = <Settings/>; label = 'Settings'; }
  else { view = <Header title="Page not found" actions={<Link className="button secondary" href="/dashboard">Back to overview</Link>}/>; label = 'Page not found'; }

  return <Workspace.Provider value={{boot,navigate,setUnsaved,setProfile:profile=>setBoot({...boot,profile})}}>
    <a className="skip-link" href="#main">Skip to content</a>
    {welcome ? <RouteBoundary key="onboarding"><Suspense fallback={<main className="startup" id="main"><Loading/></main>}><Onboarding continueTo={starter ? '/new?example=' + starter.id : '/dashboard'}/></Suspense></RouteBoundary> : <div className="app-layout">
      {drawer && <div className="drawer-shade" onClick={closeDrawer} aria-hidden="true"/>}
      <aside ref={sidebar} id="sidebar" className={'sidebar' + (drawer ? ' drawer-open' : '')} role={drawer ? 'dialog' : undefined}
        aria-modal={drawer || undefined} aria-label={drawer ? 'Workspace navigation' : undefined}>
        <div className="identity"><Link href="/dashboard" className="brand-lockup"><img src="/mark.svg" alt=""/><span>{boot.config.appName}<small>Creator workspace</small></span></Link><button ref={closeMenu} className="icon-button close-drawer" aria-label="Close navigation" onClick={closeDrawer}><X size={20}/></button></div>
        <Link href="/new" className="button primary new-button"><Plus size={19}/> New content</Link>
        <nav aria-label="Main navigation"><div className="nav-label">Workspace</div>{menu.map(({href,label,icon:Icon}) => <Link href={href} key={href} aria-current={route === href || route.startsWith(href + '/') || (href === '/drafts' && route.startsWith('/studio/')) ? 'page' : undefined}><Icon size={18}/>{label}</Link>)}
          <div className="nav-label second">Configuration</div>{settings.map(({href,label,icon:Icon}) => <Link href={href} key={href} aria-current={route === href ? 'page' : undefined}><Icon size={18}/>{label}</Link>)}</nav>
        <div className="sidebar-footer"><Link href="/settings" className="runtime-label"><i className={boot.config.text.ready ? 'live' : ''}/>{boot.config.demo ? 'Demo mode' : 'Local workspace'}<ArrowUpRight size={13}/></Link><span>v{boot.config.version}</span></div>
      </aside>
      <div className="main-area" inert={drawer}>
        <div className="topbar"><button ref={openMenu} className="icon-button menu-toggle" onClick={()=>setDrawer(true)} aria-label="Open navigation" aria-expanded={drawer} aria-controls="sidebar"><Menu size={22}/></button>
          <div className="crumb"><span>Workspace</span><ChevronRight size={14}/><strong>{label}</strong></div>
          <div className="top-right"><Link href="/settings" className="icon-button" aria-label="Configuration and privacy"><CircleHelp size={19}/></Link><Link href="/brand" className="avatar" aria-label="Edit brand profile">{boot.profile.name.slice(0,1).toUpperCase()}</Link></div>
        </div>
        <main ref={main} className={'content-wrap' + (route.startsWith('/studio/') ? ' studio-wrap' : '')} id="main" tabIndex={-1}>
          <RouteBoundary key={route}><Suspense fallback={<Loading/>}>{view}</Suspense></RouteBoundary>
        </main>
      </div>
    </div>}
  </Workspace.Provider>;
}
