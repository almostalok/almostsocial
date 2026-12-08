import express from 'express';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readConfig } from './config.js';
import { Db } from './db.js';
import { apiError, hostGuard, makeApi } from './api.js';
import { work } from './jobs.js';

const dev = process.argv.includes('--dev');
Object.assign(process.env, { NODE_ENV: dev ? 'development' : 'production', NEXT_TELEMETRY_DISABLED: '1' });
const next = createRequire(import.meta.url)('next') as typeof import('next/dist/server/next.js').default;
const cfg = readConfig();
const app = express();
const server = createServer(app);
server.requestTimeout = 30_000;
const frontend = next({ dev, webpack: true, hostname: cfg.BIND_HOST, port: cfg.PORT, httpServer: server });
const servePage = frontend.getRequestHandler();

const shutdown = new AbortController();
const stop = () => shutdown.abort();
const stopped = once(shutdown.signal, 'abort');
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
if (process.connected) {
  process.on('message', message => { if (message === 'shutdown') stop(); });
  process.once('disconnect', stop);
}

app.disable('x-powered-by');
app.use(hostGuard(cfg));
app.use((_req,res,next) => {
  res.set('X-Content-Type-Options','nosniff');
  res.set('Referrer-Policy','no-referrer');
  res.set('X-Frame-Options','DENY');
  next();
});
let db: Db | undefined;
let queue: Promise<void> | undefined;
try {
  await frontend.prepare();
  if (!shutdown.signal.aborted) {
    db = new Db(cfg);
    app.use('/api',makeApi(cfg,db));
    app.use('/api',apiError);
    app.use((req,res) => {
      const nonce = randomBytes(18).toString('base64');
      const policy = [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}'${dev ? " 'unsafe-eval'" : ''}`,
        dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
        "img-src 'self' blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
      ].join('; ');
      // Next reads the request policy when generating its inline scripts.
      req.headers['content-security-policy'] = policy;
      res.set('Content-Security-Policy', policy);
      return servePage(req,res);
    });
    server.listen(cfg.PORT,cfg.BIND_HOST);
    await once(server,'listening');
    queue = work(db,cfg,shutdown.signal);
    console.log(`${cfg.APP_NAME} is ready at ${cfg.APP_URL}`);
    if (process.connected) process.send?.('ready');
    await stopped;
  }
} catch (error) {
  process.exitCode = 1;
  throw error;
} finally {
  stop();
  const deadline = setTimeout(() => {
    console.error('AlmostSocial timed out during shutdown.');
    process.exit(1);
  }, 5000).unref();
  const closed = new Promise<void>(resolve => server.close(() => resolve()));
  await Promise.all([frontend.close(), closed, queue]);
  clearTimeout(deadline);
  db?.close();
  if (process.connected) process.disconnect?.();
  // The Next development compiler can retain watchers after closing.
  if (dev) process.exit(process.exitCode ?? 0);
}
