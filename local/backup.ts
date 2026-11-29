import packageInfo from '../package.json';
const { version } = packageInfo;
import {mkdirSync,copyFileSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Store} from './store';
export function backupTo(store:Store,files:string,destination:string){
 mkdirSync(destination,{recursive:false});mkdirSync(join(destination,'receipts'));
 store.db.prepare('VACUUM INTO ?').run(join(destination,'fuel.sqlite'));
 const snapshot=new Store(join(destination,'fuel.sqlite'));
 const manifest:Array<{id:string;sha256:string}>=[];
 try {for(const receipt of snapshot.all('receipts')){
  copyFileSync(join(files,receipt.$id),join(destination,'receipts',receipt.$id));
  manifest.push({id:receipt.$id,sha256:createHash('sha256').update(readFileSync(join(destination,'receipts',receipt.$id))).digest('hex')});
 }}finally{snapshot.db.close();}
 writeFileSync(join(destination,'manifest.json'),JSON.stringify({version,revision:process.env.APP_REVISION||'development',createdAt:new Date().toISOString(),files:manifest},null,2),{mode:0o600});
 return {files:manifest.length};
}
