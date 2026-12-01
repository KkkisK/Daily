/* IndexedDB only: no cloud sync or network calls. */
(function(){
'use strict';
const DB_NAME='slowday-personal-v1', VERSION=1;
const STORES=['transactions','meals','favorites','weights','budgets','settings'];
let connection;
function open(){
 if(connection)return Promise.resolve(connection);
 return new Promise((resolve,reject)=>{
  if(!('indexedDB' in window)){reject(new Error('瀏覽器不支援 IndexedDB'));return;}
  const req=indexedDB.open(DB_NAME,VERSION);
  req.onupgradeneeded=()=>{for(const s of STORES)if(!req.result.objectStoreNames.contains(s))req.result.createObjectStore(s,{keyPath:'id'});};
  req.onsuccess=()=>{connection=req.result;connection.onversionchange=()=>{connection.close();connection=null;};resolve(connection);};
  req.onerror=()=>reject(req.error||new Error('資料庫開啟失敗'));
  req.onblocked=()=>reject(new Error('資料庫被其他頁面鎖定'));
 });
}
async function all(name){const db=await open();return new Promise((resolve,reject)=>{const q=db.transaction(name,'readonly').objectStore(name).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function put(name,record){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(name,'readwrite');t.objectStore(name).put(record);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||new Error('存檔中止'));});}
async function del(name,id){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(name,'readwrite');t.objectStore(name).delete(id);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);});}
async function replaceAll(data){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(STORES,'readwrite');for(const s of STORES){const store=t.objectStore(s);store.clear();for(const item of(data[s]||[]))store.put(item);}t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error||new Error('還原失敗'));t.onabort=()=>reject(t.error||new Error('還原中止'));});}
async function bulkPut(name,items){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(name,'readwrite');for(const item of items)t.objectStore(name).put(item);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error||new Error('匯入失敗'));t.onabort=()=>reject(t.error||new Error('匯入中止'));});}
window.SlowDB={STORES,open,all,put,del,replaceAll,bulkPut};
})();
