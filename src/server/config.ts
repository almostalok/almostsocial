import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const {version} = JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')) as {version:string};
const int = (fallback: number, limit: number, min = 1) => z.coerce.number().int().min(min).max(limit).default(fallback);
const endpoint = z.url().refine(value => {
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
}, 'Use an HTTP(S) endpoint without embedded credentials or query parameters');
const origin = endpoint.refine(value => new URL(value).pathname === '/', 'Use an app origin without a path');
const schema = z.object({
  APP_NAME: z.string().min(1).max(60).default('AlmostSocial'),
  APP_URL: origin.optional(),
  BIND_HOST: z.enum(['127.0.0.1','::1','0.0.0.0']).default('127.0.0.1'),
  PORT: int(3000, 65535), DATA_DIR: z.string().min(1).default('./data'),
  TEXT_PROVIDER: z.enum(['openai-compatible','demo']).optional(),
  TEXT_BASE_URL: endpoint.default('https://api.openai.com/v1'),
  TEXT_API_KEY: z.string().default(''), TEXT_MODEL: z.string().default(''),
  TEXT_JSON_MODE: z.enum(['json_object','json_schema']).default('json_object'), TEXT_TIMEOUT_MS: int(65_000,600_000,1_000),
  SEARCH_PROVIDER: z.enum(['none','brave']).default('none'), SEARCH_API_KEY: z.string().default(''),
  RSS_PROXY_URL: origin.optional(),
  IMAGE_PROVIDER: z.enum(['none','openai']).default('none'), IMAGE_API_KEY: z.string().default(''),
  IMAGE_MODEL: z.enum(['gpt-image-1','gpt-image-1-mini','gpt-image-1.5']).default('gpt-image-1'),
  MAX_RUN_CALLS: int(24, 80), MAX_STEP_RETRIES: int(2, 4, 0), MAX_SOURCE_ITEMS: int(40, 80),
});
export function readConfig(env: Readonly<Record<string,string|undefined>> = process.env) {
  const filtered = Object.fromEntries(Object.entries(env).filter(([,value]) => value !== ''));
  const result = schema.safeParse(filtered);
  if (!result.success) throw new Error('Invalid environment configuration for ' + result.error.issues.map(issue => issue.path.join('.')).join(', '));
  const cfg = result.data;
  const APP_URL = cfg.APP_URL ?? `http://localhost:${cfg.PORT}`;
  const TEXT_PROVIDER = cfg.TEXT_PROVIDER ?? (cfg.TEXT_MODEL ? 'openai-compatible' : 'demo');
  const app = new URL(APP_URL);
  if (app.protocol === 'http:' && !['localhost','127.0.0.1','[::1]'].includes(app.hostname))
    throw new Error('APP_URL requires HTTPS outside loopback');
  let host = new URL(cfg.TEXT_BASE_URL).hostname;
  host = host.replace(/^\[|\]$/g, '');
  const localText = ['localhost','127.0.0.1','::1','host.docker.internal','ollama'].includes(host);
  if (TEXT_PROVIDER !== 'demo' && !localText && new URL(cfg.TEXT_BASE_URL).protocol !== 'https:')
    throw new Error('TEXT_BASE_URL requires HTTPS outside the documented local model hosts');
  return { ...cfg, APP_URL, TEXT_PROVIDER, DATA_DIR: resolve(cfg.DATA_DIR), TEXT_BASE_URL: cfg.TEXT_BASE_URL.replace(/\/+$/, ''), localText };
}
export type Config = ReturnType<typeof readConfig>;
export const ready = (cfg: Config) => ({
  appName: cfg.APP_NAME, version, demo: cfg.TEXT_PROVIDER === 'demo',
  text: { provider: cfg.TEXT_PROVIDER, ready: cfg.TEXT_PROVIDER === 'demo' || Boolean(cfg.TEXT_MODEL && (cfg.localText || cfg.TEXT_API_KEY)), model: cfg.TEXT_MODEL || undefined, local: cfg.localText },
  search: { provider: cfg.SEARCH_PROVIDER, ready: cfg.SEARCH_PROVIDER === 'brave' && Boolean(cfg.SEARCH_API_KEY) },
  image: { provider: cfg.IMAGE_PROVIDER, ready: cfg.IMAGE_PROVIDER === 'openai' && Boolean(cfg.IMAGE_API_KEY), model: cfg.IMAGE_PROVIDER === 'openai' ? cfg.IMAGE_MODEL : undefined },
  budgets: { calls: cfg.MAX_RUN_CALLS, retries: cfg.MAX_STEP_RETRIES, sources: cfg.MAX_SOURCE_ITEMS },
});
export class PublicError extends Error {
  constructor(public code: string, message: string, public status = 400, public retryable = false, public retryAfterMs?: number) {
    super(message);
  }
}
export const missing = (item: string) => new PublicError('not_found', item + ' was not found.',404);
export const conflict = (message: string) => new PublicError('conflict',message,409);
