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
export const terminalRuns = ['completed', 'partial_complete', 'failed', 'cancelled'];
export const terminalJobs = ['succeeded', 'failed', 'cancelled'];
export const workflowVersion = '0.1.0';
export const steps = ['research','rank','brief','write','review','creative','run-image'] as const;
export const stepLabels: Record<string,string> = {
  research:'Gather evidence', rank:'Rank topics', brief:'Build brief and hooks', write:'Write platform drafts',
  review:'Review drafts', creative:'Develop visual concepts', 'run-image':'Generate image',
  image:'Generate image', regenerate:'Regenerate section', 'review-draft':'Review revision', style:'Extract writing style',
};
