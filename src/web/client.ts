import { useEffect, useState } from 'react';
import type { Profile } from '../shared/contracts.js';
import type { ready } from '../server/config.js';
import type { PublicJob } from '../server/store.js';
import { terminalJobs } from '../shared/contracts.js';

export type Bootstrap = {csrf:string;config:ReturnType<typeof ready>;profile:Profile};
export type Collection<T> = {items:T[];hasMore?:boolean};
let token = '';
let pendingBootstrap:Promise<Bootstrap>|undefined;
export function bootstrap():Promise<Bootstrap> {
  pendingBootstrap ??= fetch('/api/bootstrap',{credentials:'same-origin'}).then(async response => {
    if (!response.ok) throw new Error('Could not connect to the workspace.');
    const data = await response.json() as Bootstrap;
    token = data.csrf;
    return data;
  }).finally(() => { pendingBootstrap = undefined; });
  return pendingBootstrap;
}
export async function api<T>(path:string,method='GET',body?:unknown,headers:Record<string,string>={},signal?:AbortSignal):Promise<T> {
  if (method !== 'GET' && !token) await bootstrap();
  const binary = body instanceof Blob;
  const response = await fetch('/api' + path,{method,credentials:'same-origin',signal,headers:{
    ...(method === 'GET' ? {} : {'X-CSRF-Token':token,'Idempotency-Key':crypto.randomUUID()}),
    ...(body === undefined ? {} : {'Content-Type':binary ? 'application/octet-stream' : 'application/json'}),...headers,
  },body:body === undefined ? undefined : binary ? body : JSON.stringify(body)});
  if (!response.ok) {
    const error = await response.json().catch(() => null) as {error?:{message?:string}}|null;
    throw new Error(error?.error?.message ?? 'Request failed (' + response.status + ').');
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}
export function useResource<T>(path:string|null, interval?: (data:T)=>boolean) {
  const [value,setValue] = useState<T>();
  const [error,setError] = useState('');
  const [version,setVersion] = useState(0);
  const [loaded,setLoaded] = useState('');
  const [cycle,setCycle] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer:ReturnType<typeof setTimeout>|undefined;
    async function read() {
      if (!path) return;
      try {
        const response = await api<T>(path,'GET',undefined,{},controller.signal);
        if (controller.signal.aborted) return;
        setValue(response); setError(''); setLoaded(path); setCycle(version);
        if (interval?.(response)) timer = setTimeout(() => { void read(); },1250);
      } catch (failure) {
        if (controller.signal.aborted) return;
        setError(message(failure)); setLoaded(path); setCycle(version);
        if (interval) timer = setTimeout(() => { void read(); },2500);
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  // Callers supply the same polling rule for the life of a path.
  },[path,version]);
  return {data:loaded === path ? value : undefined,error:loaded === path ? error : '',
    loading:Boolean(path && (loaded !== path || cycle !== version)),refresh:()=>setVersion(value => value + 1),replace:(data:T)=>{setValue(data);setLoaded(path ?? '');setError('');}};
}
export function useAction() {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function run(work:()=>Promise<void>) {
    setBusy(true); setError('');
    try { await work(); } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  return {busy,error,run};
}
export const message = (error:unknown) => error instanceof Error ? error.message : 'Something went wrong.';
export const dateText = (date:string|null, timezone:string, full=false) => date
  ? new Intl.DateTimeFormat('en',{timeZone:timezone,dateStyle:full ? 'medium' : 'short',...(full ? {timeStyle:'short'} : {})}).format(new Date(date)) : '—';
export function localParts(date:string|null,zone:string) {
  if (!date) return {date:'',time:'09:00'};
  const values = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    .formatToParts(new Date(date));
  const part = (type:string) => values.find(item => item.type === type)?.value;
  return {date:[part('year'),part('month'),part('day')].join('-'),time:[part('hour'),part('minute')].join(':')};
}
export const activeJobs = (jobs:PublicJob[]) => jobs.some(job => !terminalJobs.includes(job.state));
export function downloadText(name:string,text:string) {
  const url = URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  const anchor = Object.assign(document.createElement('a'),{href:url,download:name});
  anchor.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
}
export async function copy(text:string) {
  await navigator.clipboard.writeText(text);
}
