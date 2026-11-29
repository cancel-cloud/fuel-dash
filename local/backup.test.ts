import {it,expect} from 'vitest';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {Store} from './store';import {backupTo} from './backup';
it('restores a consistent database and receipt snapshot',()=>{
 const dir=mkdtempSync(join(tmpdir(),'fuel-backup-'));const files=join(dir,'files');mkdirSync(files);
 const store=new Store(join(dir,'db'));store.user({$id:'u',email:'u@test.local',name:'U',password:''});
 writeFileSync(join(files,'f'),'receipt');store.put('receipts',{$id:'f',ownerUserId:'u',size:7});
 backupTo(store,files,join(dir,'backup'));
 const restored=new Store(join(dir,'backup/fuel.sqlite'));expect(restored.get('receipts','f','u')?.size).toBe(7);expect(readFileSync(join(dir,'backup/receipts/f'),'utf8')).toBe('receipt');
 restored.db.close();store.db.close();rmSync(dir,{recursive:true});
});
