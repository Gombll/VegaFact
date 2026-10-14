import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
function run(args){return new Promise((resolve,reject)=>{const p=spawn(process.execPath,args,{stdio:'inherit',windowsHide:true});p.on('error',reject);p.on('exit',code=>resolve(code??1));});}
if(await run(['scripts/migrate-postgres.mjs'])!==0)process.exit(1);
console.log('VegaFact usa PostgreSQL. Abre http://127.0.0.1:3000');
process.exitCode=await run(['node_modules/vinext/dist/cli.js','dev','--hostname','127.0.0.1','--port','3000']);
