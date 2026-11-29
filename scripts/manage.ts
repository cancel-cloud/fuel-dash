import { getStore, receiptDir } from '../local/store';
import { hashPassword } from '../local/auth';
import { importExport } from '../local/import';
import { randomUUID } from 'node:crypto';
async function main() {
const [command,arg] = process.argv.slice(2);
const store = getStore();
if (command === 'import') console.log(JSON.stringify(importExport(store,arg,receiptDir())));
else if (command === 'password' || command === 'create-user') {
  const password = await new Promise<string>((resolve,reject)=>{
    let data=''; process.stdin.setEncoding('utf8');process.stdin.on('data',d=>data+=d);process.stdin.on('end',()=>resolve(data.trimEnd()));process.stdin.on('error',reject);
  });
  const existing = store.findUser(arg);
  if (!existing && command === 'password') throw Error('User not found');
  store.user({$id:existing?.$id || randomUUID(),email:arg,name:existing?.name || arg.split('@')[0],password:await hashPassword(password)});
  if (existing) store.db.prepare('DELETE FROM sessions WHERE user_id=?').run(existing.$id);
  console.log('Password set; existing sessions revoked.');
} else if (command === 'users') console.log(JSON.stringify(store.db.prepare('SELECT id,email,name FROM users').all()));
else throw Error('Usage: manage.ts import DIRECTORY | password EMAIL | create-user EMAIL | users. Password is read from stdin.');
store.db.close();

}
main().catch(e=>{console.error(e.message);process.exit(1);});
