import type { Content, Target } from '../shared/contracts.js';

// Deliberately deterministic fixtures. The demo adapter is selected only by environment.
export function demo(task:string, data:unknown): unknown {
  const input = data as {topic?:string; evidence?:{id:string;title:string}[]; target?:Target; content?:Content; section?:string; instruction?:string};
  const topic = input.topic?.trim().slice(0,145) || 'Keeping an evidence trail';
  const evidenceIds = (input.evidence ?? []).slice(0,2).map(item => item.id);
  const target = input.target ?? {platform:'linkedin',format:'post'};
  const hooks = [
    {text:'Keep one source beside every claim you plan to publish.',technique:'Practical rule',whyItFits:'It gives a creator something concrete to try.',riskNotes:''},
    {text:'What would you need to prove the strongest sentence in your draft?',technique:'Question',whyItFits:'It invites a specific editing pass.',riskNotes:''},
    {text:'A useful draft starts with a small, visible evidence trail.',technique:'Editorial observation',whyItFits:'It leads into the workflow naturally.',riskNotes:''},
  ];
  if (task === 'connection') return {ok:true};
  if (task === 'rank') return {candidates:['Practical checklist','Behind the workflow','Evidence and limitations'].map((angle,i) => ({
    headline:[topic,'A workflow for ' + topic,'Questions to ask about ' + topic][i],angle,
    whyRelevant:'A demo angle for creators who want a grounded editorial process.', scoreReason:'Relevance is estimated from topic and evidence.',
    evidenceIds, limitations:evidenceIds.length ? 'Review the supplied context and source dates before citing claims.' : 'No evidence was available. Use this angle as an editorial opinion.',
  }))};
  if (task === 'brief') return { objective:'Share a useful editorial practice.',platform:target.platform,audience:'Technical creators',
    bigIdea:topic,factualClaims:[],narrativeArc:'Begin with one claim, verify it, and end with a repeatable check.',
    cta:'Try it on your next draft.',riskNotes:'Demo fixture. Check the sources and add your own facts.',hooks };
  if (task === 'write') {
    const body = target.platform === 'linkedin'
      ? 'Keep one source beside every claim you plan to publish.\n\nStart with a sentence you want readers to remember. Mark what you observed, then link the material that supports it. If a fact still needs a check, keep it in your notes while you edit.\n\nThat gives your reviewer a practical place to start.'
      : target.platform === 'youtube'
        ? 'A practical workflow for keeping sources beside the claims you make. Follow a short example from notes to an editorial review.'
        : 'Keep the source beside the claim. Check it during your next editorial pass.';
    const blocks = target.format === 'thread'
      ? [{heading:'Opening',text:'Keep one source beside every claim you plan to publish.'},{heading:'Close',text:'During review, open the original source and check the specific sentence it supports.'}]
      : target.format === 'carousel'
        ? [{heading:'Start with one claim',text:'Choose the sentence readers should remember.'},{heading:'Add the evidence',text:'Keep a link and a short note beside that sentence.'}]
        : target.format === 'reel'
          ? [{heading:'Opening shot',text:'Close-up of a claim and its source in a notebook. On-screen text: Show the source.'},{heading:'Closing shot',text:'Check the claim against the notes. On-screen text: Verify before you post.'}]
          : target.format === 'video'
            ? [{heading:'Alternate title',text:'A simple evidence checklist for your content'},{heading:'Script outline',text:'Introduce the single-claim check, demonstrate one source, then recap the steps.'},{heading:'Thumbnail',text:'Show a marked-up note beside a simple source card. Overlay: Source Check.'}]
            : [];
    return {...target,title:target.platform === "youtube" ? topic.slice(0,100) : topic,body:target.format === 'thread' ? '' : body,blocks,cta:'Try it on your next draft.',
      keywords:['editorial workflow'],hashtags:['#ContentCreation'],sourceRefs:evidenceIds,claims:[]};
  }
  if (task === 'review') return {status:'needs_review',findings:[{severity:'info',category:'Evidence',excerpt:'',
    reason:'Demo review. Verify every factual statement before publication.',proposedFix:'Open the source links and compare the claims to the original material.'}],unsupportedClaims:[],suggestedRevision:''};
  if (task === 'creative') return {concepts:[
    {concept:'The editorial desk',aspectRatio:'1:1',layout:'Single focal point with room above for type.',
      overlayText:'Show your sources',artDirection:'Editorial still life. Soft side light, warm paper and graphite.',
      prompt:'Editorial still life with a graphite pencil next to two unbranded index cards on a charcoal worktop, soft daylight, squared composition, no visible writing.',
      negativeGuidance:'Avoid logos and legible text.',altText:'A pencil rests beside blank index cards on a dark desk.',requiredAssets:[],disclosureNotes:'Disclose synthetic imagery where appropriate.'},
    {concept:'From source to draft',aspectRatio:'3:2',layout:'Two sheets connected through a quiet diagonal composition.',
      overlayText:'Source to draft',artDirection:'Tactile paper shapes and restrained earth tones.',
      prompt:'A spare editorial photograph of two layered sheets of off-white paper linked by a muted green pencil, landscape framing, no visible text.',
      negativeGuidance:'Avoid product screenshots.',altText:'A green pencil lies across two overlapping sheets of paper.',requiredAssets:[],disclosureNotes:'Describe mockups as illustrations.'},
  ]};
  if (task === 'style') return {summary:'Short paragraphs, specific verbs and a practical close.',characteristics:['Plain vocabulary','Actionable endings'],limitations:'Demo suggestion. Confirm against your real writing before adopting.'};
  if (task === 'regenerate' && input.content) {
    const text = input.instruction?.trim() || 'Start with a concrete example and show the source.';
    if (input.section === 'blocks') return {blocks:input.content.blocks.map((block,i) => i ? block : {...block,text})};
    return {text};
  }
  throw new Error('Unknown demo task');
}
