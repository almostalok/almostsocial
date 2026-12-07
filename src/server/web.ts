import express from 'express';
import { resolve } from 'node:path';
import { readConfig } from './config.js';
import { Db } from './db.js';
import { apiError, hostGuard, makeApi } from './api.js';

const cfg = readConfig();
const db = new Db(cfg);
const app = express();
app.disable('x-powered-by');
app.use(hostGuard(cfg));
app.use((_req,res,next) => {
  res.set('X-Content-Type-Options','nosniff');
  res.set('Referrer-Policy','no-referrer');
  res.set('X-Frame-Options','DENY');
  next();
});
app.use('/api',makeApi(cfg,db));
app.use('/api',apiError);
const dev = process.argv.includes('--dev');
let closeDev: (()=>Promise<void>)|undefined;
if (dev) {
  const {createServer} = await import('vite');
  const vite = await createServer({server:{middlewareMode:true,allowedHosts:[new URL(cfg.APP_URL).hostname]},appType:'spa'});
  app.use(vite.middlewares);
  closeDev = () => vite.close();
} else {
  app.use((_req,res,next) => {
    res.set('Content-Security-Policy',"default-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    next();
  });
  // Vite-generated assets use content hashes. HTML still revalidates after upgrades.
  app.use('/assets',express.static(resolve('dist/assets'),{index:false,maxAge:'1y',immutable:true,fallthrough:false}));
  app.use(express.static(resolve('dist'),{index:false}));
  app.get('/{*page}',(_req,res) => res.sendFile(resolve('dist/index.html'),{headers:{'Cache-Control':'no-cache'}}));
}
const server = app.listen(cfg.PORT,cfg.BIND_HOST,(error?: Error) => {
  if (error) throw error;
  console.log(cfg.APP_NAME + ' web listening on ' + cfg.BIND_HOST + ':' + cfg.PORT);
  if (process.connected) process.send?.('ready');
});
server.requestTimeout = 30_000;
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  void closeDev?.();
  server.close(() => {
    db.close();
    if (process.connected) process.disconnect?.();
  });
};
process.once('SIGTERM',stop);
process.once('SIGINT',stop);
if (process.connected) {
  process.on('message', message => { if (message === 'shutdown') stop(); });
  process.once('disconnect',stop);
}
