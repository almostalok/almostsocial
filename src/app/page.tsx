import type { Viewport } from 'next';
import { ArrowDown, ArrowRight, ArrowUpRight, CalendarDays, FilePenLine, LibraryBig, ShieldCheck } from 'lucide-react';
import { starters } from '../shared/starter';
import './landing.css';

export const dynamic = 'force-dynamic';
export const viewport: Viewport = { themeColor: '#f7f6f2' };

const repository = 'https://github.com/almostalok/almostsocial';
const downloads = `${repository}/actions/runs/48125274808#artifacts`;

const workflow = [
  { icon: LibraryBig, title: 'Find your angle', detail: 'Collect links, notes, and RSS evidence. Compare ideas before deciding what to write.' },
  { icon: FilePenLine, title: 'Make it yours', detail: 'Turn one idea into platform-ready drafts. Refine the hook, check the claims, and approve a revision.' },
  { icon: CalendarDays, title: 'Publish on your terms', detail: 'Prepare a visual brief, set a date, and export your approved copy when you’re ready.' },
];

function Brand() {
  return <a href="/" className="landing-brand" aria-label="AlmostSocial home">
    <img src="/mark.svg" alt="" width={26} height={26} /> AlmostSocial
  </a>;
}

export default function Landing() {
  return <div className="landing">
    <a className="skip-link" href="#landing-main">Skip to content</a>
    <header className="landing-header landing-wrap">
      <Brand />
      <nav aria-label="Landing page">
        <a href="#workflow">Workflow</a>
        <a href="#studio">Studio</a>
        <a href="#local">Get the app</a>
      </nav>
      <a className="landing-button landing-primary landing-header-action" href="/workspace">Open workspace <ArrowUpRight size={15} aria-hidden="true" /></a>
    </header>

    <main id="landing-main">
      <section className="landing-hero landing-wrap" aria-labelledby="landing-title">
        <p className="landing-kicker"><span aria-hidden="true" /> Your local editorial workspace</p>
        <h1 id="landing-title">Good ideas deserve <em>a second draft.</em></h1>
        <p className="landing-lede">Turn research and rough notes into thoughtful social posts. Draft, review, and plan from one workspace on your machine.</p>
        <div className="landing-actions">
          <a className="landing-button landing-primary" href="/workspace">Open workspace <ArrowUpRight size={17} aria-hidden="true" /></a>
          <a className="landing-button landing-secondary" href="#workflow">See how it works <ArrowDown size={16} aria-hidden="true" /></a>
        </div>
        <div className="landing-scene">
          <img className="landing-coast" src="/landing/coast.webp" alt="" width={1920} height={640} fetchPriority="high" />
          <form className="landing-starter" action="/workspace" aria-label="Start from an example">
            <div className="landing-starter-label"><FilePenLine size={18} aria-hidden="true" /><label htmlFor="landing-example">Start with an idea</label></div>
            <div className="landing-starter-controls">
              <select id="landing-example" name="example" defaultValue={starters[0].id}>
                {starters.map(starter => <option key={starter.id} value={starter.id}>{starter.label}</option>)}
              </select>
              <button type="submit" className="landing-button landing-primary">Use this example <ArrowRight size={16} aria-hidden="true" /></button>
            </div>
            <p>Opens an editable brief in your workspace.</p>
          </form>
        </div>
        <div className="landing-platforms" aria-label="Supported platforms">
          <span>Write for</span><ul><li>LinkedIn</li><li>X</li><li>Instagram</li><li>YouTube</li></ul>
        </div>
      </section>

      <section id="workflow" className="landing-section landing-wrap" aria-labelledby="landing-workflow-title">
        <p className="landing-kicker">The editorial workflow</p>
        <h2 id="landing-workflow-title">From a loose thought to a post you can stand behind.</h2>
        <div className="landing-workflow">
          {workflow.map(({icon: Icon, title, detail}) => <article key={title}>
            <Icon size={22} strokeWidth={1.6} aria-hidden="true" /><h3>{title}</h3><p>{detail}</p>
          </article>)}
        </div>
      </section>

      <section id="studio" className="landing-section landing-studio landing-wrap" aria-labelledby="landing-studio-title">
        <div>
          <p className="landing-kicker">Content Studio</p>
          <h2 id="landing-studio-title">The good parts are worth keeping.</h2>
          <p>See your draft beside the evidence that shaped it. Save revisions, revisit decisions, and keep your final approval tied to the version you reviewed.</p>
          <a className="landing-text-link" href="/drafts">Open the draft library <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <figure><img src="/landing/studio.webp" alt="AlmostSocial Content Studio showing a LinkedIn draft alongside an advisory review" loading="lazy" decoding="async" /></figure>
      </section>

      <section id="local" className="landing-wrap landing-local" aria-labelledby="landing-local-title">
        <div>
          <ShieldCheck size={26} strokeWidth={1.5} aria-hidden="true" />
          <h2 id="landing-local-title">Your work stays with you.</h2>
          <p>Drafts, evidence, and revisions are stored on your computer. The portable demo runs in your browser without an account or API key.</p>
        </div>
        <a className="landing-button landing-primary" href={downloads}>Get the portable app <ArrowUpRight size={17} aria-hidden="true" /></a>
      </section>
    </main>

    <footer className="landing-footer landing-wrap">
      <Brand />
      <a className="landing-text-link" href={repository}>GitHub <ArrowUpRight size={14} aria-hidden="true" /></a>
    </footer>
  </div>;
}
