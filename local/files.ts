import {existsSync,readFileSync,writeFileSync,openSync,fsyncSync,closeSync,linkSync,unlinkSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
export function publishBlob(path:string,bytes:Buffer) {
 if(existsSync(path)) {
  if(createHash('sha256').update(readFileSync(path)).digest('hex')!==createHash('sha256').update(bytes).digest('hex')) throw Error('Existing immutable receipt differs');
  return;
 }
 const temp=path+'.'+randomUUID()+'.tmp';writeFileSync(temp,bytes,{mode:0o600,flag:'wx'});
 try {
  const fd=openSync(temp,'r');try{fsyncSync(fd);}finally{closeSync(fd);}
  linkSync(temp,path);
  const dir=openSync(dirname(path),'r');try{fsyncSync(dir);}finally{closeSync(dir);}
 }finally{unlinkSync(temp);}
}
