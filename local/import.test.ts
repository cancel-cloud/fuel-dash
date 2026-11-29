import { it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Store } from './store';
import { importExport } from './import';
it('imports once, verifies files first, and preserves ownership', () => {
 const dir = mkdtempSync(join(tmpdir(), 'fuel-import-'));
 const root = join(dir, 'export'); mkdirSync(join(root, 'data/storage/b/files'), {recursive:true});
 writeFileSync(join(root, 'data/users.json'), JSON.stringify({ users:[{ $id:'u',email:'u@test.local',name:'U' }] }));
 writeFileSync(join(root, 'data/storage/b/files.json'), JSON.stringify({files:[{$id:'f',name:'receipt.png',mimeType:'image/png',sizeOriginal:3,$permissions:['read("user:u")']}]}));
 for (const table of ['cars','fuellogs','ocr_jobs']) {mkdirSync(join(root,'data/databases/db',table),{recursive:true});writeFileSync(join(root,'data/databases/db',table,'rows.json'),JSON.stringify({rows:[],total:0}));}
 const store = new Store(':memory:');
 expect(() => importExport(store,root,join(dir,'receipts'))).toThrow();
 expect(store.db.prepare('SELECT COUNT(*) as n FROM users').get()?.n).toBe(0);
 writeFileSync(join(root,'data/storage/b/files/f'),'abc');
 mkdirSync(join(dir,'receipts'));writeFileSync(join(dir,'receipts/f'),'abc');utimesSync(join(dir,'receipts/f'),1,1);const modified=statSync(join(dir,'receipts/f')).mtimeMs;
 const first = importExport(store,root,join(dir,'receipts'));
 expect(statSync(join(dir,'receipts/f')).mtimeMs).toBe(modified);expect(first.files).toBe(1); expect(store.get('receipts','f','u')).not.toBeNull();
 expect(importExport(store,root,join(dir,'receipts')).alreadyImported).toBe(true);
 store.db.close();rmSync(dir,{recursive:true});
});

it('rejects an incomplete database export instead of reporting success',()=>{
 const dir=mkdtempSync(join(tmpdir(),'fuel-incomplete-'));mkdirSync(join(dir,'data/storage'),{recursive:true});writeFileSync(join(dir,'data/users.json'),JSON.stringify({users:[{$id:'u',email:'u@test.local'}]}));
 expect(()=>importExport(new Store(':memory:'),dir,join(dir,'files'))).toThrow(/table|database/i);rmSync(dir,{recursive:true});
});
