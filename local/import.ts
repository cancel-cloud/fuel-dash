import { publishBlob } from './files';
import { readdirSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, basename, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { Store, type Doc, type Kind } from './store';
export const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
export function importExport(store: Store, root: string, receipts: string) {
  const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const users = read(join(root, 'data/users.json')).users as Array<{ $id: string; email: string; name?: string }>;
  const rows: Array<{kind:Kind; doc:Doc}> = [];
  let tableCount = 0;
  const walk = (p: string) => {
    if (!existsSync(p)) return;
    for (const e of readdirSync(p, {withFileTypes:true})) {
      const file = join(p,e.name);
      if (e.isDirectory()) walk(file);
      else if (e.name === 'rows.json' || e.name === 'documents.json') {
        tableCount++;
        const data = read(file); const docs = Array.isArray(data) ? data : data.rows || data.documents || [];
        if (typeof data.total === 'number' && data.total !== docs.length) throw Error('Incomplete table export');
        for (const doc of docs) {
          const kind: Kind = 'brand' in doc ? 'cars' : 'status' in doc ? 'jobs' : 'logs';
          const clean = Object.fromEntries(Object.entries(doc).filter(([k]) => !k.startsWith('$') || ['$id','$createdAt','$updatedAt'].includes(k))) as Doc;
          if (!users.some(u => u.$id === clean.ownerUserId)) throw Error('Unknown row owner');
          rows.push({kind,doc:clean});
        }
      }
    }
  };
  walk(join(root,'data/databases'));
  if (tableCount !== 3) throw Error('Expected all three CarFuelTracker database tables');
  if (!users.length) throw Error('Export has no users');
  const manifest = join(root, '..', 'SHA256SUMS');
  const expected = new Map<string,string>();
  if (existsSync(manifest)) for (const line of readFileSync(manifest,'utf8').split('\n')) {
    const match = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/); if (match) expected.set(match[2].replace(/^\.\//,''),match[1]);
  }
  let staleFilePermissions = 0;
  const files: Array<{doc:Doc; bytes:Buffer}> = [];
  const storage = join(root,'data/storage');
  if (existsSync(storage)) for (const bucket of readdirSync(storage)) {
    const data = read(join(storage,bucket,'files.json'));
    for (const file of Array.isArray(data) ? data : data.files) {
      if (!/^[\w.-]+$/.test(file.$id) || basename(file.$id) !== file.$id) throw Error('Invalid file id');
      const path = join(storage,bucket,'files',file.$id);
      const bytes = readFileSync(path);
      if (bytes.length !== file.sizeOriginal) throw Error('File size mismatch');
      const hash = sha256(bytes);
      const expectedHash = expected.get(relative(join(root,'..'),path));
      if (expected.size && !expectedHash) throw Error('File absent from checksum manifest');
      if (expectedHash && expectedHash !== hash) throw Error('File checksum mismatch');
      const owners = [...new Set(rows.filter(r => r.doc.receiptFileId === file.$id || r.doc.photoFileId === file.$id || (Array.isArray(r.doc.receiptFileIds) && r.doc.receiptFileIds.includes(file.$id))).map(r => r.doc.ownerUserId))];
      const permissionOwners = [...new Set([...String((file.$permissions || []).join(' ')).matchAll(/user:([^"\)]+)/g)].map(m=>m[1]))];
      const knownPermissionOwners = permissionOwners.filter(id=>users.some(u=>u.$id===id));
      const permissionOwner = knownPermissionOwners[0];
      if (permissionOwners.some(id=>!users.some(u=>u.$id===id))) staleFilePermissions++;
      if (knownPermissionOwners.length > 1 || owners.length && permissionOwner && owners[0] !== permissionOwner) throw Error('Conflicting file ownership');
      const owner = owners[0] || permissionOwner || (users.length === 1 ? users[0].$id : null);
      if (!owner || owners.length > 1 || !users.some(u => u.$id === owner)) throw Error('Ambiguous file owner');
      files.push({bytes,doc:{$id:file.$id,ownerUserId:owner,name:file.name,mimeType:file.mimeType,size:bytes.length,sha256:hash,$createdAt:file.$createdAt}});
    }
  }
  const ids = new Set(files.map(f=>f.doc.$id)); const cars = new Map(rows.filter(r=>r.kind==='cars').map(r=>[r.doc.$id,r.doc.ownerUserId]));
  for (const {kind,doc} of rows) {
    if (kind !== 'cars' && cars.get(String(doc.carId)) !== doc.ownerUserId) throw Error('Missing or mismatched car');
    for (const id of new Set([doc.receiptFileId,doc.photoFileId,...(Array.isArray(doc.receiptFileIds)?doc.receiptFileIds:[])].filter(Boolean))) if (!ids.has(String(id))) throw Error('Missing referenced receipt');
  }
  const fingerprint = sha256(JSON.stringify({users,rows,files:files.map(f=>f.doc)}));
  const existing = store.db.prepare('SELECT value FROM metadata WHERE key=?').get('import');
  if (existing) {
    if (existing.value !== fingerprint) throw Error('Different export already imported');
    return {alreadyImported:true,users:users.length,rows:rows.length,files:files.length,staleFilePermissions};
  }
  if (Number(store.db.prepare('SELECT COUNT(*) as n FROM records').get()?.n) || Number(store.db.prepare('SELECT COUNT(*) as n FROM users').get()?.n)) throw Error('Import requires an empty database');
  mkdirSync(receipts,{recursive:true});
  // Validate everything before publishing records; immutable blobs are safe to resume.
  for (const file of files) {
    const dest = join(receipts,file.doc.$id);
    if (existsSync(dest) && sha256(readFileSync(dest)) !== file.doc.sha256) throw Error('Existing receipt differs');
    publishBlob(dest,file.bytes);
  }
  store.transaction(()=>{
    for (const user of users) store.user({...user,name:user.name || '',password:''});
    for (const {kind,doc} of rows) store.put(kind,doc,true);
    for (const file of files) store.put('receipts',file.doc);
    store.db.prepare('INSERT INTO metadata VALUES(?,?)').run('import',fingerprint);
  });
  return {alreadyImported:false,users:users.length,rows:rows.length,files:files.length,staleFilePermissions};
}
