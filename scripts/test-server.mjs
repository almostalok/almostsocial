import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const data = mkdtempSync(join(tmpdir(),'almostsocial-browser-'));
const env = {
  ...process.env,BIND_HOST:'127.0.0.1',PORT:'3410',APP_URL:'http://127.0.0.1:3410',DATA_DIR:data,
  TEXT_PROVIDER:'demo',SEARCH_PROVIDER:'none',IMAGE_PROVIDER:'none',
};
const processes = ['web','worker'].map(processName => spawn(process.execPath,['dist-server/server/' + processName + '.js'],{env,stdio:'inherit'}));
let closing = false;
async function stop(code) {
  if (closing) return;
  closing = true;
  await Promise.all(processes.map(child => new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; }
    child.once('exit',resolve);
    child.kill('SIGTERM');
  })));
  rmSync(data,{recursive:true,force:true});
  process.exit(code);
}
for (const child of processes) child.once('exit',code=>{void stop(code ?? 1);});
process.on('SIGINT',()=>{void stop(0);});
process.on('SIGTERM',()=>{void stop(0);});
