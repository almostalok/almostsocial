import twitterText from 'twitter-text';
import type { Content } from './contracts.js';

export function postBody(content:Content) {
  return [content.body,content.cta,content.hashtags.join(' ')].filter(Boolean).join('\n\n');
}
export function plainText(content:Content) {
  const blocks = content.blocks.map((block,i) => {
    if (content.format === 'thread') return block.text;
    return [block.heading || 'Section ' + (i + 1),block.text].join('\n');
  });
  if (content.format === 'thread') return [blocks.join('\n\n---\n\n'),content.cta,content.hashtags.join(' ')].filter(Boolean).join('\n\n');
  if (content.format === 'video') return [content.title,postBody(content),...blocks].join('\n\n');
  return [postBody(content),...blocks].filter(Boolean).join('\n\n');
}
export function checks(content:Content,excluded:string[] = []) {
  const warnings:string[] = [];
  const body = postBody(content);
  const text = plainText(content);
  const size = [...body].length;
  let measure = size + ' characters';
  if (content.platform === 'linkedin' && size > 3000) warnings.push('LinkedIn text exceeds the 3,000-character workspace limit.');
  if (content.platform === 'instagram' && size > 2200) warnings.push('Instagram caption exceeds the 2,200-character workspace limit.');
  if (content.platform === 'youtube') {
    if ([...content.title].length > 100) warnings.push('YouTube title exceeds 100 characters.');
    if (new TextEncoder().encode(body).length > 5000) warnings.push('YouTube description exceeds 5,000 UTF-8 bytes.');
  }
  if (content.platform === 'x') {
    const posts = content.format === 'thread' ? content.blocks.map((block,i) => i === content.blocks.length - 1
      ? [block.text,content.cta,content.hashtags.join(' ')].filter(Boolean).join('\n\n') : block.text) : [body];
    const parsed = posts.map(value => twitterText.parseTweet(value));
    parsed.forEach(({valid},i) => {
      if (!valid) warnings.push((content.format === 'thread' ? 'Post ' + (i+1) : 'X post') + ' is outside X standard weighted text limits or contains unsupported characters.');
    });
    measure = parsed.map(post => post.weightedLength).join(' / ') + ' weighted characters (280 per post)';
  }
  const lowercase = text.toLowerCase();
  for (const phrase of excluded) if (lowercase.includes(phrase.toLowerCase())) warnings.push('Contains excluded phrase “' + phrase + '”.');
  if (/\[(?:insert|add|verify|placeholder|confirm|your)[^\]]*\]/i.test(text)) warnings.push('Resolve bracketed placeholders before posting.');
  const paragraphs = content.body.split(/\n\s*\n/).map(p => p.trim().toLowerCase()).filter(Boolean);
  if (paragraphs.length !== new Set(paragraphs).size) warnings.push('The draft repeats one or more paragraphs.');
  return {measure,warnings};
}
export const instructions = {
  linkedin:'One punchy, honest opening line, readable paragraphs, a substantive narrative, optional CTA and limited relevant hashtags. Keep published text under 3,000 characters. Put the post in body and leave blocks empty.',
  x:'For single, write one short post in body. For thread, use 2–12 ordered blocks with publication text in each block.text, leave body blank and put optional CTA and hashtags in the last post budget. Stay within 280 weighted characters per post, with URLs weighted as 23 characters.',
  instagram:'Write a caption in body and relevant hashtags. Carousel blocks are slides with heading and body copy. Reel blocks are ordered shots with on-screen text and direction. For caption only, leave blocks empty. Caption budget is 2,200 characters.',
  youtube:'Put the primary title in title, description in body, and additional title options, script/outline segments and thumbnail direction in clearly named blocks. Title at most 100 characters, description at most 5,000 UTF-8 bytes. Add chapters only for supplied real timings.',
};
