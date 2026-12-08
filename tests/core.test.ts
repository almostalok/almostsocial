import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { checks, plainText } from '../src/shared/formatting.js';
import { contentSchema, profileSchema, runSchema, type Content } from '../src/shared/contracts.js';
import { readConfig, ready } from '../src/server/config.js';
import { consolidate, feedUrl, isPublicIp, normalizeUrl, parseFeed, rankScore } from '../src/server/research.js';
import { providers, type StepContext } from '../src/server/providers.js';
import { plannedInstant, verifyRefs } from '../src/server/store.js';
import { assetPath, prepareAsset } from '../src/server/assets.js';
import sharp from 'sharp';

const sourceId = '5d58f1f4-edb8-4dcb-8bfc-f6f234bc2844';
const feed = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Documentation</title>
<item><title>Open source notes</title><link>https://www.example.org/item?utm_medium=rss&amp;id=1#header</link><pubDate>Thu, 12 Nov 2026 12:00:00 GMT</pubDate><description><![CDATA[<p>A note with <em>markup</em>.</p>]]></description></item>
<item><title>Duplicate URL</title><link>https://www.example.org/item?id=1</link></item>
<item><title>Undated notes</title><link>https://example.net/item</link></item>
</channel></rss>`;
const ctx = (signal?:AbortSignal): StepContext => ({signal:signal ?? new AbortController().signal,spend:()=>{},record:()=>{}});
test('RSS and Atom normalize links, bound excerpts, deduplicate and preserve date uncertainty',()=>{
  const extracted = parseFeed(feed,'https://example.org/rss',sourceId,4);
  assert.equal(extracted[0].excerpt,'A note with markup .');
  const items = consolidate(extracted,30,20,'2026-12-01T00:00:00Z');
  assert.equal(items.length,2);
  assert.equal(items[0].canonical_url,'https://www.example.org/item?id=1');
  assert.equal(items[0].freshness,'fresh');
  assert.equal(items[1].freshness,'undated');
  assert.equal(consolidate(extracted,1,20,'2026-12-01T00:00:00Z')[0].freshness,'stale');
  assert.equal(consolidate(extracted,1,20,'2026-11-01T00:00:00Z')[0].freshness,'future');
  assert.equal(normalizeUrl('https://EXAMPLE.com/?b=2&a=1&fbclid=x#fragment'),'https://example.com/?a=1&b=2');
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom note</title><link href="/other" rel="alternate"/><updated>2026-11-30T17:00:01Z</updated><summary>Summary</summary></entry></feed>';
  assert.equal(parseFeed(atom,'https://example.org/atom',sourceId,4)[0].canonical_url,'https://example.org/other');
  assert.throws(()=>parseFeed('<rss><x></rss>','https://example.org/rss',sourceId,4),/XML/);
  assert.throws(()=>parseFeed('<!DOCTYPE rss [<!ENTITY a "test">]><rss/>','https://example.org/rss',sourceId,4),/XML/);
});
test('RSS network policy rejects reserved addresses, unexpected ports and credentials',()=>{
  for (const value of ['http://localhost/feed','http://127.1/feed','http://10.0.0.1/feed','http://0x7f000001/feed',
    'http://169.254.169.254/feed','http://[::1]/feed','http://[::ffff:192.168.0.1]/feed','https://example.org:8443/rss',
    'https://a:b@example.org/rss','file:///tmp/rss','https://host.docker.internal/rss','https://metadata.google.internal/']) {
    assert.throws(()=>feedUrl(value),/public HTTP/);
  }
  assert.equal(feedUrl('https://www.rfc-editor.org/feeds/rfcrss.xml').hostname,'www.rfc-editor.org');
  assert.equal(isPublicIp('192.0.2.5'),false);
  assert.equal(isPublicIp('ff02::1'),false);
  assert.equal(isPublicIp('2001:db8::4'),false);
  assert.equal(isPublicIp('8.8.8.8'),true);
  assert.throws(()=>readConfig({APP_URL:'http://workspace.example.org'}),/HTTPS outside loopback/);
});
test('transparent topic score and evidence references are deterministic',()=>{
  const items = consolidate(parseFeed(feed,'https://example.org/rss',sourceId,4),30,20,'2026-12-01T00:00:00Z');
  const score = rankScore('Open source','technical creators','Open source notes','For technical creators',items);
  assert.deepEqual(score,{topical:40,audience:25,freshness:10,diversity:5,total:80});
  assert.deepEqual(rankScore('Open source','technical creators','Open source notes','For technical creators',items),score);
  verifyRefs([items[0].id],items);
  assert.throws(()=>verifyRefs([sourceId],items),/evidence IDs/);
  assert.equal(runSchema.safeParse({targets:[{platform:'linkedin',format:'post'}]}).success,false);
  assert.equal(profileSchema.safeParse({name:'Workspace',timezone:'invalid/timezone'}).success,false);
});
const xContent:Content = {platform:'x',format:'thread',title:'Draft',body:'',blocks:[{heading:'First',text:'https://example.org/a-long-url'},{heading:'Second',text:'A short ending.'}],cta:'',keywords:[],hashtags:[],sourceRefs:[],claims:[]};
test('platform constraints preserve separate blocks with weighted X lengths, and flag oversize text',()=>{
  assert.match(plainText(xContent),/---/);
  assert.match(checks(xContent).measure,/23 \/ 15/);
  assert.deepEqual(checks(xContent).warnings,[]);
  assert.equal(checks({...xContent,blocks:[{heading:'First',text:'漢'.repeat(141)},xContent.blocks[1]]}).warnings.length,1);
  const linkedin = {...xContent,platform:'linkedin' as const,format:'post',body:'a'.repeat(3001),blocks:[]};
  assert.ok(contentSchema.safeParse(linkedin).success);
  assert.match(checks(linkedin).warnings[0],/3,000/);
  assert.match(checks({...linkedin,platform:'instagram',format:'caption'}).warnings[0],/2,200/);
  assert.equal(contentSchema.safeParse({...linkedin,format:'thread'}).success,false);
});
test('planned wall time validates dates and DST and retains instant',()=>{
  assert.equal(plannedInstant('2031-02-03','09:00','Asia/Kolkata'),'2031-02-03T03:30:00.000Z');
  assert.throws(()=>plannedInstant('2026-11-01','01:30','America/New_York'),/ambiguous/);
  assert.throws(()=>plannedInstant('2026-03-08','02:30','America/New_York'),/ambiguous/);
  assert.throws(()=>plannedInstant('2031-02-29','09:00','UTC'),/valid local date/);
});
test('asset handling verifies signatures, normalizes to WebP, rejects corrupt images and paths',async()=>{
  const source = await sharp({create:{width:12,height:12,channels:3,background:'#050505'}}).png().withMetadata().toBuffer();
  const prepared = await prepareAsset(source);
  const info = await sharp(prepared.bytes).metadata();
  assert.equal(info.format,'webp');
  assert.equal(info.exif,undefined);
  assert.equal(prepared.width,12);
  await assert.rejects(prepareAsset(Buffer.from('<svg></svg>')),/PNG/);
  await assert.rejects(prepareAsset(source.subarray(0,12)),/corrupt/);
  assert.throws(()=>assetPath(readConfig({}), '../secret'),/identifier/);
  assert.equal(ready(readConfig({})).image.ready,false);
});
test('text adapter validates OpenAI-shaped output and classifies failures without upstream text',async t=>{
  const cfg = readConfig({TEXT_API_KEY:'fixture-secret',TEXT_MODEL:'fixture-model'});
  const ai = providers(cfg), shape = z.object({ok:z.literal(true)});
  let mocked = new Response();
  const call = ()=>ai.text(ctx(),'connection','Return a JSON object',{},shape);
  const fetched = t.mock.method(globalThis,'fetch',async (_input:RequestInfo|URL,_init?:RequestInit)=>mocked);
  mocked = Response.json({choices:[{message:{content:'{"ok":true}'}}],usage:{total_tokens:7}});
  assert.deepEqual(await call(),{ok:true});
  mocked = Response.json({choices:[{message:{content:JSON.stringify({...xContent,hashtags:['Open Source','#स्रोत','#स्रोत','%%%']})}}]});
  const normalized = await ai.text(ctx(),'write','Return JSON',{},contentSchema);
  assert.deepEqual(normalized.hashtags,['#OpenSource','#स्रोत']);
  const linkedin = {...xContent,platform:'linkedin',format:'post',body:'A post',blocks:[]};
  mocked = Response.json({choices:[{message:{content:JSON.stringify(linkedin)}}]});
  const structured = providers({...cfg,TEXT_JSON_MODE:'json_schema'});
  assert.equal((await structured.text(ctx(),'write','Return JSON',{target:{platform:'linkedin',format:'post'},evidence:[]},contentSchema)).format,'post');
  const contract = JSON.parse(String(fetched.mock.calls.at(-1)?.arguments[1]?.body)).response_format.json_schema.schema.properties;
  assert.deepEqual(contract.platform.enum,['linkedin']);
  assert.deepEqual(contract.format.enum,['post']);
  assert.equal(contract.blocks.maxItems,0);
  assert.equal(contract.sourceRefs.maxItems,0);
  const [url,request] = fetched.mock.calls[0].arguments;
  assert.equal(url,'https://api.openai.com/v1/chat/completions');
  assert.equal(JSON.parse(String(request?.body)).response_format.type,'json_object');
  mocked = Response.json({choices:[{message:{content:'{"ok":"no"}'}}]});
  await assert.rejects(call(),{code:'invalid_output'});
  mocked = Response.json({error:'fixture-secret'},{status:429,headers:{'retry-after':'2'}});
  await assert.rejects(call(),{code:'provider_rate_limit',retryAfterMs:2000,retryable:true});
  mocked = Response.json({error:'fixture-secret'},{status:401});
  await assert.rejects(call(),error=>error instanceof Error && !error.message.includes('fixture-secret') && 'code' in error && error.code==='provider_auth');
  mocked = Response.json({choices:[{message:{content:null,refusal:'rejected'}}]});
  await assert.rejects(call(),{code:'provider_refused'});
  await assert.rejects(providers(readConfig({TEXT_PROVIDER:'openai-compatible'})).text(ctx(),'connection','Return JSON',{},shape),{code:'text_unconfigured'});
});
test('text request aborts and provider timeouts remain distinct',async t=>{
  const realTimeout = AbortSignal.timeout;
  t.mock.method(AbortSignal,'timeout',()=>realTimeout(1));
  t.mock.method(globalThis,'fetch',async (_input:unknown,init:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
    if (init.signal?.aborted) reject(init.signal.reason);
    else init.signal?.addEventListener('abort',()=>reject(init.signal?.reason),{once:true});
  }));
  const keepAlive = setInterval(()=>{},100);
  const ai = providers(readConfig({TEXT_PROVIDER:'openai-compatible',TEXT_MODEL:'fixture',TEXT_API_KEY:'fixture'}));
  try {
    await assert.rejects(ai.text(ctx(),'connection','Return JSON',{},z.object({ok:z.literal(true)})),{code:'provider_timeout'});
    const cancelled = new AbortController();
    cancelled.abort(new Error('Cancelled intentionally'));
    await assert.rejects(ai.text(ctx(cancelled.signal),'connection','Return JSON',{},z.object({ok:z.literal(true)})),/Cancelled intentionally/);
  } finally { clearInterval(keepAlive); }
});
test('optional search and image adapters enforce documented request shapes and uncertainty',async t=>{
  const cfg = readConfig({SEARCH_PROVIDER:'brave',SEARCH_API_KEY:'fixture',IMAGE_PROVIDER:'openai',IMAGE_API_KEY:'fixture'});
  const ai = providers(cfg);
  let mocked:Response;
  const call = t.mock.method(globalThis,'fetch',async (_input:RequestInfo|URL,_init?:RequestInit)=>mocked);
  mocked = Response.json({web:{results:[{title:'<b>Release note</b>',url:'https://example.org/release',description:'<em>Snippet</em>',page_age:'2026-12-06T00:00:00Z'}]}});
  const input = runSchema.parse({topic:'Release notes',researchMode:'research',search:true,region:'IN',targets:[{platform:'linkedin',format:'post'}]});
  const evidence = await ai.search(ctx(),input,'Technical writing');
  assert.equal(evidence[0].title,'Release note');
  const search = new URL(String(call.mock.calls[0].arguments[0]));
  assert.equal(search.searchParams.get('country'),'IN');
  assert.equal(call.mock.calls[0].arguments[1]?.method,undefined);
  const bytes = await sharp({create:{width:8,height:8,channels:3,background:'red'}}).png().toBuffer();
  mocked = Response.json({data:[{b64_json:bytes.toString('base64')}]});
  assert.deepEqual((await ai.image(ctx(),'An abstract paper shape','2:3')).bytes,bytes);
  assert.equal(JSON.parse(String(call.mock.calls[1].arguments[1]?.body)).size,'1024x1536');
  mocked = Response.json({error:'upstream error'},{status:502});
  await assert.rejects(ai.image(ctx(),'An abstract paper shape','1:1'),{code:'image_uncertain',retryable:false});
});
