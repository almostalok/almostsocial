import { fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const data = mkdtempSync(join(tmpdir(),'almostsocial-browser-'));
const env = {
  ...process.env,BIND_HOST:'127.0.0.1',PORT:'3410',APP_URL:'http://127.0.0.1:3410',DATA_DIR:data,
  TEXT_PROVIDER:'demo',SEARCH_PROVIDER:'none',IMAGE_PROVIDER:'none',
};
const child = fork('dist-server/server/web.js', { env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
child.once('exit', (code, signal) => {
  rmSync(data,{recursive:true,force:true});
  process.exitCode = code ?? (signal === 'SIGTERM' ? 0 : 1);
});
const stop = () => { if (child.connected) child.send('shutdown'); };
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
