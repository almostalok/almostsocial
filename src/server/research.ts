import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { createHash } from 'node:crypto';
import ipaddr from 'ipaddr.js';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { webUrl, type RunInput } from '../shared/contracts.js';
import { now, uuid } from './db.js';
import { PublicError } from './config.js';

const MAX_FEED_BYTES = 1_500_000;
export type EvidenceInput = { canonical_url?:string; title:string; excerpt:string; published_at?:string; source_id?:string; evidence_type:'rss'|'manual'|'search'|'demo'; retrieved_at?:string };
export type Evidence = {
  id: string; canonical_url: string|null; title:string; excerpt:string; published_at:string|null; retrieved_at:string;
  source_id:string|null; evidence_type: EvidenceInput['evidence_type']; hash:string; freshness:'fresh'|'stale'|'undated'|'future';
};
const XML = new XMLParser({ ignoreAttributes:false, attributeNamePrefix:'@_', removeNSPrefix:true, parseTagValue:false, maxNestedTags: 60 });

export function normalizeUrl(value: string): string {
  const url = new URL(webUrl.parse(value));
  url.hash = '';
  url.hostname = url.hostname.replace(/\.$/,'');
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}
const unsafe = () => new PublicError('unsafe_feed', 'RSS feeds must use public HTTP(S) addresses on their standard ports.');
function hostName(url:URL) { return url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, ''); }
export function isPublicIp(address: string) {
  try {
    const parsed = ipaddr.process(address);
    if (parsed.range() !== 'unicast') return false;
    return parsed.kind() === 'ipv4' || (parsed as ipaddr.IPv6).match(ipaddr.IPv6.parse('2000::'),3);
  } catch { return false; }
}
export function feedUrl(value:string): URL {
  if (!webUrl.safeParse(value).success) throw unsafe();
  const url = new URL(value);
  const host = hostName(url);
  if (url.port || (isIP(host) ? !isPublicIp(host) : (!host.includes('.') || /\.(localhost|local|internal|test|invalid|example|onion|home\.arpa)$/i.test(host)))) throw unsafe();
  return url;
}
async function resolveFeed(url:URL, signal:AbortSignal) {
  const host = hostName(url);
  const family = isIP(host);
  if (family) return {address:host, family};
  const records = await new Promise<Awaited<ReturnType<typeof lookupAll>>>((resolve,reject) => {
    const aborted = () => reject(signal.reason);
    if (signal.aborted) { aborted(); return; }
    signal.addEventListener('abort',aborted,{once:true});
    lookupAll(host).then(resolve,reject).finally(() => signal.removeEventListener('abort',aborted));
  });
  if (!records.length || records.some(record => !isPublicIp(record.address))) throw unsafe();
  return records.find(record => record.family === 4) ?? records[0];
}
const lookupAll = (host:string) => lookup(host,{all:true,verbatim:true});
export async function publicFeed(value:string, sessionSignal:AbortSignal, proxyUrl?:string):Promise<{body:string; url:string}> {
  const signal = AbortSignal.any([sessionSignal,AbortSignal.timeout(9000)]);
  let url = feedUrl(value);
  for (let hop = 0; hop <= 3; hop++) {
    const address = await resolveFeed(url,signal);
    const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl,{timeout:8000}) : false;
    const destination = new URL(url.href);
    if (agent) destination.hostname = address.family === 6 ? '[' + address.address + ']' : address.address;
    try {
      const response = await new Promise<{redirect?:string; body?:string}>((resolve,reject) => {
        // The requested host supplies Host/SNI. The validated address supplies the actual socket.
        const request = (url.protocol === 'https:' ? https : http).get(destination,{
          agent, signal, family:address.family, lookup: (_host,_options,callback) => callback(null,address.address,address.family),
          ...(agent && !isIP(hostName(url)) ? {servername:hostName(url)} : {}),
          headers:{ host:url.host, accept:'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9', 'accept-encoding':'identity', 'user-agent':'AlmostSocial/0.1 (RSS reader)' },
        }, incoming => {
          const status = incoming.statusCode ?? 0;
          if ([301,302,303,307,308].includes(status) && incoming.headers.location) {
            incoming.destroy(); resolve({redirect:incoming.headers.location}); return;
          }
          if (status !== 200) {
            incoming.destroy(); reject(new PublicError('feed_status', 'Feed returned HTTP ' + status + '.')); return;
          }
          if ((incoming.headers['content-encoding'] && incoming.headers['content-encoding'] !== 'identity') || Number(incoming.headers['content-length']) > MAX_FEED_BYTES) {
            incoming.destroy(); reject(new PublicError('feed_size', 'Feed exceeds the supported size or encoding.')); return;
          }
          let bytes = 0;
          const parts: Buffer[] = [];
          incoming.on('error',reject);
          incoming.on('data',(part:Buffer) => {
            bytes += part.length;
            if (bytes > MAX_FEED_BYTES) { incoming.destroy(new PublicError('feed_size','Feed exceeds 1.5 MB.')); return; }
            parts.push(part);
          });
          incoming.on('end',() => resolve({body:Buffer.concat(parts).toString('utf8')}));
        });
        request.on('error',reject);
      });
      if (response.body !== undefined) return {body:response.body,url:url.href};
      if (!response.redirect) break;
      const target = feedUrl(new URL(response.redirect,url).href);
      if (url.protocol === 'https:' && target.protocol !== 'https:') throw unsafe();
      url = target;
    } finally { if (agent) agent.destroy(); }
  }
  throw new PublicError('feed_redirect','Feed returned too many redirects.');
}

type XMLValue = string | Record<string,unknown> | undefined;
function field(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && '#text' in value && typeof value['#text'] === 'string') return value['#text'];
  return '';
}
export const plain = (value:string, max = 800) => value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const array = <T>(value:T|T[]|undefined):T[] => value === undefined ? [] : Array.isArray(value) ? value : [value];
function publication(value?:string) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(+date) ? undefined : date.toISOString();
}
export function parseFeed(body:string, url:string, sourceId:string, limit:number): EvidenceInput[] {
  if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(body) || XMLValidator.validate(body) !== true)
    throw new PublicError('feed_xml','Feed contains invalid or unsupported XML.');
  const tree = XML.parse(body) as {rss?:{channel?:{item?:Record<string, XMLValue>|Record<string,XMLValue>[]}}; feed?:{entry?:Record<string,XMLValue>|Record<string,XMLValue>[]}};
  if (!tree?.rss?.channel && !tree?.feed) throw new PublicError('feed_xml','URL did not return an RSS or Atom feed.');
  return array(tree.rss?.channel?.item ?? tree.feed?.entry).slice(0,limit).flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const title = plain(field(item.title),240);
    if (!title) return [];
    const atomLink = array<XMLValue>(item.link).find(link => typeof link === 'object' && link !== null && ((!link['@_rel'] || link['@_rel'] === 'alternate') && typeof link['@_href'] === 'string'));
    const target = typeof atomLink === 'object' && atomLink !== null ? String(atomLink['@_href']) : field(item.link);
    let canonical_url: string|undefined;
    if (target) {
      try { canonical_url = normalizeUrl(new URL(target,url).href); } catch { /* keep titled evidence without a URL */ }
    }
    return [{ title, canonical_url, excerpt:plain(field(item.description ?? item.summary ?? item.content ?? item.encoded)),
      published_at:publication(field(item.pubDate ?? item.published ?? item.updated ?? item.date)), source_id:sourceId, evidence_type:'rss' }];
  });
}
export function consolidate(values: EvidenceInput[], days:number, max:number, retrieved = now()): Evidence[] {
  const urls = new Set<string>();
  const hashes = new Set<string>();
  const cutoff = Date.parse(retrieved) - days * 86_400_000;
  const future = Date.parse(retrieved) + 300_000;
  return values.flatMap(value => {
    let url: string|null;
    try { url = value.canonical_url ? normalizeUrl(value.canonical_url) : null; } catch { url = null; }
    const hash = createHash('sha256').update((value.title + '\n' + value.excerpt).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()).digest('hex');
    if ((url && urls.has(url)) || hashes.has(hash)) return [];
    if (url) urls.add(url);
    hashes.add(hash);
    const pub = publication(value.published_at) ?? null;
    const freshness = !pub ? 'undated' : Date.parse(pub) > future ? 'future' : Date.parse(pub) < cutoff ? 'stale' : 'fresh';
    return [{ ...value, canonical_url:url, id:uuid(), published_at:pub, hash, source_id:value.source_id ?? null,
      retrieved_at:value.retrieved_at ?? retrieved, freshness } satisfies Evidence];
  }).slice(0,max);
}

const words = (text:string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
const overlap = (query:Set<string>, text:string, limit:number) => {
  const target = words(text);
  return query.size ? Math.round([...query].filter(word => target.has(word)).length / query.size * limit) : 0;
};
export function rankScore(topic:string,audience:string, title:string,angle:string, refs:Evidence[]) {
  const distinct = new Set(refs.flatMap(ref => ref.canonical_url && ref.evidence_type !== 'manual'
    ? [publisherGroup(new URL(ref.canonical_url).hostname)] : []));
  const detail = {
    topical:overlap(words(topic),title + ' ' + angle + ' ' + refs.map(value => value.title).join(' '),40),
    audience:overlap(words(audience),title + ' ' + angle,25),
    freshness:Math.round(refs.filter(ref => ref.freshness === 'fresh').length / Math.max(refs.length,1) * 20),
    diversity:Math.min(15,Math.max(0,distinct.size - 1) * 5),
  };
  return {...detail, total:Object.values(detail).reduce((a,b) => a+b,0)};
}
function publisherGroup(host:string) {
  const parts = host.split('.');
  const commonCountrySuffix = /^(co|com|org|net|ac|gov)\.[a-z]{2}$/.test(parts.slice(-2).join('.'));
  return parts.slice(commonCountrySuffix ? -3 : -2).join('.');
}
const languageCodes:Record<string,string> = { english:'en', french:'fr', german:'de', spanish:'es', hindi:'hi', japanese:'jp', portuguese:'pt-br' };
export function searchUrl(input:RunInput, niche:string, date = new Date()) {
  const params = new URLSearchParams({q:[(input.topic || niche || 'independent technical creation').slice(0,250),niche && niche !== input.topic ? niche.slice(0,100) : ''].filter(Boolean).join(' '),count:'10', freshness:new Date(+date - input.days * 86_400_000).toISOString().slice(0,10) + 'to' + date.toISOString().slice(0,10), text_decorations:'false'});
  const lang = languageCodes[input.language.toLowerCase()] || (/^[a-z]{2}(?:-[a-z]{2})?$/i.test(input.language) ? input.language.toLowerCase() : '');
  if (lang) params.set('search_lang',lang);
  if (/^[a-z]{2}$/i.test(input.region)) params.set('country',input.region.toUpperCase());
  return 'https://api.search.brave.com/res/v1/web/search?' + params.toString();
}
