import { z } from 'zod';

export const platforms = ['linkedin', 'x', 'instagram', 'youtube'] as const;
export type Platform = typeof platforms[number];
export const platformNames: Record<Platform, string> = {
  linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram', youtube: 'YouTube',
};
export const formats = {
  linkedin: ['post'], x: ['single', 'thread'], instagram: ['caption', 'carousel', 'reel'], youtube: ['video'],
} as const;
export const formatNames: Record<string, string> = {
  post: 'Post', single: 'Single post', thread: 'Thread', caption: 'Caption', carousel: 'Carousel copy',
  reel: 'Reel outline', video: 'Video package',
};
export const targets = z.discriminatedUnion('platform', [
  z.object({ platform: z.literal('linkedin'), format: z.enum(formats.linkedin) }),
  z.object({ platform: z.literal('x'), format: z.enum(formats.x) }),
  z.object({ platform: z.literal('instagram'), format: z.enum(formats.instagram) }),
  z.object({ platform: z.literal('youtube'), format: z.enum(formats.youtube) }),
]);
export type Target = z.infer<typeof targets>;
export const id = z.uuid();
export const short = z.string().trim().min(1).max(240);
export const note = z.string().trim().max(12_000);
export const webUrl = z.string().trim().max(2048).refine(value => {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}, 'Enter an HTTP or HTTPS URL without credentials');
export const list = z.array(z.string().trim().min(1).max(240)).max(20);
export const tz = z.string().min(1).max(100).refine(value => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}, 'Enter an IANA timezone');
export const profileSchema = z.object({
  name: short, bio: note.default(''), niche: z.string().trim().max(240).default(''),
  interests: list.default([]), audience: z.string().trim().max(1000).default(''), goals: list.default([]),
  tone: z.string().trim().max(500).default('Conversational and specific'), language: short.default('English'),
  timezone: tz.default('UTC'), preferred: list.default([]), excluded: list.default([]), facts: list.default([]),
  platforms: z.array(z.enum(platforms)).min(1).max(4).refine(values => new Set(values).size === values.length).default(['linkedin']),
  confirmedStyle: z.string().trim().max(4000).default(''), setupComplete: z.boolean().default(false),
});
export type Profile = z.infer<typeof profileSchema>;
export const sampleSchema = z.object({ platform: z.enum(platforms), text: note.min(1) });
export const manualSchema = z.object({ title: short, url: webUrl.optional(), note: note.default('') })
  .refine(value => Boolean(value.url || value.note), 'Provide a source note or URL');
const sourceInput = z.object({ title: short, url: webUrl.optional(), note: note.default(''), enabled: z.boolean().default(true) });
export const sourceSchema = z.discriminatedUnion('kind', [
  sourceInput.extend({ kind: z.literal('rss'), url: webUrl }),
  sourceInput.extend({ kind: z.literal('manual') }),
]).refine(value => Boolean(value.url || value.note), 'Provide a source note or URL');
export const runSchema = z.object({
  kind: z.enum(['content', 'research']).default('content'),
  topic: z.string().trim().max(500).default(''), objective: z.string().trim().max(1000).default(''),
  audience: z.string().trim().max(1000).default(''), language: z.string().trim().max(100).default(''),
  region: z.string().trim().max(100).default(''), tone: z.string().trim().max(500).default(''), context: note.default(''),
  researchMode: z.enum(['manual', 'research']).default('manual'),
  days: z.coerce.number().int().min(1).max(365).default(30),
  sourceIds: z.array(id).max(30).optional(), sources: z.array(manualSchema).max(15).default([]),
  search: z.boolean().default(false), autoSelect: z.boolean().default(false),
  generateImage: z.boolean().default(false), targets: z.array(targets).min(1).max(4),
}).superRefine((value, ctx) => {
  if (new Set(value.targets.map(target => target.platform)).size !== value.targets.length)
    ctx.addIssue({ code: 'custom', path: ['targets'], message: 'Choose one format per platform' });
  if (!value.topic && value.researchMode === 'manual')
    ctx.addIssue({ code: 'custom', path: ['topic'], message: 'Enter a topic for manual mode' });
  if ((value.search || value.kind === 'research') && value.researchMode !== 'research')
    ctx.addIssue({ code: 'custom', path: ['researchMode'], message: 'Select research mode for discovery and search' });
  if (value.kind === 'research' && (value.autoSelect || value.generateImage))
    ctx.addIssue({ code: 'custom', path: ['kind'], message: 'Choose a topic before creating drafts from discovery' });
});
export type RunInput = z.infer<typeof runSchema>;
const rationale = z.string().trim().min(1).max(360);
const guidance = z.string().trim().max(500);
export const candidateSchema = z.object({
  headline: short, angle: short, whyRelevant: rationale, scoreReason: rationale,
  evidenceIds: z.array(id).max(25), limitations: guidance,
});
export const rankedSchema = z.object({ candidates: z.array(candidateSchema).min(3).max(5) });
export const claimSchema = z.object({ text: note.min(1), evidenceIds: z.array(id).max(15) });
export const hookSchema = z.object({ text: z.string().trim().min(1).max(500), technique: short, whyItFits: guidance, riskNotes: guidance });
export const briefSchema = z.object({
  objective: guidance, platform: z.enum(platforms), audience: guidance, bigIdea: rationale,
  factualClaims: z.array(claimSchema).max(20), narrativeArc: guidance, cta: guidance, riskNotes: guidance,
  hooks: z.array(hookSchema).length(3),
});
export type Brief = z.infer<typeof briefSchema>;
export const contentSchema = z.object({
  platform: z.enum(platforms), format: z.string(), title: short,
  body: note, blocks: z.array(z.object({ heading: z.string().trim().max(240), text: note.min(1) })).max(25),
  cta: z.string().trim().max(600), keywords: list, hashtags: z.array(z.string().trim().regex(/^#[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*$/u).max(70)).max(8),
  sourceRefs: z.array(id).max(40), claims: z.array(claimSchema).max(20),
}).superRefine((value, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (!(formats[value.platform] as readonly string[]).includes(value.format)) issue('format', 'Invalid platform format');
  if (value.format === 'thread' && (value.blocks.length < 2 || value.blocks.length > 12)) issue('blocks', 'Use 2–12 posts');
  if (['carousel', 'reel', 'video'].includes(value.format) && value.blocks.length < 2) issue('blocks', 'Use at least two structured sections');
  if (value.format !== 'thread' && !value.body) issue('body', 'Provide the main text');
  if (['single', 'post', 'caption'].includes(value.format) && value.blocks.length) issue('blocks', 'This format uses the main text only');
});
export type Content = z.infer<typeof contentSchema>;
export const reviewSchema = z.object({
  status: z.enum(['ready', 'needs_review']),
  findings: z.array(z.object({
    severity: z.enum(['info', 'warning', 'critical']), category: short, excerpt: note, reason: note.min(1), proposedFix: note,
  })).max(30),
  unsupportedClaims: z.array(z.string().max(1000)).max(25), suggestedRevision: note,
});
export type Review = z.infer<typeof reviewSchema>;
export const conceptSchema = z.object({
  concept: short, aspectRatio: z.enum(['1:1', '2:3', '3:2']), layout: guidance, overlayText: guidance,
  artDirection: guidance, prompt: z.string().trim().min(1).max(2000), negativeGuidance: guidance, altText: z.string().trim().min(1).max(500),
  requiredAssets: list, disclosureNotes: guidance,
});
export const creativeSchema = z.object({ concepts: z.array(conceptSchema).min(2).max(3) });
export const styleSchema = z.object({ summary: note.min(1), characteristics: list, limitations: note.min(1) });
export const sectionSchema = z.object({ baseRevisionId: id, section: z.enum(['body','hook','cta','blocks']), instruction: z.string().trim().max(1000).default('') });
export const updateDraftSchema = z.object({ baseRevisionId: id, content: contentSchema, reviewNow: z.boolean().default(false) });
export const imageSchema = z.object({
  draftId: id, prompt: note.min(1), aspectRatio: conceptSchema.shape.aspectRatio, altText: conceptSchema.shape.altText,
  consent: z.literal(true),
}).strict();
export type Concept = z.infer<typeof conceptSchema>;
export type Style = z.infer<typeof styleSchema>;
export const terminalRuns = ['completed', 'partial_complete', 'failed', 'cancelled'];
export const terminalJobs = ['succeeded', 'failed', 'cancelled'];
export const workflowVersion = '0.1.0';
export const steps = ['research','rank','brief','write','review','creative','run-image'] as const;
export const stepLabels: Record<string,string> = {
  research:'Gather evidence', rank:'Rank topics', brief:'Build brief and hooks', write:'Write platform drafts',
  review:'Review drafts', creative:'Develop visual concepts', 'run-image':'Generate image',
  image:'Generate image', regenerate:'Regenerate section', 'review-draft':'Review revision', style:'Extract writing style',
};
