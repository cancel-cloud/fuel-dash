import {backupTo} from '../local/backup';import {getStore,receiptDir} from '../local/store';
console.log(JSON.stringify(backupTo(getStore(),receiptDir(),process.argv[2]||'/backups/'+new Date().toISOString().replace(/[:.]/g,'-'))));
