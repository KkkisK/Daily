/* IndexedDB only: no cloud sync or network calls. */
(function(){
'use strict';
const DB_NAME='slowday-personal-v1', VERSION=6;
const STORES=['transactions','meals','favorites','weights','budgets','settings','recurring','recurringHistory','cards','billChecks','installments','recipes','injections'];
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
// Atomic posting / skipping of one monthly occurrence. The ledger and status update together.
async function settleRecurring(rule,month,transaction=null){
 const db=await open();const key=rule.id+'|'+month;
 return new Promise((resolve,reject)=>{
  const t=db.transaction(['transactions','recurringHistory'],'readwrite');
  const hist=t.objectStore('recurringHistory'),ledger=t.objectStore('transactions');
  let already=false;
  const check=hist.get(key);
  check.onsuccess=()=>{
   if(check.result){already=true;t.abort();return;}
   if(transaction)ledger.put(transaction);
   hist.put({id:key,recurringId:rule.id,month,status:transaction?'posted':'skipped',txId:transaction?.id||null,createdAt:new Date().toISOString()});
  };
  check.onerror=()=>t.abort();
  t.oncomplete=()=>resolve();
  t.onabort=()=>reject(already?new Error('這個月份已經入帳或略過，請重新整理'):t.error||new Error('固定收支儲存失敗'));
  t.onerror=()=>reject(t.error||new Error('固定收支儲存失敗'));
 });
}
async function putMany(entries){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction([...new Set(entries.map(e=>e[0]))],'readwrite');for(const [s,r] of entries)t.objectStore(s).put(r);t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error('整批存檔已取消'));t.onerror=()=>reject(t.error||Error('整批存檔失敗'));});}
async function postInstallment(plan,index,record){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(['transactions','installments'],'readwrite');const ps=t.objectStore('installments'),ts=t.objectStore('transactions');let reason='';const p=ps.get(plan.id);p.onsuccess=()=>{if(!p.result){reason='分期計畫不存在';t.abort();return;}const q=ts.get(record.id);q.onsuccess=()=>{if(q.result){reason='本期已入帳';t.abort();return;}ts.add(record);ps.put({...p.result,posted:[...new Set([...(p.result.posted||[]),index])]});};};t.oncomplete=resolve;t.onabort=()=>reject(Error(reason||t.error?.message||'分期入帳失敗'));t.onerror=()=>reject(t.error||Error('分期入帳失敗'));});}
window.SlowDB={STORES,open,all,put,del,replaceAll,bulkPut,settleRecurring,putMany,postInstallment};
})();
