import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpRight, CalendarDays, ChevronRight, CircleHelp, Clapperboard, Compass, FileText, History, LayoutGrid, Menu, Plus, Settings2, X, Fingerprint } from 'lucide-react';
import { bootstrap, message, type Bootstrap } from './client.js';
import { ErrorNote, Header, Link, Loading, Workspace } from './ui.js';
import { Dashboard, CalendarPage, DraftLibrary, RunsPage } from './overview.js';
import { Composer, RunPage } from './runs.js';
import { Studio, Visuals } from './studio.js';
import { BrandPage, Onboarding, Settings } from './configuration.js';
import './styles.css';

const menu = [
  {href:'/dashboard',label:'Overview',icon:LayoutGrid}, {href:'/trends',label:'Discover',icon:Compass},
  {href:'/drafts',label:'Draft library',icon:FileText},{href:'/visuals',label:'Visual studio',icon:Clapperboard},
  {href:'/calendar',label:'Calendar',icon:CalendarDays},{href:'/runs',label:'Run history',icon:History},
];
const settings = [{href:'/brand',label:'Brand voice',icon:Fingerprint},{href:'/settings',label:'Settings',icon:Settings2}];
function locationPath() { return window.location.pathname.replace(/\/$/,'') || '/'; }
function App() {
  const [boot,setBoot] = useState<Bootstrap>();
  const [error,setError] = useState('');
  const [path,setPath] = useState(locationPath);
  const [drawer,setDrawer] = useState(false);
  function navigate(path:string) {
    if (path !== window.location.pathname) window.history.pushState({},'',path);
    setPath(locationPath()); setDrawer(false); window.scrollTo({top:0});
  }
  useEffect(() => {
    void bootstrap().then(data => { setBoot(data); document.title = data.config.appName; }).catch(failure => setError(message(failure)));
    const pop = () => { setPath(locationPath()); setDrawer(false); };
    window.addEventListener('popstate',pop);
    return () => window.removeEventListener('popstate',pop);
  },[]);
  useEffect(() => {
    if (!drawer) return;
    const escape = (event:KeyboardEvent) => { if (event.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown',escape);
    return () => window.removeEventListener('keydown',escape);
  },[drawer]);
  if (!boot) return <main className="startup">{error ? <><ErrorNote error={error}/><button className="secondary" onClick={()=>window.location.reload()}>Reload</button></> : <Loading/>}</main>;
  const welcome = path === '/onboarding' || (path === '/' && !boot.profile.setupComplete);
  const route = path === '/' ? '/dashboard' : path;
  let view;
  let label = '';
  if (route === '/dashboard') { view = <Dashboard/>; label = 'Overview'; }
  else if (route === '/new' || route === '/trends') { view = <Composer key={route} discovery={route === '/trends'}/>; label = route === '/trends' ? 'Discover' : 'New content'; }
  else if (route === '/drafts') { view = <DraftLibrary/>; label = 'Draft library'; }
  else if (route === '/visuals' || route.startsWith('/visuals/')) { view = <Visuals key={route} draftId={route.split('/')[2]}/>; label = 'Visual studio'; }
  else if (route === '/calendar') { view = <CalendarPage/>; label = 'Calendar'; }
  else if (route === '/runs') { view = <RunsPage/>; label = 'Run history'; }
  else if (route.startsWith('/runs/')) { view = <RunPage key={route} id={route.split('/')[2]}/>; label = 'Run details'; }
  else if (route.startsWith('/studio/')) { view = <Studio key={route} id={route.split('/')[2]}/>; label = 'Content studio'; }
  else if (route === '/brand') { view = <BrandPage/>; label = 'Brand voice'; }
  else if (route === '/settings') { view = <Settings/>; label = 'Settings'; }
  else { view = <Header title="Page not found" actions={<Link className="button secondary" href="/dashboard">Back to overview</Link>}/>; label = 'Page not found'; }

  return <Workspace.Provider value={{boot,navigate,setProfile:profile=>setBoot({...boot,profile})}}>
    <a className="skip-link" href="#main">Skip to content</a>
    {welcome ? <Onboarding/> : <div className="app-layout">
      {drawer && <button className="drawer-shade" aria-label="Close navigation" onClick={()=>setDrawer(false)}/>}
      <aside className={'sidebar' + (drawer ? ' drawer-open' : '')}>
        <div className="identity"><Link href="/dashboard" className="brand-lockup"><img src="/mark.svg" alt=""/><span>{boot.config.appName}<small>Creator workspace</small></span></Link><button className="icon-button close-drawer" aria-label="Close navigation" onClick={()=>setDrawer(false)}><X size={20}/></button></div>
        <Link href="/new" className="button primary new-button"><Plus size={19}/> New content</Link>
        <nav aria-label="Main navigation"><div className="nav-label">Workspace</div>{menu.map(({href,label,icon:Icon}) => <Link href={href} key={href} aria-current={route === href || route.startsWith(href + '/') || (href === '/drafts' && route.startsWith('/studio/')) ? 'page' : undefined}><Icon size={18}/>{label}</Link>)}
          <div className="nav-label second">Configuration</div>{settings.map(({href,label,icon:Icon}) => <Link href={href} key={href} aria-current={route === href ? 'page' : undefined}><Icon size={18}/>{label}</Link>)}</nav>
        <div className="sidebar-footer"><Link href="/settings" className="runtime-label"><i className={boot.config.text.ready ? 'live' : ''}/>{boot.config.demo ? 'Demo mode' : 'Local workspace'}<ArrowUpRight size={13}/></Link><span>v{boot.config.version}</span></div>
      </aside>
      <div className="main-area">
        <div className="topbar"><button className="icon-button menu-toggle" onClick={()=>setDrawer(true)} aria-label="Open navigation" aria-expanded={drawer}><Menu size={22}/></button>
          <div className="crumb"><span>Workspace</span><ChevronRight size={14}/><strong>{label}</strong></div>
          <div className="top-right"><Link href="/settings" className="icon-button" aria-label="Configuration and privacy"><CircleHelp size={19}/></Link><Link href="/brand" className="avatar" aria-label="Edit brand profile">{boot.profile.name.slice(0,1).toUpperCase()}</Link></div>
        </div>
        <main className={'content-wrap' + (route.startsWith('/studio/') ? ' studio-wrap' : '')} id="main">{view}</main>
      </div>
    </div>}
  </Workspace.Provider>;
}

createRoot(document.getElementById('root')!).render(<App/>);
