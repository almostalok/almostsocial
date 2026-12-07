import { readConfig, ready } from './config.js';
import { Db } from './db.js';
import { work } from './jobs.js';
const cfg = readConfig();
const db = new Db(cfg);
const controller = new AbortController();
process.once('SIGTERM',() => controller.abort());
process.once('SIGINT',() => controller.abort());
console.log(cfg.APP_NAME + ' worker ready' + (ready(cfg).demo ? ' (demo fixtures)' : ''));
if (process.connected) {
  process.on('message', message => { if (message === 'shutdown') controller.abort(); });
  process.once('disconnect',() => controller.abort());
  process.send?.('ready');
}
await work(db,cfg,controller.signal);
db.close();
if (process.connected) process.disconnect?.();
