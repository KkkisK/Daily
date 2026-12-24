/* KIROKU — offline-first personal PWA. No analytics, network API or external libraries. */
(function(){
'use strict';
const $=(id)=>document.getElementById(id);
const CATEGORIES={expense:['餐飲','飲料','購物','服飾配件','美妝保養','醫美','交通','旅行住宿','日常','生活用品','3C家電','娛樂','收藏嗜好','棉花娃支出','運動健身','醫療','寵物','住房','水電瓦斯','通訊網路','訂閱會員','保險','貸款','教育學習','送禮人情','稅金規費','手續費','其他支出'],income:['薪資','獎金','兼職','投資','退款','其他收入']};
const PAYMENT_METHODS=['現金','信用卡','轉帳','其他'];
const SLOTS=['早餐','午餐','晚餐','點心','咖啡／手搖飲','其他'];
const DATASETS={transactions:'記帳',meals:'飲食',weights:'體重',favorites:'常用食物',budgets:'預算',recurring:'固定收支規則',recurringHistory:'固定月份狀態',cards:'信用卡',billChecks:'信用卡帳單核對',installments:'信用卡分期',recipes:'自訂食譜',injections:'猛健樂施打紀錄'};
const CSV_COLS={injections:['id','date','status','doseMg','plannedDate','note','createdAt'],transactions:['id','date','type','category','title','amountTWD','method','note','createdAt','recurringId','recurringMonth','cardId','installmentId','installmentIndex','mealId'],meals:['id','date','slot','name','portion','calories','proteinG','carbG','fatG','sugarG','fiberG','createdAt','linkedTxId'],weights:['id','date','kg','bodyFatPct','bmi','leanBodyMassKg','muscleKg','waterPct','createdAt'],favorites:['id','name','slot','portion','calories','proteinG','carbG','fatG','sugarG','fiberG','createdAt'],budgets:['id','month','category','amountTWD'],recurring:['id','title','type','category','amountTWD','day','startMonth','endMonth','method','note','mode','enabled','createdAt','cardId'],recurringHistory:['id','recurringId','month','status','txId','createdAt'],cards:['id','bank','name','last4','enabled','createdAt','closeDay','dueDay'],billChecks:['id','cardId','month','startDate','endDate','dueDate','actualCents','note','createdAt']};
const STORE_NAMES=window.SlowDB.STORES;
const state={transactions:[],meals:[],weights:[],favorites:[],budgets:[],settings:[],recurring:[],recurringHistory:[],cards:[],billChecks:[],installments:[],recipes:[],injections:[],page:'home',month:'',moneyDay:'',day:'',editor:null};
let activeBodyMetric='weight',activeBodyPeriod=30;
let selectedLedgerDay='',ledgerChartMonth='',searchLimit=30;
let selectedCategory='',categoryMonth='',categoryKind='expense',categoryBusy=false;
let favoriteLimit=12,weightLimit=7,weeklyOffset=0,favoritePinBusy=false;
const esc=(v)=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const pad=(n)=>String(n).padStart(2,'0');
const localDay=(d=new Date())=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const localMonth=()=>localDay().slice(0,7);
const validDate=(s)=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const [y,m,d]=s.split('-').map(Number);const x=new Date(y,m-1,d);return x.getFullYear()===y&&x.getMonth()===m-1&&x.getDate()===d&&y>=1900&&y<=2200;};
const validMonth=(s)=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&+s.slice(0,4)>=1900&&+s.slice(0,4)<=2200;
const asDay=(s)=>new Date(`${s}T12:00:00`);
const addDays=(s,n)=>{const d=asDay(s);d.setDate(d.getDate()+n);return localDay(d);};
const recentTime=()=>new Date().toISOString();
const idNew=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`sd-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const moneyParse=(s,zeroAllowed=false)=>{const t=String(s??'').trim();if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(t))throw Error('金額需為正數，最多兩位小數');const [a,b='']=t.split('.');const cents=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(cents)||(!zeroAllowed&&cents===0))throw Error('請輸入大於 0 的金額');return cents;};
const fmtMoney=(cents)=>moneyPrivate?'NT$ •••':`NT$ ${(Math.round(cents)/100).toLocaleString('zh-TW',{minimumFractionDigits:cents%100?2:0,maximumFractionDigits:2})}`;
const asNum=(v,min=0,max=999999)=>{if(v===''||v===null||v===undefined||!Number.isFinite(Number(v)))throw Error('請輸入有效數字');const n=Number(v);if(n<min||n>max)throw Error(`數值須介於 ${min} 到 ${max} 之間`);return Math.round(n*100)/100;};
const truncate=(s,max=300)=>String(s??'').trim().slice(0,max);
const dd=(s)=>validDate(s)?`${Number(s.slice(5,7))}/${Number(s.slice(8,10))}`:'—';
const empty=(msg='還沒有紀錄，按右上方「＋」新增第一筆吧。')=>`<div class="empty"><span class="flower">✿</span>${esc(msg)}</div>`;
const tag=(txt)=>`<span>${esc(txt)}</span>`;
let toastTimer;
function toast(s){const el=$('toast');el.textContent=s;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3000);}
function optionList(items,selected){return items.map(s=>`<option value="${esc(s)}" ${s===selected?'selected':''}>${esc(s)}</option>`).join('');}
function field(label,name,type,value='',extra='',full=false){return `<div class="field ${full?'full':''}"><label for="f-${name}">${esc(label)}</label><input id="f-${name}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" ${extra}></div>`;}
function selectField(label,name,items,value,full=false){return `<div class="field ${full?'full':''}"><label for="f-${name}">${esc(label)}</label><select name="${esc(name)}" id="f-${name}">${optionList(items,value)}</select></div>`;}
function noteField(label,name,value){return `<div class="field full"><label for="f-${name}">${esc(label)}</label><textarea id="f-${name}" name="${name}" maxlength="300">${esc(value)}</textarea></div>`;}
function byDateDesc(a,b){return b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||'');}
async function refresh(){for(const s of STORE_NAMES)state[s]=await SlowDB.all(s);await reconcileNoSpend();renderAll();if(pendingReturn&&!$('editor').open)applyEditorReturn();}
function currentSettings(){return state.settings.find(x=>x.id==='main')||{id:'main',targetKg:null,lastBackupAt:null,backupReminderDays:7,backupSnoozedUntil:null,lastBackupSummary:null};}
async function saveSettings(patch){await SlowDB.put('settings',{...currentSettings(),...patch,id:'main'});await refresh();}
// Explicit no-transaction dates are independent of ledger records.
function cleanNoSpendDates(raw){if(raw==null)return [];if(!Array.isArray(raw)||raw.length>50000||raw.some(d=>!validDate(d)))throw Error('無收支日期格式錯誤');return [...new Set(raw)].sort();}
function noSpendDates(){return cleanNoSpendDates(currentSettings().noSpendDates);}
function effectiveNoSpend(raw,tx,today=localDay()){const occupied=new Set(tx.map(t=>t.date));return cleanNoSpendDates(raw).filter(d=>d<=today&&!occupied.has(d));}
async function reconcileNoSpend(){const settings=currentSettings(),old=noSpendDates(),next=effectiveNoSpend(old,state.transactions);if(old.length===next.length)return;const updated={...settings,noSpendDates:next};await SlowDB.put('settings',updated);state.settings=state.settings.map(x=>x.id==='main'?updated:x);}
let noSpendBusy=false;
async function toggleNoSpend(date){if(noSpendBusy||!validDate(date)||date>localDay()||state.transactions.some(t=>t.date===date))return;noSpendBusy=true;try{const dates=new Set(noSpendDates());if(dates.has(date))dates.delete(date);else dates.add(date);await saveSettings({noSpendDates:[...dates].sort()});toast(dates.has(date)?'已確認本日無收支':'已撤銷無收支確認');}catch(e){toast('無法儲存確認：'+e.message);}finally{noSpendBusy=false;}}
// Category preferences live in the existing settings store and are included in full JSON backups.
function validCategoryName(v){return typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=40&&v!=='全部'&&!/[\x00-\x1f\x7f]/.test(v);}
function cleanCategoryPrefs(raw){const out={};for(const kind of ['expense','income']){const src=raw?.[kind];out[kind]={};for(const k of ['custom','pinned','hidden'])out[kind][k]=Array.isArray(src?.[k])?[...new Set(src[k].filter(validCategoryName))].slice(0,500):[];}return out;}
function categoryPrefs(){return cleanCategoryPrefs(currentSettings().categoryPrefs);}
function allCategories(kind,prefs=categoryPrefs()){
 if(!['expense','income'].includes(kind))return [];
 const historical=[...state.transactions,...state.recurring].filter(r=>r.type===kind).map(r=>r.category);
 if(kind==='expense')historical.push(...state.budgets.map(r=>r.category));
 return [...new Set([...CATEGORIES[kind],...prefs[kind].custom,...historical.filter(validCategoryName)])];
}
function categoryOptions(kind,selected='',prefs=categoryPrefs()){
 const all=allCategories(kind,prefs),p=prefs[kind],visible=all.filter(x=>!p.hidden.includes(x));
 const usage=recentUsage(state.transactions.filter(r=>r.type===kind),r=>r.category);
 const ordered=[...p.pinned.filter(x=>visible.includes(x)),...visible.filter(x=>!p.pinned.includes(x)).sort((a,b)=>compareUsage(usage,a,b))];
 if(!ordered.length&&all.length)ordered.push(all[0]);
 if(validCategoryName(selected)&&!ordered.includes(selected)&&all.includes(selected))ordered.push(selected);
 return ordered;
}
function categorySums(tx){const totals=new Map();for(const r of tx)if(r.type==='expense')totals.set(r.category,(totals.get(r.category)||0)+r.amountCents);return [...totals].map(([category,total])=>({category,total})).filter(x=>x.total>0).sort((a,b)=>b.total-a.total);}
function renderCategoryManager(){
 const prefs=categoryPrefs(),p=prefs[categoryKind],all=allCategories(categoryKind,prefs);
 const ordered=[...p.pinned.filter(x=>all.includes(x)&&!p.hidden.includes(x)),...all.filter(x=>!p.pinned.includes(x)||p.hidden.includes(x))];
 $('categoryKind').value=categoryKind;
 $('categoryManageList').innerHTML=ordered.map(name=>{const hidden=p.hidden.includes(name),pinned=p.pinned.includes(name)&&!hidden;return `<div class="cat-manage-row"><div class="cat-manage-label"><strong>${esc(name)}</strong>${hidden?'<span>已隱藏</span>':pinned?'<span>常用</span>':''}</div><button type="button" class="cat-action ${pinned?'is-pinned':''}" data-cat-op="pin" data-cat-name="${esc(name)}" aria-pressed="${pinned}" ${hidden?'disabled':''}>${pinned?'★ 取消':'☆ 常用'}</button><button type="button" class="cat-action" data-cat-op="hide" data-cat-name="${esc(name)}">${hidden?'顯示':'隱藏'}</button></div>`;}).join('');
}
async function changeCategory(op,name){
 if(categoryBusy)return;categoryBusy=true;
 try{const kind=categoryKind,prefs=categoryPrefs(),p=prefs[kind],all=allCategories(kind,prefs);name=String(name??'').trim();
 if(op==='add'){if(!validCategoryName(name))throw Error('請輸入 1～40 字的分類名稱，不可使用「全部」');if(all.includes(name))throw Error('已有同名分類，請直接使用或恢復顯示');if(p.custom.length>=500)throw Error('自訂分類已達上限');p.custom.push(name);}
 else if(!all.includes(name))throw Error('找不到分類');
 else if(op==='pin'){if(p.hidden.includes(name))throw Error('請先恢復顯示');p.pinned=p.pinned.includes(name)?p.pinned.filter(x=>x!==name):[...p.pinned,name];}
 else if(op==='hide'){if(p.hidden.includes(name))p.hidden=p.hidden.filter(x=>x!==name);else{if(all.filter(x=>!p.hidden.includes(x)).length<=1)throw Error('至少保留一個可用分類');p.hidden.push(name);p.pinned=p.pinned.filter(x=>x!==name);}}
 else return;
 await saveSettings({categoryPrefs:prefs});if(op==='add')$('newCategory').value='';$('categoryManageStatus').textContent='已更新分類設定';toast('已更新分類設定 ✓');
 }catch(err){$('categoryManageStatus').textContent=err.message;toast(err.message);}finally{categoryBusy=false;}
}
function renderCategoryBreakdown(tx){
 if(categoryMonth!==state.month){selectedCategory='';categoryMonth=state.month;}
 const expense=sumCents(tx.filter(t=>t.type==='expense')),sums=categorySums(tx);
 if(!sums.some(x=>x.category===selectedCategory))selectedCategory='';
 $('categoryArea').innerHTML=sums.length?sums.map(x=>`<button type="button" class="category-row category-click ${x.category===selectedCategory?'selected':''}" data-category-detail="${esc(x.category)}" aria-expanded="${x.category===selectedCategory}"><span class="category-name">${esc(x.category)}</span><span class="category-meter"><span style="width:${Math.round(100*x.total/expense)}%"></span></span><span class="category-amount">${fmtMoney(x.total)}</span><span aria-hidden="true" class="cat-chevron">${x.category===selectedCategory?'⌃':'›'}</span></button>`).join(''):empty('本月還沒有支出，可以從第一筆開始。');
 const detail=$('categoryDetail');detail.hidden=!selectedCategory;
 if(!selectedCategory){detail.innerHTML='';return;}
 const rows=tx.filter(t=>t.type==='expense'&&t.category===selectedCategory).sort(byDateDesc);
 detail.innerHTML=`<div class="row-split cat-detail-head"><strong>${esc(selectedCategory)} · ${esc(state.month)}</strong><button type="button" class="text-button" data-close-category>收合 ×</button></div><p class="hint">${rows.length} 筆 · ${fmtMoney(sumCents(rows))}</p>${rows.map(r=>itemHTML(r,'tx')).join('')}`;
}
function sumCents(records){return records.reduce((n,r)=>n+r.amountCents,0);}
function monthsTx(month){return state.transactions.filter(t=>t.date.slice(0,7)===month);}
const CARD_BANKS=['中信','聯邦','玉山','國泰','其他'];
const CARD_DEFAULTS=[['bank-ctbc','中信'],['bank-ubot','聯邦'],['bank-esun','玉山'],['bank-cathay','國泰']];
function cardLabel(c){return `${c.bank}${c.name&&c.name!==c.bank?' · '+c.name:''}${c.last4?' · 尾碼 '+c.last4:''}`;}
function cardFor(id){return state.cards.find(c=>c.id===id);}
function cardOptions(selected){return `<option value="">請選擇信用卡</option>`+state.cards.filter(c=>c.enabled||c.id===selected).map(c=>`<option value="${esc(c.id)}" ${selected===c.id?'selected':''}>${esc(cardLabel(c))}</option>`).join('');}
function isCardExpense(r){return r.type==='expense'&&['信用卡','行動支付'].includes(r.method);}
function editorMethod(record,fallback){if(record?.method==='行動支付')return record.type==='expense'?'信用卡':'其他';return PAYMENT_METHODS.includes(record?.method)?record.method:fallback;}
function defaultCardId(){return state.cards.find(c=>c.id==='bank-ctbc'&&c.enabled&&c.bank==='中信')?.id||state.cards.find(c=>c.bank==='中信'&&c.enabled)?.id||'';}
function cardField(record,direction,fallback='現金'){const show=direction==='expense'&&editorMethod(record,fallback)==='信用卡';const selected=record&&isCardExpense(record)?(record.cardId||''):defaultCardId();return `<div class="field full card-select-field" id="cardSelectField" ${show?'':'hidden'}><label for="f-cardId">使用哪張信用卡？</label><select id="f-cardId" name="cardId">${cardOptions(selected)}</select><p class="hint">按刷卡日期計入該月消費；信用卡繳款不要再重複記支出。</p></div>`;}
function refreshCardField(){const form=$('entryForm'),type=state.editor?.type;if(!['tx','recurring'].includes(type))return;const dir=getF(form,'type'),method=getF(form,'method'),field=$('cardSelectField');if(field)field.hidden=!(dir==='expense'&&method==='信用卡');}
function validCardId(id){return !id||state.cards.some(c=>c.id===id);}
async function ensureDefaultCards(){
 const settings=(await SlowDB.all('settings')).find(s=>s.id==='main')||{id:'main',targetKg:null,lastBackupAt:null,backupReminderDays:7,backupSnoozedUntil:null,lastBackupSummary:null};
 if(settings.cardSetupDone)return;
 const existing=await SlowDB.all('cards');
 if(!existing.length){for(const [id,bank] of CARD_DEFAULTS)await SlowDB.put('cards',{id,bank,name:bank,last4:'',enabled:true,createdAt:recentTime()});}
 await SlowDB.put('settings',{...settings,cardSetupDone:true});
}
function cardSpending(month,cardId){return monthsTx(month).filter(t=>isCardExpense(t)&&t.cardId===cardId);}
// Statement month refers to closing month, not calendar-month spending.
function optionalDay(v){if(v==null||v==='')return null;const n=Number(v);if(!Number.isInteger(n)||n<1||n>31)throw Error('結帳／繳款日須為 1～31');return n;}
function billCycle(card,month){
 if(!validMonth(month)||!card.closeDay||month==='1900-01')return null;
 const endDate=scheduledDate({day:card.closeDay},month),prev=scheduledDate({day:card.closeDay},monthShift(month,-1));
 let dueDate='';if(card.dueDay){dueDate=scheduledDate({day:card.dueDay},month);if(dueDate<=endDate)dueDate=scheduledDate({day:card.dueDay},monthShift(month,1));}
 return {startDate:addDays(prev,1),endDate,dueDate};
}
function billId(cardId,month){return cardId+'|'+month;}
function billRecord(cardId,month){return state.billChecks.find(r=>r.id===billId(cardId,month));}
function billTransactions(cardId,cycle,asOf=localDay()){return state.transactions.filter(t=>isCardExpense(t)&&t.cardId===cardId&&t.date>=cycle.startDate&&t.date<=cycle.endDate&&t.date<=asOf);}
function unbilled(card,today=localDay()){
 if(!card.closeDay)return null;const month=today.slice(0,7),close=scheduledDate({day:card.closeDay},month),last=close<=today?close:scheduledDate({day:card.closeDay},monthShift(month,-1));
 return sumCents(billTransactions(card.id,{startDate:addDays(last,1),endDate:today},today));
}
function billPanel(card,month){
 const record=billRecord(card.id,month),cycle=record||billCycle(card,month),today=localDay();
 if(!cycle)return `<div class="bill-panel"><strong>帳單預估</strong><p class="hint">先設定結帳日，即可計算跨月帳單。</p><button type="button" class="text-button" data-edit="card:${esc(card.id)}">設定結帳日 →</button></div>`;
 const tx=billTransactions(card.id,cycle,today),estimate=sumCents(tx),actual=record?.actualCents,diff=actual==null?null:actual-estimate,closed=cycle.endDate<=today;
 return `<div class="bill-panel"><div class="row-split"><strong>${esc(month)} 結帳期</strong><span class="bill-status">${closed?'已到結帳日':'尚未結帳'}</span></div><p class="hint bill-dates">${esc(cycle.startDate)} ～ ${esc(cycle.endDate)}${cycle.dueDate?`<br>預估繳款日 ${esc(cycle.dueDate)}`:''}</p><div class="bill-amounts"><div><span>${closed?'本期消費預估':'目前累計消費'}</span><strong>${fmtMoney(estimate)}</strong></div><div><span>最近結帳後消費（今日）</span><strong>${unbilled(card,today)==null?'—':fmtMoney(unbilled(card,today))}</strong></div>${actual!=null?`<div><span>銀行實際帳單</span><strong>${fmtMoney(actual)}</strong></div><div><span>差額（實際 − 預估）</span><strong class="${diff===0?'bill-match':'bill-diff'}">${diff>0?'+':''}${fmtMoney(diff)}</strong></div>`:''}</div>${actual!=null?paymentDisplay(record):''}${actual!=null?`<p class="hint">${diff===0?'金額相符':'仍有差額，請比對入帳日期、退款、分期或前期餘額。'}${record.note?'<br>'+esc(record.note):''}</p>`:''}<div class="row-split"><button type="button" class="text-button" data-bill-card="${esc(card.id)}" data-bill-month="${esc(month)}">${record?'修改帳單金額':'輸入實際帳單核對'} →</button>${record?`<button type="button" class="text-button" data-bill-delete="${esc(record.id)}">清除核對</button>`:''}</div><details class="bill-tx-details"><summary>本期預估明細（${tx.length} 筆）</summary>${tx.length?[...tx].sort(byDateDesc).map(t=>`<div class="bank-tx"><span>${esc(t.date)} · ${esc(t.title)}</span><button type="button" class="text-button" data-edit="tx:${esc(t.id)}">${fmtMoney(t.amountCents)} →</button></div>`).join(''):'<p class="hint">本期沒有已記錄消費。</p>'}</details></div>`;
}
function monthlyCompare(month){return Array.from({length:6},(_,i)=>{const m=monthShift(month,i-5),tx=monthsTx(m);return {month:m,expense:sumCents(tx.filter(t=>t.type==='expense')),income:sumCents(tx.filter(t=>t.type==='income'))};});}
function renderMonthlyCompare(){const rows=monthlyCompare(state.month),max=Math.max(1,...rows.map(r=>r.expense));$('monthlyCompare').innerHTML=rows.map(r=>`<div class="compare-row"><span>${esc(r.month)}</span><div class="category-meter"><div style="width:${100*r.expense/max}%"></div></div><strong>${fmtMoney(r.expense)}</strong></div>`).join('');const a=rows[4].expense,b=rows[5].expense,d=b-a;$('monthlyCompareHint').textContent=`${state.month} 比上月${d===0?'相同':d>0?'增加 '+fmtMoney(d):'減少 '+fmtMoney(-d)}${state.month===localMonth()?'（本月尚未結束）':''}；只計已記帳支出。`;}
function searchTransactions(query,scope,kind,cardId){const terms=slTerms(query);return state.transactions.filter(t=>{if(scope==='month'&&!t.date.startsWith(state.month+'-'))return false;if(kind&&t.type!==kind)return false;if(cardId==='unassigned'&&(!isCardExpense(t)||cardFor(t.cardId)))return false;if(cardId&&cardId!=='unassigned'&&(!isCardExpense(t)||t.cardId!==cardId))return false;const hay=slNorm([t.title,t.note,t.category,t.date,t.method,t.amountCents/100,cardFor(t.cardId)?cardLabel(cardFor(t.cardId)):''].join(' '));return terms.every(v=>hay.includes(v));}).sort(byDateDesc);}
function renderTxSearch(){const el=$('searchCard'),selected=el.value;el.innerHTML='<option value="">全部卡片／付款方式</option>'+state.cards.map(c=>`<option value="${esc(c.id)}">${esc(cardLabel(c))}</option>`).join('')+'<option value="unassigned">未指定信用卡</option>';if([...el.options].some(o=>o.value===selected))el.value=selected;const found=searchTransactions($('searchQuery').value,$('searchScope').value,$('searchKind').value,el.value);$('searchResults').innerHTML=found.length?found.slice(0,searchLimit).map(t=>itemHTML(t,'tx')).join(''):empty('沒有符合條件的收支。');$('searchCount').textContent=`找到 ${found.length} 筆 · 顯示 ${Math.min(searchLimit,found.length)} 筆`;$('searchMore').hidden=found.length<=searchLimit;}
function renderCards(){
 const el=$('creditCardArea'),month=state.month;const opened=new Set([...el.querySelectorAll('details[open][data-card-panel]')].map(x=>x.dataset.cardPanel));for(const card of state.cards)if(readFold('card-'+card.id))opened.add(card.id);
 const cards=[...state.cards].sort((a,b)=>Number(b.enabled)-Number(a.enabled)||CARD_BANKS.indexOf(a.bank)-CARD_BANKS.indexOf(b.bank)||cardLabel(a).localeCompare(cardLabel(b),'zh-TW'));
 const allCardTx=monthsTx(month).filter(isCardExpense);
 const unassigned=allCardTx.filter(t=>!t.cardId||!cardFor(t.cardId));
 const assigned=allCardTx.filter(t=>t.cardId&&cardFor(t.cardId));
 let html=`<div class="card-total"><div><span>本月信用卡消費</span><strong>${fmtMoney(sumCents(allCardTx))}</strong></div><span>已分類 ${assigned.length} 筆・未指定 ${unassigned.length} 筆</span></div>`;
 html+=cards.map(c=>{
  const tx=cardSpending(month,c.id),total=sumCents(tx);
  return `<details class="bank-card" data-card-panel="${esc(c.id)}" ${opened.has(c.id)?'open':''}><summary><div><strong>${esc(cardLabel(c))}</strong>${c.enabled?'':'<small>已停用</small>'}</div><span class="bank-card-total">${fmtMoney(total)} <span aria-hidden="true">⌄</span></span></summary><div class="bank-card-detail">${billPanel(c,month)}<details class="bill-tx-details"><summary>本月刷卡明細（${tx.length} 筆）</summary>${tx.length?[...tx].sort(byDateDesc).map(t=>`<div class="bank-tx"><span>${esc(t.date)} · ${esc(t.title)}</span><strong>${fmtMoney(t.amountCents)}</strong></div>`).join(''):'<p class="hint">這個月還沒有這張卡的消費。</p>'}</details><button type="button" class="text-button" data-edit="card:${esc(c.id)}">編輯卡片／帳單週期</button></div></details>`;
 }).join('');
 if(unassigned.length){html+=`<details class="bank-card bank-unassigned"><summary><div><strong>尚未指定信用卡</strong><small>${unassigned.length} 筆・可編輯舊紀錄補選</small></div><span class="bank-card-total">${fmtMoney(sumCents(unassigned))} ⌄</span></summary><div class="bank-card-detail">${unassigned.map(t=>`<div class="bank-tx"><span>${esc(t.date)} · ${esc(t.title)}</span><button type="button" class="text-button" data-edit="tx:${esc(t.id)}">指定卡片 →</button></div>`).join('')}</div></details>`;}
 $('creditCardArea').innerHTML=html||empty('新增信用卡後，便能查看各卡消費。');
}

function dayMeals(day){return state.meals.filter(m=>m.date===day);}
function numFmt(n){return Number(n||0).toLocaleString('zh-TW',{maximumFractionDigits:2});}
function latestWeight(){return [...state.weights].sort(byDateDesc)[0]||null;}
function getWeightSummary(){const sorted=[...state.weights].sort(byDateDesc),latest=sorted[0];if(!latest)return null;const prev=sorted[1];const end=localDay(),start=addDays(end,-6);const recent=state.weights.filter(w=>w.date>=start&&w.date<=end);const avg=recent.length?recent.reduce((s,w)=>s+w.kg,0)/recent.length:null;return {latest,prev,avg,days:recent.length};}
function renderAll(){applyPersonal();renderHome();renderMoney();renderFood();renderWeight();renderSettings();renderInjections();renderPersonal();}
function renderHome(){
 const today=localDay();const t=new Date();$('todayLabel').textContent=`${t.getFullYear()} 年 ${t.getMonth()+1} 月 ${t.getDate()} 日　${['週日','週一','週二','週三','週四','週五','週六'][t.getDay()]}`;
 const tx=monthsTx(localMonth());const expense=sumCents(tx.filter(x=>x.type==='expense'));const income=sumCents(tx.filter(x=>x.type==='income'));
 $('homeExpense').textContent=fmtMoney(expense);$('homeBalance').textContent=`本月收入 ${fmtMoney(income)}`;$('homeTodayExpense').textContent=fmtMoney(sumCents(state.transactions.filter(t=>t.date===today&&t.type==='expense')));
 const waiting=state.recurring.filter(r=>r.enabled&&recurringApplies(r,localMonth())&&r.mode==='confirm'&&scheduledDate(r,localMonth())<=today&&['pending','missing'].includes(occurrenceState(r,localMonth()).status)).length;
 $('homeRecurringAlert').hidden=!waiting;$('homeRecurringAlert').textContent=waiting?`✧ 有 ${waiting} 筆固定收支待確認 →`:'';
 renderBackupBanner();renderTodayStatus();renderWeekly();
 const meals=dayMeals(today);$('homeCalories').textContent=numFmt(meals.reduce((s,m)=>s+m.calories,0));$('homeProtein').textContent=`蛋白質 ${numFmt(meals.reduce((s,m)=>s+m.proteinG,0))} g`;
 const w=getWeightSummary();$('homeWeightSummary').innerHTML=w?`<div><div class="big">${numFmt(w.latest.kg)} <small>kg</small></div><p>最近紀錄：${esc(w.latest.date)}</p></div><div><p>近 7 天平均</p><h2>${w.avg===null?'—':numFmt(w.avg)+' kg'}</h2><p>已紀錄 ${w.days} 天</p></div>`:`<p>今天開始留下第一筆體重紀錄吧 ♡</p><button type="button" class="text-button" data-add="weight">新增體重 ＋</button>`;
 $('homeMealList').innerHTML=meals.length?meals.sort((a,b)=>SLOTS.indexOf(a.slot)-SLOTS.indexOf(b.slot)).slice(0,4).map(m=>compactDailyRow(m,'meal')).join(''):empty('今天還沒有飲食紀錄，從一餐開始就好。');
}
// Compact daily records: all metadata stays in the existing editor.
function compactDailyRow(r,type){
 const tx=type==='tx',negative=tx&&r.type==='expense';
 const title=tx?r.title:r.name;
 const value=tx?(negative?'−':'+')+fmtMoney(r.amountCents).replace(/^NT\$ /,''):numFmt(r.calories)+' kcal';
 return `<button type="button" class="compact-daily-row" data-edit="${type}:${esc(r.id)}" aria-label="編輯 ${esc(title)}"><span class="compact-daily-title">${esc(title)}</span><span class="compact-daily-value ${negative?'negative':tx?'positive':''}">${esc(value)}</span></button>`;
}
function itemHTML(r,type){
 if(type==='tx'){return `<div class="item-card"><div class="item-icon ${r.type}">${r.type==='expense'?'−':'＋'}</div><div class="item-body"><div class="item-title">${esc(r.title)}</div><div class="item-sub">${esc(r.date)} · ${esc(r.category)}${r.method?' · '+esc(r.method):''}${isCardExpense(r)&&r.cardId&&cardFor(r.cardId)?' · '+esc(cardLabel(cardFor(r.cardId))):''}${r.recurringId?' · ✧ 固定':''}${r.installmentId?' · 分期':''}${r.mealId?' · 飲食連結':''}</div></div><div class="item-value ${r.type==='expense'?'negative':''}">${r.type==='expense'?'−':'＋'}${fmtMoney(r.amountCents)}</div><button class="edit-btn" data-edit="tx:${esc(r.id)}" aria-label="編輯記帳">⋯</button></div>`;}
 if(type==='meal'){return `<div class="item-card"><div class="item-icon">♨</div><div class="item-body"><div class="item-title">${esc(r.name)}</div><div class="item-sub">${esc(r.portion||'未填份量')} · ${esc(r.slot)} · 蛋白質 ${numFmt(r.proteinG)}g${r.linkedTxId?' · 已連結記帳':''}${macroInline(r)}</div></div><div class="item-value">${numFmt(r.calories)} <span class="tiny">kcal</span></div><button class="edit-btn" data-edit="meal:${esc(r.id)}" aria-label="編輯飲食">⋯</button></div>`;}
 return `<div class="item-card"><div class="item-icon">♡</div><div class="item-body"><div class="item-title">${numFmt(r.kg)} kg</div><div class="item-sub">${esc(r.date)}${r.bodyFatPct!=null?' · 體脂 '+numFmt(r.bodyFatPct)+'%':''}${r.leanBodyMassKg!=null?' · 淨體重 '+numFmt(r.leanBodyMassKg)+'kg':''}${r.muscleKg!=null?' · 肌肉 '+numFmt(r.muscleKg)+'kg':''}</div></div><button class="edit-btn" data-edit="weight:${esc(r.id)}" aria-label="編輯體重">⋯</button></div>`;
}
// v1.5 recurring rules: accurate local calendar dates, idempotent per-month postings.
function monthShift(month, delta){
 if(!validMonth(month))throw Error('月份無效');
 const [y,m]=month.split('-').map(Number);const k=y*12+m-1+delta;
 return `${Math.floor(k/12)}-${pad((k%12+12)%12+1)}`;
}
function scheduledDate(rule,month){
 if(!validMonth(month)||!Number.isInteger(Number(rule.day)))throw Error('固定收支日期無效');
 const [y,m]=month.split('-').map(Number);const limit=new Date(y,m,0).getDate();
 return `${month}-${pad(Math.min(limit,Number(rule.day)))}`;
}
function recurringApplies(rule,month){return validMonth(month)&&month>=rule.startMonth&&(!rule.endMonth||month<=rule.endMonth);}
function occurrenceKey(rule,month){return `${rule.id}|${month}`;}
function occurrenceState(rule,month){
 const hist=state.recurringHistory.find(x=>x.id===occurrenceKey(rule,month));
 const tx=state.transactions.find(x=>x.id===`rec:${rule.id}:${month}`);
 if(tx)return {status:'posted',tx};
 if(hist?.status==='skipped')return {status:'skipped'};
 if(hist?.status==='posted')return {status:'missing'};
 return {status:'pending'};
}
function recurringTransaction(rule,month){
 return {id:`rec:${rule.id}:${month}`,recurringId:rule.id,recurringMonth:month,date:scheduledDate(rule,month),
  type:rule.type,category:rule.category,title:rule.title,amountCents:rule.amountCents,method:rule.method,
  cardId:rule.type==='expense'&&rule.method==='信用卡'?(rule.cardId||''):'',note:[rule.note,'每月固定收支'].filter(Boolean).join(' · '),createdAt:recentTime()};
}
async function recurringMark(ruleId, month, operation){
 const rule=state.recurring.find(r=>r.id===ruleId);
 if(!rule||!recurringApplies(rule,month))throw Error('找不到這個月份的固定收支');
 const item=occurrenceState(rule,month);
 if(operation==='undo'){
  if(item.status!=='skipped')throw Error('只有已略過的月份可以取消略過');
  await SlowDB.del('recurringHistory',occurrenceKey(rule,month));
 }else if(operation==='post'){
  if(item.status==='posted'||item.status==='skipped')throw Error('當月已入帳或略過，不會重複建立');
  if(item.status==='missing')await SlowDB.del('recurringHistory',occurrenceKey(rule,month));
  await SlowDB.settleRecurring(rule,month,recurringTransaction(rule,month));
 }else if(operation==='skip'){
  if(item.status!=='pending'&&item.status!=='missing')throw Error('只有尚未入帳的月份可以略過');
  if(item.status==='missing')await SlowDB.del('recurringHistory',occurrenceKey(rule,month));
  await SlowDB.settleRecurring(rule,month);
 }else throw Error('不支援的操作');
 await refresh();
 toast(operation==='post'?'已記入當月收支 ✓':operation==='skip'?'已略過這個月份':'已恢復本月待處理');
}
async function runAutoRecurring(){
 // iPhone PWA doesn't run a guaranteed background timer; only post on open/resume.
 // Catch up at most 12 months since the rule's chosen start, never invent future postings.
 const today=localDay(),current=today.slice(0,7);
 const [rules,histories,txs]=await Promise.all(['recurring','recurringHistory','transactions'].map(s=>SlowDB.all(s)));
 const taken=new Set(histories.map(x=>x.id));for(const t of txs)if(t.recurringId&&t.recurringMonth)taken.add(`${t.recurringId}|${t.recurringMonth}`);
 for(const rule of rules){
  if(!rule.enabled||rule.mode!=='auto')continue;
  let month=rule.startMonth>monthShift(current,-11)?rule.startMonth:monthShift(current,-11);
  while(month<=current&&(!rule.endMonth||month<=rule.endMonth)){
   const key=occurrenceKey(rule,month);
   if(scheduledDate(rule,month)<=today&&!taken.has(key)){
    try{await SlowDB.settleRecurring(rule,month,recurringTransaction(rule,month));taken.add(key);}catch(err){console.warn('固定收支自動入帳未完成',err);}
   }
   month=monthShift(month,1);
  }
 }
}
function renderRecurring(){
 const month=state.month,container=$('recurringArea'),restOpen=!!container.querySelector('#recurringOther[open]');
 if(!state.recurring.length){container.innerHTML=empty('尚未建立固定收支，試試每月薪資、房租、訂閱或保險。');return;}
 const rules=[...state.recurring].sort((a,b)=>Number(b.enabled)-Number(a.enabled)||a.day-b.day||a.title.localeCompare(b.title,'zh-TW'));
 const due=rules.filter(r=>r.enabled&&recurringApplies(r,month));
 const plannedIncome=sumCents(due.filter(r=>r.type==='income').map(r=>({amountCents:r.amountCents})));
 const plannedExpense=sumCents(due.filter(r=>r.type==='expense').map(r=>({amountCents:r.amountCents})));
 const outstanding=due.filter(r=>occurrenceState(r,month).status==='pending'||occurrenceState(r,month).status==='missing');
 let html=`<div class="recap-line"><span>本月預定收入 <strong>${fmtMoney(plannedIncome)}</strong></span><span>預定扣款 <strong>${fmtMoney(plannedExpense)}</strong></span></div><p class="hint">預定金額不計入上方實際收支；只有「已入帳」才納入月結餘與預算。尚未到期也可提前確認。</p>`;
 let dueHTML='',otherHTML='',otherCount=0;
 for(const r of rules){
  const applicable=recurringApplies(r,month),occ=applicable?occurrenceState(r,month):{status:'out'};
  const date=applicable?scheduledDate(r,month):null;
  let status='',action='';
  if(!applicable)status='不在此月份';
  else if(occ.status==='posted')status='已入帳';
  else if(occ.status==='skipped')status='本月已略過';
  else if(occ.status==='missing')status='當月記帳已刪除';
  else if(!r.enabled)status='已暫停';
  else status=date>localDay()?'尚未到期':'待確認';
  if(applicable&&(occ.status==='pending'||occ.status==='missing')&&r.enabled){
   action=`<button type="button" data-rec-op="post" data-rec-id="${esc(r.id)}" data-rec-month="${esc(month)}" class="rec-action">${date>localDay()?'提前入帳':'確認入帳'}</button><button type="button" data-rec-op="skip" data-rec-id="${esc(r.id)}" data-rec-month="${esc(month)}" class="text-button">本月略過</button>`;
  }else if(occ.status==='skipped')action=`<button type="button" data-rec-op="undo" data-rec-id="${esc(r.id)}" data-rec-month="${esc(month)}" class="text-button">取消略過</button>`;
  const badge=r.mode==='auto'?'到期自動入帳':'手動確認';
  const row=`<div class="recurring-item"><div class="recurring-main"><div><strong>${esc(r.title)}</strong><div class="rec-meta">每月 ${r.day} 日${applicable?` · 本月 ${dd(date)}`:''} · ${esc(r.category)} · ${badge}${!r.enabled?' · 暫停中':''}</div></div><strong class="rec-amount ${r.type==='expense'?'negative':''}">${r.type==='expense'?'−':'＋'}${fmtMoney(r.amountCents)}</strong></div><div class="rec-footer"><span class="rec-status ${occ.status==='posted'?'settled':''}">${status}</span><div class="rec-actions">${action}<button type="button" class="text-button" data-edit="recurring:${esc(r.id)}">修改規則</button></div></div></div>`;
  if(applicable&&r.enabled&&date<=localDay()&&['pending','missing'].includes(occ.status))dueHTML+=row;else{otherHTML+=row;otherCount++;}
 }
 html+=dueHTML||'<p class="hint">目前沒有已到期的待確認項目。</p>';
 if(otherCount)html+=`<details class="compact-tools" id="recurringOther" ${restOpen?'open':''}><summary>其他固定收支（${otherCount} 項）</summary>${otherHTML}</details>`;
 html+=`<p class="tiny">當月尚待處理 ${outstanding.length} 項。修改規則不會回頭更改已入帳的歷史紀錄；停止規則會保留既有記帳。</p>`;
 container.innerHTML=html;
}
// Daily and monthly ledger views share a selected month, while food keeps its own date.
function changeMoneyDay(d){if(!validDate(d)){toast('日期格式不正確');$('moneyDay').value=state.moneyDay;return;}state.moneyDay=d;state.month=d.slice(0,7);renderMoney();}
function changeMoneyMonth(m){if(!validMonth(m)){toast('月份格式不正確');$('moneyMonth').value=state.month;return;}changeMoneyDay(state.moneyDay.startsWith(m+'-')?state.moneyDay:m===localMonth()?localDay():m+'-01');}
function syncDayShortcuts(kind,day){const today=localDay();const next=document.querySelector(`[data-${kind}-shift="1"]`),prev=document.querySelector(`[data-${kind}-shift="-1"]`),reset=document.querySelector(`[data-${kind}-shift="today"]`);next.disabled=day>=today||!validDate(addDays(day,1));prev.disabled=!validDate(addDays(day,-1));reset.setAttribute('aria-pressed',String(day===today));}
function shiftDiaryDay(kind,shift){const day=kind==='money'?state.moneyDay:state.day;const next=shift==='today'?localDay():addDays(day,Number(shift));if(shift==='1'&&day>=localDay())return;if(!validDate(next))return;(kind==='money'?changeMoneyDay:changeFoodDay)(next);}
function renderMoney(){
 if($('moneyMonth').value!==state.month)$('moneyMonth').value=state.month;
 if($('moneyDay').value!==state.moneyDay)$('moneyDay').value=state.moneyDay;
 syncDayShortcuts('money',state.moneyDay);
 const tx=monthsTx(state.month),income=sumCents(tx.filter(t=>t.type==='income')),expense=sumCents(tx.filter(t=>t.type==='expense'));
 $('moneyIncome').textContent=fmtMoney(income);$('moneyExpense').textContent=fmtMoney(expense);$('moneyNet').textContent=fmtMoney(income-expense);
 const budget=state.budgets.find(b=>b.month===state.month&&b.category==='全部');
 const more=state.budgets.filter(b=>b.month===state.month&&b.category!=='全部');
 let out=budget?`<div class="progress-row"><span>總預算 ${fmtMoney(budget.amountCents)}</span><span>${numFmt(expense/budget.amountCents*100)}%</span></div><div class="progress-track"><div class="progress-fill ${expense>budget.amountCents?'over':''}" style="width:${Math.min(100,expense/budget.amountCents*100)}%"></div></div><div class="budget-tag">${expense>budget.amountCents?`已超出 ${fmtMoney(expense-budget.amountCents)}`:`本月剩餘 ${fmtMoney(budget.amountCents-expense)}`}</div>`:`<p class="hint">尚未設定 ${esc(state.month)} 的每月總預算。</p>`;
 if(more.length){out+='<div class="budget-extra">';for(const b of more){const spent=sumCents(tx.filter(t=>t.type==='expense'&&t.category===b.category));out+=`<div class="progress-row"><span>${esc(b.category)}：${fmtMoney(spent)}／${fmtMoney(b.amountCents)}</span><button class="text-button" data-edit="budget:${esc(b.id)}" aria-label="編輯預算">修改</button></div><div class="progress-track"><div class="progress-fill ${spent>b.amountCents?'over':''}" style="width:${Math.min(100,spent/b.amountCents*100)}%"></div></div>`;}out+='</div>';}
 if(budget)out+=`<div class="budget-extra"><button data-edit="budget:${esc(budget.id)}">修改總預算</button></div>`;
 $('budgetArea').innerHTML=out;
 renderCategoryBreakdown(tx);renderCategoryManager();
 renderLedgerDays(tx);
 renderRecurring();renderCards();renderMonthlyCompare();renderTxSearch();renderMoneyExtras();renderDining();
}
// Daily bars are a view of existing ledger entries, not additional transactions.
function dailyLedger(month,transactions){
 if(!validMonth(month))return [];
 const [year,m]=month.split('-').map(Number),last=new Date(year,m,0).getDate();
 const days=Array.from({length:last},(_,i)=>({date:`${month}-${pad(i+1)}`,expense:0,income:0,count:0}));
 for(const t of transactions){if(!validDate(t.date)||!t.date.startsWith(month+'-'))continue;const day=days[Number(t.date.slice(-2))-1];if(!day)continue;if(t.type==='expense')day.expense+=t.amountCents;else if(t.type==='income')day.income+=t.amountCents;day.count++;}
 return days;
}
function renderLedgerDays(tx){
 const today=localDay(),todayTx=state.transactions.filter(t=>t.date===state.moneyDay),todayIncome=sumCents(todayTx.filter(t=>t.type==='income')),todayExpense=sumCents(todayTx.filter(t=>t.type==='expense'));
 qdLedgerTotals(todayIncome,todayExpense);
 $('moneyDayTitle').textContent=state.moneyDay===today?'今日收支':'當日收支';$('txCount').textContent=`${todayTx.length} 筆`;
 const noSpend=state.moneyDay<=today&&noSpendDates().includes(state.moneyDay);$('noSpendAction').innerHTML=todayTx.length||state.moneyDay>today?'':`<div class="no-spend-row">${noSpend?'<span>✓ 已確認本日無收支</span>':''}<button type="button" class="text-button" data-no-spend="${esc(state.moneyDay)}">${noSpend?'撤銷':'確認本日無收支'}</button></div>`;
 $('txList').innerHTML=todayTx.length?[...todayTx].sort(byDateDesc).map(qdLedgerRow).join(''):(noSpend?'':empty(state.moneyDay===today?'今天還沒有收支紀錄。':'這天沒有收支紀錄。'));
 const chart=$('dailyExpenseChart'),oldScroll=chart.scrollLeft,changed=ledgerChartMonth!==state.month,days=dailyLedger(state.month,tx),peak=Math.max(0,...days.map(d=>d.expense));
 if(changed){selectedLedgerDay='';ledgerChartMonth=state.month;}
 $('dailyExpenseMonth').textContent=state.month;
 chart.innerHTML=`<div class="daily-bars">${days.map(d=>{const isToday=d.date===today,selected=d.date===selectedLedgerDay,h=peak?d.expense/peak*100:0;return `<button type="button" class="daily-bar ${isToday?'is-today':''} ${selected?'is-selected':''} ${d.date>today?'is-future':''}" data-ledger-day="${d.date}" aria-pressed="${selected}" aria-label="${d.date}，支出 ${fmtMoney(d.expense)}，共 ${d.count} 筆"><span class="daily-value">${numFmt(d.expense/100)}</span><span class="daily-track"><span class="daily-fill" style="height:${h}%"></span></span><span class="daily-label">${Number(d.date.slice(-2))}日${d.count&&d.expense===0?'<span class="daily-dot" title="有收支紀錄">•</span>':''}</span></button>`;}).join('')}</div>`;
 if(changed){const target=chart.querySelector('.is-today');chart.scrollLeft=target?Math.max(0,target.offsetLeft-chart.offsetLeft-chart.clientWidth/2):0;}else chart.scrollLeft=oldScroll;
 renderSelectedLedgerDay(tx);
}
function renderSelectedLedgerDay(tx){
 const panel=$('dailyLedgerDetail');if(!selectedLedgerDay){panel.hidden=true;panel.innerHTML='';return;}
 const records=tx.filter(t=>t.date===selectedLedgerDay).sort(byDateDesc),income=sumCents(records.filter(t=>t.type==='income')),expense=sumCents(records.filter(t=>t.type==='expense'));
 panel.hidden=false;panel.innerHTML=`<div class="row-split"><h3>${esc(selectedLedgerDay)} 收支明細</h3><button type="button" class="text-button" data-close-ledger>收合 ×</button></div><div class="today-ledger-totals"><div><span>收入</span><strong>${fmtMoney(income)}</strong></div><div><span>支出</span><strong>${fmtMoney(expense)}</strong></div></div>${records.length?records.map(t=>itemHTML(t,'tx')).join(''):empty('這天沒有收支紀錄。')}`;
}

// Daily efficiency: all calculations and preferences stay on this device.
function cleanFavoritePins(v){return Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string'&&x.length>0&&x.length<=128))].slice(0,500):[];}
function favoriteNameKey(v){return String(v??'').trim().toLocaleLowerCase('zh-TW');}
function favoriteRows(favorites,meals,query,order,pins){
 const usage=recentUsage(meals,m=>favoriteNameKey(m.name),order==='recent'||order==='name'?null:90);
 const q=slNorm(query);const pinned=new Map(pins.map((id,i)=>[id,i]));
 return favorites.filter(f=>!q||[f.name,f.portion,f.slot].some(v=>slNorm(v).includes(q))).map(f=>({f,u:usage.get(favoriteNameKey(f.name))||{count:0,last:''},pin:pinned.has(f.id)?pinned.get(f.id):Infinity})).sort((a,b)=>{
 if(a.pin!==b.pin)return a.pin<b.pin?-1:1;
 if(order==='recent'&&a.u.last!==b.u.last)return b.u.last.localeCompare(a.u.last);
 if(['frequent','smart'].includes(order)){if(a.u.count!==b.u.count)return b.u.count-a.u.count;if(a.u.last!==b.u.last)return b.u.last.localeCompare(a.u.last);}
 return a.f.name.localeCompare(b.f.name,'zh-Hant');});
}
function renderFavorites(){
 const pins=cleanFavoritePins(currentSettings().favoritePins),rows=favoriteRows(state.favorites,state.meals,$('favoriteQuery').value,$('favoriteOrder').value,pins);
 $('favoriteCount').textContent=`${rows.length} / ${state.favorites.length} 項`;
 $('favoriteList').innerHTML=rows.length?rows.slice(0,favoriteLimit).map(({f,u,pin})=>`<div class="favorite-simple"><div class="favorite-info"><strong>${esc(f.name)}</strong><small>${numFmt(f.calories)} kcal${u.count?' · 同名餐點 '+u.count+' 筆':''}</small></div><button type="button" class="fav-pin ${Number.isFinite(pin)?'is-pinned':''}" data-favorite-pin="${esc(f.id)}" aria-label="${Number.isFinite(pin)?'取消置頂':'置頂'} ${esc(f.name)}" aria-pressed="${Number.isFinite(pin)}">${Number.isFinite(pin)?'★':'☆'}</button><button type="button" class="fav-add" data-quickfav="${esc(f.id)}" aria-label="加入 ${esc(f.name)}">＋</button><button type="button" class="fav-edit" data-edit="favorite:${esc(f.id)}" aria-label="編輯 ${esc(f.name)}">⋯</button></div>`).join(''):empty(state.favorites.length?'找不到符合的常用食物。':'還沒有常用食物。');
 $('favoriteMore').hidden=rows.length<=favoriteLimit;$('favoriteLess').hidden=favoriteLimit<=12;
}
async function toggleFavoritePin(id){if(favoritePinBusy||!state.favorites.some(f=>f.id===id))return;favoritePinBusy=true;try{let pins=cleanFavoritePins(currentSettings().favoritePins).filter(x=>state.favorites.some(f=>f.id===x));pins=pins.includes(id)?pins.filter(x=>x!==id):[...pins,id];if(pins.length>500)throw Error('最多置頂 500 項');await saveSettings({favoritePins:pins});}catch(e){toast(e.message);}finally{favoritePinBusy=false;}}
function renderWeightHistory(){const rows=[...state.weights].sort(byDateDesc);$('weightList').innerHTML=rows.length?rows.slice(0,weightLimit).map(w=>itemHTML(w,'weight')).join(''):empty('還沒有體重資料。');$('weightHistoryCount').textContent=`顯示 ${Math.min(rows.length,weightLimit)} / ${rows.length} 筆`;$('weightMore').hidden=rows.length<=weightLimit;$('weightLess').hidden=weightLimit<=7;}
function weeklyStats(start,end,transactions,meals,weights){
 const within=r=>r.date>=start&&r.date<=end;
 const tx=transactions.filter(within),expense=tx.filter(t=>t.type==='expense');
 const days=new Map();for(const m of meals.filter(within)){const d=days.get(m.date)||{calories:0,proteinG:0};d.calories+=m.calories;d.proteinG+=m.proteinG;days.set(m.date,d);}
 const w=weights.filter(within).filter(x=>Number.isFinite(x.kg));
 const avg=(arr,key)=>arr.length?arr.reduce((s,x)=>s+x[key],0)/arr.length:null;
 return {spent:sumCents(expense),income:sumCents(tx.filter(t=>t.type==='income')),txCount:tx.length,top:categorySums(expense)[0]||null,foodDays:days.size,calories:avg([...days.values()],'calories'),protein:avg([...days.values()],'proteinG'),weightDays:new Set(w.map(x=>x.date)).size,weight:avg(w,'kg')};
}
function renderWeekly(){
 const end=addDays(localDay(),-7*weeklyOffset),start=addDays(end,-6),prevEnd=addDays(start,-1),prevStart=addDays(prevEnd,-6);
 const a=weeklyStats(start,end,state.transactions,state.meals,state.weights),b=weeklyStats(prevStart,prevEnd,state.transactions,state.meals,state.weights);const none=effectiveNoSpend(noSpendDates(),state.transactions),aNone=none.filter(d=>d>=start&&d<=end).length,bNone=none.filter(d=>d>=prevStart&&d<=prevEnd).length,aKnown=a.txCount>0||aNone===7,bKnown=b.txCount>0||bNone===7;
 const signed=(n,format)=>n===0?'持平':(n>0?'+':'−')+format(Math.abs(n));
 const compare=aKnown&&bKnown?signed(a.spent-b.spent,fmtMoney):'資料不足';
 $('weeklyPeriod').textContent=`${start} ～ ${end}`;$('weeklyNext').disabled=weeklyOffset===0;$('weeklyPrev').disabled=weeklyOffset>=520;
 $('weeklyContent').innerHTML=`${weeklyCoverage(start,state.transactions,state.meals,state.weights,none)}<div class="review-row"><span>已記錄支出</span><strong>${aKnown?fmtMoney(a.spent):'—'}</strong></div><p class="hint">${aKnown?`${a.txCount} 筆收支；較前 7 天 ${esc(compare)}`:'這段期間尚無收支紀錄。'}${aNone?` · ${aNone} 天確認無收支`:''}${a.top?`；最大支出：${esc(a.top.category)} ${fmtMoney(a.top.total)}`:''}</p><div class="review-row"><span>有紀錄日平均熱量</span><strong>${a.calories===null?'—':numFmt(a.calories)+' kcal'}</strong></div><div class="review-row"><span>有紀錄日平均蛋白質</span><strong>${a.protein===null?'—':numFmt(a.protein)+' g'}</strong></div><p class="hint">飲食有紀錄 ${a.foodDays}/7 天；未記錄日不計入平均，有紀錄不代表已完整登錄。</p><div class="review-row"><span>平均體重</span><strong>${a.weight===null?'—':numFmt(a.weight)+' kg'}</strong></div><p class="hint">體重有紀錄 ${a.weightDays}/7 天；較前 7 天 ${a.weight!==null&&b.weight!==null?esc(signed(Math.round((a.weight-b.weight)*100)/100,n=>numFmt(n)+' kg')):'資料不足'}。僅比較紀錄，不推斷原因。</p>`;
}
function renderTodayStatus(){const today=localDay(),tx=state.transactions.filter(t=>t.date===today),meals=dayMeals(today),w=state.weights.some(r=>r.date===today);$('todayStatusMoney').textContent=!tx.length&&noSpendDates().includes(today)?'已確認無收支':`記帳 ${tx.length} 筆`;$('todayStatusFood').textContent=`飲食 ${meals.length} 筆`;$('todayStatusWeight').textContent=w?'體重已記錄':'體重未記錄';$('todayStatusWeight').classList.toggle('needs-record',!w);}
function changeFoodDay(d){if(!validDate(d)){toast('日期格式不正確');$('foodDay').value=state.day;return;}state.day=d;renderFood();updateAITarget();}
function copyTransaction(id){const r=state.transactions.find(x=>x.id===id);if(!r||r.recurringId||r.installmentId||!allowDiscardEditor())return;const copyDraft={...r,date:localDay()};if(isCardExpense(r)&&!cardFor(r.cardId)?.enabled)copyDraft.cardId='';openEditor('tx',null,{copyDraft});}

function renderFood(){
 if($('foodDay').value!==state.day)$('foodDay').value=state.day;
 syncDayShortcuts('food',state.day);
 const meals=dayMeals(state.day);$('foodCalories').textContent=numFmt(meals.reduce((n,m)=>n+m.calories,0));$('foodProtein').textContent=numFmt(meals.reduce((n,m)=>n+m.proteinG,0));$('foodCount').textContent=meals.length;
 renderFavorites();
 let out='';for(const slot of SLOTS){const group=meals.filter(m=>m.slot===slot);if(group.length)out+=`<div class="meal-group"><h3>${esc(slot)}</h3>${group.sort(byDateDesc).map(m=>compactDailyRow(m,'meal')).join('')}</div>`;}
 $('mealList').innerHTML=out||empty('這天還沒有任何飲食紀錄。');renderFoodExtras();
}
const BODY_METRICS=[
 {key:'weight',label:'體重',unit:'kg',get:w=>w.kg},
 {key:'fat',label:'體脂率',unit:'%',get:w=>w.bodyFatPct},
 {key:'lean',label:'淨體重',unit:'kg',get:w=>w.leanBodyMassKg},
 {key:'bmi',label:'BMI',unit:'',get:w=>w.bmi},
 {key:'fatMass',label:'推估脂肪重量',unit:'kg',get:w=>w.bodyFatPct!=null?Math.round(w.kg*w.bodyFatPct)/100:null}
];
const bodyMetric=(key)=>BODY_METRICS.find(x=>x.key===key)||BODY_METRICS[0];
function bodySeries(metric,period){const start=addDays(localDay(),1-period),end=localDay();return state.weights.filter(w=>w.date>=start&&w.date<=end).map(w=>({date:w.date,value:metric.get(w)})).filter(x=>Number.isFinite(x.value)).sort((a,b)=>a.date.localeCompare(b.date));}
function bodyLineChart(rows,metric,period){
 if(!rows.length)return empty('這段期間沒有'+metric.label+'紀錄，試試較長的日期範圍。');
 const start=addDays(localDay(),1-period),end=localDay(),values=rows.map(x=>x.value),lo=Math.min(...values),hi=Math.max(...values),padding=Math.max(metric.key==='fat'?.4:metric.key==='bmi'?.15:.25,(hi-lo)*.2),min=Math.max(0,lo-padding),max=hi+padding;
 const millis=d=>Date.UTC(...d.split('-').map((v,i)=>i===1?Number(v)-1:Number(v))),startMs=millis(start),span=Math.max(86400000,millis(end)-startMs);
 const X=date=>39+(millis(date)-startMs)/span*274;
 const Y=v=>142-(v-min)/(max-min)*114;
 const line=rows.map((x,i)=>`${i?'L':'M'} ${X(x.date).toFixed(2)} ${Y(x.value).toFixed(2)}`).join(' ');
 const guide=[0,1,2].map(i=>{const y=28+i*57,v=max-(max-min)*i/2;return `<line x1="39" x2="313" y1="${y}" y2="${y}" stroke="var(--p-e8e7dc)" stroke-dasharray="4 5"/><text x="33" y="${y+4}" font-size="10" fill="var(--p-817e71)" text-anchor="end">${numFmt(v)}</text>`;}).join('');
 const marks=metric.key==='weight'&&personal().injectionMarks?state.injections.filter(r=>r.date>=start&&r.date<=end).map(r=>`<line x1="${X(r.date)}" x2="${X(r.date)}" y1="20" y2="142" stroke="var(--accent-dark)" opacity=".5" stroke-dasharray="${r.status==='done'?'3 3':'1 5'}"><title>${esc(r.date)} ${r.status==='done'?'已施打':'跳過'}</title></line>`).join(''):'';return `<svg viewBox="0 0 330 173" role="img" aria-label="${esc(metric.label)}最近 ${period} 天趨勢，共 ${rows.length} 筆"><g>${guide}</g>${marks}${rows.length>1?`<path d="${line}" fill="none" stroke="var(--p-819879)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`:''}${rows.map(x=>`<circle cx="${X(x.date).toFixed(2)}" cy="${Y(x.value).toFixed(2)}" r="4" fill="var(--p-819879)" stroke="var(--p-fffefa)" stroke-width="1.3"><title>${esc(x.date)}：${numFmt(x.value)} ${esc(metric.unit)}</title></circle>`).join('')}<text x="39" y="164" font-size="10" fill="var(--p-8b877d)">${dd(start)}</text><text x="313" y="164" font-size="10" fill="var(--p-8b877d)" text-anchor="end">${dd(end)}</text></svg>`;
}
function renderBodyComposition(){
 const all=[...state.weights].sort(byDateDesc);
 $('bodyMetricCards').innerHTML=BODY_METRICS.map(metric=>{
   const last=all.find(w=>Number.isFinite(metric.get(w)));const n=last?numFmt(metric.get(last)):'—';
   return `<button type="button" class="body-metric ${activeBodyMetric===metric.key?'selected':''}" data-body-metric="${metric.key}" aria-pressed="${activeBodyMetric===metric.key}"><span class="body-metric-label">${esc(metric.label)}${metric.key==='fatMass'?' · 計算值':''}</span><span class="body-metric-value">${n} <small>${esc(metric.unit)}</small></span><span class="body-metric-date">${last?esc(dd(last.date))+' 量測':'尚無紀錄'}</span></button>`;
 }).join('');
 const metric=bodyMetric(activeBodyMetric),rows=bodySeries(metric,activeBodyPeriod);
 $('bodyChartTitle').textContent=metric.label+'趨勢';
 document.querySelectorAll('#bodyPeriodTabs [data-body-period]').forEach(b=>{const selected=Number(b.dataset.bodyPeriod)===activeBodyPeriod;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));});
 $('bodyChart').innerHTML=bodyLineChart(rows,metric,activeBodyPeriod);$('personalInjectionLegend').hidden=metric.key!=='weight'||!personal().injectionMarks;
 if(rows.length>1){const start=rows[0],end=rows[rows.length-1],delta=Math.round((end.value-start.value)*100)/100;
  $('bodyComparison').textContent=`期間變化：${delta>0?'+':''}${numFmt(delta)} ${metric.unit}（${dd(start.date)} → ${dd(end.date)}，${rows.length} 筆）`;
 }else $('bodyComparison').textContent=rows.length?'本期間只有 1 筆，尚無法計算變化。':'可以切換 90、180 或 365 天查看較久的紀錄。';
 const sameDay=all.find(w=>w.bodyFatPct!=null&&w.leanBodyMassKg!=null),fat= sameDay?Math.round(sameDay.kg*sameDay.bodyFatPct)/100:null;
 if(!sameDay){$('bodyCompositionBreakdown').innerHTML='<p class="hint">同一天有體重、體脂率與淨體重後，就會顯示身體組成對照。</p>';return;}
 const pct=Math.max(0,Math.min(100,sameDay.bodyFatPct));
 $('bodyCompositionBreakdown').innerHTML=`<div class="body-breakdown-title"><strong>身體組成對照</strong><span>${esc(sameDay.date)}</span></div><div class="body-segments"><span class="body-fat-segment" style="width:${pct}%"></span><span class="body-lean-segment" style="width:${100-pct}%"></span></div><div class="body-segment-labels"><span>推估脂肪 ${numFmt(fat)} kg</span><span>淨體重 ${numFmt(sameDay.leanBodyMassKg)} kg</span></div>`;
}
function renderWeight(){
 const ws=getWeightSummary(),target=currentSettings().targetKg;
 if(!ws){$('weightHero').innerHTML=`<div class="value">— <span class="unit">kg</span></div><div class="meta">還沒有體重紀錄</div><div class="extra">${target===null?'尚未設定目標':`目標 ${numFmt(target)} kg`}</div>`;}
 else{const diff=ws.prev?ws.latest.kg-ws.prev.kg:null;
 $('weightHero').innerHTML=`<div class="value">${numFmt(ws.latest.kg)} <span class="unit">kg</span></div><div class="meta">最近紀錄 ${esc(ws.latest.date)}</div><div class="extra"><span>近 7 日平均 ${ws.avg===null?'—':numFmt(ws.avg)+' kg'}（${ws.days} 天）</span>${ws.latest.bodyFatPct!=null?`<span>體脂 ${numFmt(ws.latest.bodyFatPct)}%</span>`:''}<span>目標 ${target===null?'尚未設定':numFmt(target)+' kg'}</span>${diff===null?'':`<span>相較上筆 ${diff>0?'+':''}${numFmt(diff)} kg</span>`}</div>`;
 }
 renderBodyComposition();renderRange();renderWeightHistory();
}
function renderSettings(){
 const settings=currentSettings();$('lastBackup').textContent=backupDaysSince(settings.lastBackupAt)!==null?`上次匯出紀錄：${new Date(settings.lastBackupAt).toLocaleString('zh-TW')}`:'尚未建立完整備份';
 renderBackupReminder();renderStorageProtection();
 if($('backupRuntimeVersion'))$('backupRuntimeVersion').textContent='程式 v2.5.7 · NUTRITION BASE 已載入';
 const installed=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
 $('installStatus').textContent=installed?'✓ 目前正在主畫面 App 模式使用':'目前為瀏覽器模式；建議在 Safari 選擇「加入主畫面」';
}
function navTo(id){if(!['home','money','food','recipes','weight','settings'].includes(id))return;state.page=id;document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${id}`));document.querySelectorAll('.tab').forEach(t=>{const active=t.dataset.nav===(id==='recipes'?'food':id);t.classList.toggle('active',active);if(active)t.setAttribute('aria-current','page');else t.removeAttribute('aria-current');});if(id==='money'){ledgerChartMonth='';renderMoney();}window.scrollTo({top:0,behavior:'instant'});}
function openEditor(type,id=null,extra={}){
 const newMealSlot=type==='meal'&&!id?qdNewSlot():null;
 if(hubActive&&(id||type!=='meal'||!extra.aiDraft))rememberHubEdits();
 showMealForm();
 if(type==='installment'||type==='recipe'){openExtraEditor(type,id);return;}
 if(type==='bill'){openBillEditor(extra.cardId,extra.month);return;}
 const store=({tx:'transactions',meal:'meals',weight:'weights',favorite:'favorites',budget:'budgets',target:'settings',recurring:'recurring',card:'cards'})[type];if(!store)return;
 const storedRecord=id?state[store].find(x=>x.id===id):null;
 if(id&&!storedRecord){toast('找不到這筆紀錄');return;}
 const record=type==='meal'&&!id&&extra.aiDraft?{...extra.aiDraft,date:extra.aiDraft.date||state.day,slot:SLOTS.includes(extra.aiDraft.slot)?extra.aiDraft.slot:newMealSlot}:type==='tx'&&!id&&extra.copyDraft?extra.copyDraft:storedRecord;
 state.editor={type,id,sourceMeta:extra.aiDraft?.nutritionSource,copyBasis:extra.aiDraft?.portionBasis,copyBasisPortion:extra.aiDraft?.portion};const editing=!!id;
 const titles={tx:'收支',meal:'飲食',weight:'體重',favorite:'常用食物',budget:'每月預算',target:'體重目標',recurring:'每月固定收支',card:'信用卡'};
 $('modalTitle').textContent=extra.copyDraft?'複製收支・請確認後儲存':(editing?'編輯':'新增')+titles[type];
 $('deleteEntry').hidden=!editing||type==='target';$('saveEntry').textContent='儲存紀錄';
 let html='';
 if(type==='tx'){
  const direction=record?.type||extra.defaultType||'expense';
  html=`<div class="type-chooser"><label><input type="radio" name="type" value="expense" ${direction==='expense'?'checked':''}>支出</label><label><input type="radio" name="type" value="income" ${direction==='income'?'checked':''}>收入</label></div><div class="form-grid">${field('日期','date','date',record?.date||extra.defaultDate||localDay(),'required',true)}${field('項目名稱','title','text',record?.title||'','required maxlength="80" placeholder="例如：午餐"',true)}${field('金額（NT$）','amount','number',record?String(record.amountCents/100):'','required step="0.01" min="0.01" inputmode="decimal"')}${selectField('分類','category',categoryOptions(direction,record?.category),record?.category||categoryOptions(direction)[0])}${selectField('付款方式','method',PAYMENT_METHODS,editorMethod(record,direction==='expense'&&defaultCardId()?'信用卡':'現金'),true)}${cardField(record,direction,direction==='expense'&&defaultCardId()?'信用卡':'現金')}${noteField('備註（選填）','note',record?.note||'')}</div>${extra.copyDraft?'<p class="hint">另存為今天的新收支，不複製原本的飲食、分期或固定收支關聯。請確認金額、分類與付款方式；隱藏分類請另選可用分類。</p>':''}${editing&&!record?.recurringId&&!record?.installmentId?`<button type="button" class="secondary-btn full-btn" data-copy-tx="${esc(id)}">複製這筆至今天（另存新紀錄）</button>`:''}`;
 }else if(type==='meal'||type==='favorite'){
  html=`<div class="form-grid">${type==='meal'?field('日期','date','date',record?.date||state.day,'required',true)+selectField('餐別','slot',SLOTS,record?.slot||newMealSlot||'午餐',true):selectField('預設餐別','slot',SLOTS,record?.slot||'點心',true)}${field('食物名稱','name','text',record?.name||'','required maxlength="80" placeholder="例如：拿鐵咖啡"',true)}${field('份量','portion','text',record?.portion||'','maxlength="80" placeholder="例如：中杯 1 杯"',true)}${field('熱量（kcal）','calories','number',record?.calories??'','required min="0" max="20000" step="0.01" inputmode="decimal"')}${field('蛋白質（g）','proteinG','number',record?.proteinG??'','required min="0" max="2000" step="0.01" inputmode="decimal"')}</div>`;
  html+=macroFields(record);if(record?.nutritionSource)html+=sourceDetails(record.nutritionSource);
  if(type==='meal'&&!editing)html+=linkedFields()+existingExpenseField(record?.date||state.day);
  if(type==='meal'&&editing&&record?.linkedTxId)html+=`<p class="hint">此餐點曾同步記帳。修改或刪除飲食不會變更獨立的支出紀錄；請至記帳頁核對。</p>`;
  if(type==='meal'&&!editing)html+=`<label class="check-row"><input type="checkbox" name="saveFavorite"> 同時存入常用食物，方便下次快速記錄</label>`;
 }else if(type==='weight'){
  html=`<div class="form-grid">${field('日期','date','date',record?.date||localDay(),'required',true)}${field('體重（kg）','kg','number',record?.kg??'','required min="1" max="500" step="0.01" inputmode="decimal"',true)}${field('體脂率（%，選填）','bodyFatPct','number',record?.bodyFatPct??'','min="0" max="100" step="0.01" inputmode="decimal"')}${field('BMI（選填）','bmi','number',record?.bmi??'','min="0" max="100" step="0.01" inputmode="decimal"')}${field('淨體重（kg，選填，非肌肉量）','leanBodyMassKg','number',record?.leanBodyMassKg??'','min="0" max="500" step="0.01" inputmode="decimal"')}${field('肌肉量（kg，選填）','muscleKg','number',record?.muscleKg??'','min="0" max="300" step="0.01" inputmode="decimal"')}${field('體水分（%，選填）','waterPct','number',record?.waterPct??'','min="0" max="100" step="0.01" inputmode="decimal"')}</div>`;
 }else if(type==='budget'){
  const current=record?.month||state.month;
  html=`<div class="form-grid">${field('預算月份','month','month',current,'required',true)}${selectField('預算分類','category',['全部',...categoryOptions('expense',record?.category)],record?.category||'全部',true)}${field('預算金額（NT$）','amount','number',record?String(record.amountCents/100):'','required min="0.01" step="0.01" inputmode="decimal"',true)}</div>`;
 }else if(type==='recurring'){
  const direction=record?.type||extra.defaultType||'expense';
  html=`<div class="type-chooser"><label><input type="radio" name="type" value="expense" ${direction==='expense'?'checked':''}>固定扣款</label><label><input type="radio" name="type" value="income" ${direction==='income'?'checked':''}>固定收入</label></div><div class="form-grid">${field('項目名稱','title','text',record?.title||'','required maxlength="80" placeholder="例如：薪資、房租、影音訂閱"',true)}${field('每月金額（NT$）','amount','number',record?String(record.amountCents/100):'','required min="0.01" step="0.01" inputmode="decimal"')}${selectField('分類','category',categoryOptions(direction,record?.category),record?.category||categoryOptions(direction)[0])}${field('每月幾號','day','number',record?.day??1,'required min="1" max="31" step="1" inputmode="numeric"')}${field('開始月份','startMonth','month',record?.startMonth||state.month,'required')}${field('結束月份（選填）','endMonth','month',record?.endMonth||'','')}${selectField('付款／入帳方式','method',PAYMENT_METHODS,editorMethod(record,'轉帳'),true)}${cardField(record,direction)}${selectField('到期處理方式','mode',['手動確認','到期自動入帳'],record?.mode==='auto'?'到期自動入帳':'手動確認',true)}${noteField('備註（選填）','note',record?.note||'')}</div><label class="check-row"><input type="checkbox" name="enabled" ${record?.enabled===false?'':'checked'}> 啟用這項固定收支</label><p class="hint">29～31 日遇到短月份會自動改為月底；自動入帳只在開啟 App 時執行，不代表銀行實際扣款或薪資入帳。已產生的歷史紀錄不會隨規則修改而變動。</p>`;
 }else if(type==='card'){
  html=`<div class="form-grid">${selectField('發卡銀行','bank',CARD_BANKS,record?.bank||'中信',true)}${field('卡片名稱（可自訂）','name','text',record?.name||'','required maxlength="50" placeholder="例如：中信 LINE Pay 卡"',true)}${field('末四碼（選填）','last4','text',record?.last4||'','inputmode="numeric" maxlength="4" placeholder="僅輸入末四碼"',true)}${field('每月結帳日（選填）','closeDay','number',record?.closeDay??'','min="1" max="31" step="1" inputmode="numeric"')}${field('每月繳款日（選填）','dueDay','number',record?.dueDay??'','min="1" max="31" step="1" inputmode="numeric"')}</div><p class="hint">依銀行帳單自行設定。短月份取月底；繳款日若不晚於結帳日則推到下月。已保存核對的期間不隨卡片設定改動。</p><label class="check-row"><input type="checkbox" name="enabled" ${record?.enabled===false?'':'checked'}> 啟用這張卡片</label><p class="hint">只儲存卡片暱稱及選填末四碼，請不要輸入完整卡號、有效期限或安全碼。歷史消費保留原本卡片連結。</p>`;
 }else if(type==='target'){
  $('modalTitle').textContent='設定體重目標';$('saveEntry').textContent='儲存目標';const kg=currentSettings().targetKg;
  html=`<div class="form-grid">${field('目標體重（kg）','kg','number',kg??'','required min="1" max="500" step="0.01" inputmode="decimal"',true)}${field('起始體重（選填）','startKg','number',currentSettings().startKg??'','min="1" max="500" step="0.01" inputmode="decimal"',true)}</div><p class="hint">這只是自己設定的目標，App 不會自動計算減重速度或限制熱量。</p>`;
 }
 $('modalFields').innerHTML=html;if(type==='meal'&&(editing||extra.quickFavorite))setupSavedPortion(record);if(type==='meal'&&!editing){qdSetupMealLink();if(extra.quickFavorite)state.editor.quickFavoriteSource=extra.quickFavoriteSource;}if(type==='tx')decorateTxForm();clearEditorError();if(!$('editor').open)$('editor').showModal();markEditorBaseline();
}
function openBillEditor(cardId,month){showMealForm();const c=cardFor(cardId),old=billRecord(cardId,month),cycle=old||(c&&billCycle(c,month));if(!cycle){toast('請先設定結帳日');return;}state.editor={type:'bill',id:old?.id||null,cardId,month};$('modalTitle').textContent=cardLabel(c)+' 帳單核對';$('saveEntry').textContent='儲存核對';$('deleteEntry').hidden=true;$('modalFields').innerHTML=`<p class="hint">${esc(month)} 結帳期。若銀行實際週期不同，可修改起訖日期；這不會新增支出。</p><div class="form-grid">${field('本期開始日','startDate','date',cycle.startDate,'required')}${field('本期結帳日','endDate','date',cycle.endDate,'required')}${field('帳單繳款截止日（選填）','dueDate','date',cycle.dueDate||'','',true)}${field('實際帳單金額（NT$）','actual','number',old?String(old.actualCents/100):'','required min="0" step="0.01" inputmode="decimal"',true)}${noteField('核對備註（選填）','note',old?.note||'')}${field('累計已繳金額（NT$）','paid','number',old?.paidCents!=null?String(old.paidCents/100):'','min="0" step="0.01" inputmode="decimal"',true)}${field('最近繳款日（選填）','paidDate','date',old?.paidDate||'','',true)}</div><div class="v2-chips"><button type="button" id="billUnpaidShortcut" class="secondary-btn">標記待繳</button><button type="button" id="billPaidShortcut" class="secondary-btn">全額已繳</button></div><p class="hint">累計已繳金額留空表示未知，待繳請填 0；部分繳款請填目前累計金額。繳款不會另外建立支出。</p>`;$('billUnpaidShortcut').onclick=()=>{$('f-paid').value='0';$('f-paidDate').value='';};$('billPaidShortcut').onclick=()=>{if($('f-actual').value===''){showEditorError('請先填實際帳單金額');return;}$('f-paid').value=$('f-actual').value;$('f-paidDate').value=localDay();};clearEditorError();if(!$('editor').open)$('editor').showModal();markEditorBaseline();}
function clearEditorError(){
 const el=$('editorError'),action=$('editExistingWeight');
 el.textContent='';el.hidden=true;action.hidden=true;action.dataset.existingId='';
}
function showEditorError(message,existing=null){
 // A <dialog> sits in the browser top layer: toasts outside it can be invisible on iOS.
 const el=$('editorError'),action=$('editExistingWeight');
 el.textContent=String(message||'儲存失敗，請再試一次');el.hidden=false;
 action.hidden=!existing;action.dataset.existingId=existing?.id||'';
 try{el.scrollIntoView({behavior:'auto',block:'nearest'});}catch(_){}
}
function closeEditor(){if(editorSaving&&state.editor===null)return;rememberHubEdits();persistHub();$('txHub').hidden=true;if($('editor').open)$('editor').close();state.editor=null;qdMealSlot=null;clearEditorError();restoreEditorOrigin();}
function getF(form,key){return form.elements.namedItem(key)?.value??'';}
function checked(form,key){return form.elements.namedItem(key)?.checked||false;}
async function saveEditor(e){
 e.preventDefault();const edit=state.editor;if(!edit)return;clearEditorError();const {type,id}=edit;const form=$('entryForm');const oldId=id;const now=recentTime();
 if(editorSaving)return;editorSaving=true;$('saveEntry').disabled=true;$('personalFloatSave').disabled=true;
 try{
  if(['installment','recipe','portion'].includes(type)){await saveExtraEditor(edit,form);return;}
  let store,record;
  if(type==='tx'){
   store='transactions';const direction=getF(form,'type');if(!['expense','income'].includes(direction))throw Error('收入與支出類型無效');
   record={id:oldId||idNew(),date:getF(form,'date'),type:direction,category:getF(form,'category'),title:truncate(getF(form,'title'),80),amountCents:moneyParse(getF(form,'amount')),method:getF(form,'method'),cardId:direction==='expense'&&getF(form,'method')==='信用卡'?getF(form,'cardId'):'',note:truncate(getF(form,'note')),createdAt:now,...(oldId?((state.transactions.find(x=>x.id===oldId)?.recurringId)?{recurringId:state.transactions.find(x=>x.id===oldId).recurringId,recurringMonth:state.transactions.find(x=>x.id===oldId).recurringMonth}:{}) : {})};
   if(!validDate(record.date)||!record.title||!categoryOptions(direction,state[store].find(x=>x.id===oldId&&x.type===direction)?.category).includes(record.category))throw Error('請確認日期、名稱及分類');
   if(oldId){const old=state.transactions.find(x=>x.id===oldId);for(const k of ['installmentId','installmentIndex','mealId'])if(old?.[k]!=null)record[k]=old[k];if(old?.installmentId&&(direction!=='expense'||record.method!=='信用卡'||record.cardId!==old.cardId||record.amountCents!==old.amountCents))throw Error('分期交易的金額、卡片及收支類型固定；可修改日期及備註。');}
   if(!PAYMENT_METHODS.includes(record.method))throw Error('請選擇付款方式');
   if(!validCardId(record.cardId))throw Error('選擇的信用卡不存在');
   if(record.type==='expense'&&record.method==='信用卡'&&!record.cardId&&!oldId)throw Error('請先選擇這筆消費使用的信用卡');
  }else if(type==='meal'||type==='favorite'){
   store=type==='meal'?'meals':'favorites';record={id:oldId||idNew(),name:truncate(getF(form,'name'),80),portion:truncate(getF(form,'portion'),80),calories:asNum(getF(form,'calories'),0,20000),proteinG:asNum(getF(form,'proteinG'),0,2000),createdAt:now};
   if(!record.name)throw Error('請輸入食物名稱');Object.assign(record,readMacros(k=>getF(form,k)));if(hubActive&&record.carbG!=null&&record.sugarG!=null&&record.sugarG>record.carbG+.1)throw Error('糖量高於總碳水，請核對或將未知選填欄位留空');if(type==='meal'&&oldId){const old=state.meals.find(x=>x.id===oldId);if(old?.linkedTxId)record.linkedTxId=old.linkedTxId;}
   if(type==='meal'){record.portionBasis=edit.savedPortion?finishSavedPortion(edit.savedPortion,record):basisForNewMeal(record,hubActive,record.portion===edit.copyBasisPortion?edit.copyBasis:null);}
   if(hubActive)record.nutritionSource=sourceForItem(hubActive,record);else if(state[store].find(x=>x.id===oldId)?.nutritionSource){const before=state[store].find(x=>x.id===oldId);record.nutritionSource=edit.savedPortion&&edit.savedPortion.applied&&record.portion===edit.savedPortion.expectedPortion&&record.name===edit.savedPortion.name&&samePortionResult(record,edit.savedPortion.basis,edit.savedPortion.factor)?sourceForScaledMeal(before,record,edit.savedPortion):sourceForExisting(before,record);}else if(edit.quickFavoriteSource?.nutritionSource){const before=edit.quickFavoriteSource,ctx=edit.savedPortion;const exact=ctx&&record.portion===ctx.expectedPortion&&record.name===ctx.name&&samePortionResult(record,ctx.basis,ctx.factor);record.nutritionSource=exact?sourceForScaledMeal(before,record,ctx):sourceForExisting(before,record);if(exact)record.nutritionSource.factor=(before.nutritionSource.factor||1)*ctx.factor;}else if(edit.sourceMeta)record.nutritionSource=cleanNutritionSource(edit.sourceMeta);record.slot=getF(form,'slot');if(!SLOTS.includes(record.slot))throw Error('請選擇有效餐別');if(type==='meal'){record.date=getF(form,'date');if(!validDate(record.date))throw Error('請選擇有效日期');}
  }else if(type==='weight'){
   store='weights';record={id:oldId||idNew(),date:getF(form,'date'),kg:asNum(getF(form,'kg'),1,500),createdAt:now};if(state.weights.find(x=>x.id===oldId)?.source==='fitdays-import'&&state.weights.find(x=>x.id===oldId)?.kg===record.kg)record.source='fitdays-import';for(const [name,max] of Object.entries({bodyFatPct:100,bmi:100,leanBodyMassKg:500,muscleKg:300,waterPct:100})){const v=getF(form,name);if(v!=='')record[name]=asNum(v,0,max);}
   if(!validDate(record.date))throw Error('日期格式錯誤');
   if(state.weights.some(w=>w.date===record.date&&w.id!==oldId))throw Error('這一天已有體重紀錄，請編輯原紀錄');
  }else if(type==='budget'){
   store='budgets';const month=getF(form,'month'),category=getF(form,'category');
   if(!validMonth(month)||!['全部',...categoryOptions('expense',state.budgets.find(x=>x.id===oldId)?.category)].includes(category))throw Error('預算月份或分類錯誤');
   record={id:`${month}|${category}`,month,category,amountCents:moneyParse(getF(form,'amount'))};
   if(oldId&&oldId!==record.id&&state.budgets.some(b=>b.id===record.id))throw Error('新的月份與分類已有預算，請編輯現有預算');
  }else if(type==='recurring'){
   store='recurring';const direction=getF(form,'type'),month=getF(form,'startMonth'),end=getF(form,'endMonth'),day=Number(getF(form,'day'));
   if(!['expense','income'].includes(direction))throw Error('收支類型錯誤');
   if(!validMonth(month)||(end&&(!validMonth(end)||end<month)))throw Error('請確認開始／結束月份');
   if(!Number.isInteger(day)||day<1||day>31)throw Error('每月日期須為 1～31');
   const mode=getF(form,'mode')==='到期自動入帳'?'auto':'confirm';
   record={id:oldId||idNew(),type:direction,category:getF(form,'category'),title:truncate(getF(form,'title'),80),amountCents:moneyParse(getF(form,'amount')),day,startMonth:month,endMonth:end||'',method:getF(form,'method'),cardId:direction==='expense'&&getF(form,'method')==='信用卡'?getF(form,'cardId'):'',note:truncate(getF(form,'note')),mode,enabled:checked(form,'enabled'),createdAt:state.recurring.find(x=>x.id===oldId)?.createdAt||now};
   if(!record.title||!categoryOptions(direction,state[store].find(x=>x.id===oldId&&x.type===direction)?.category).includes(record.category))throw Error('名稱或分類不正確');
   if(!validCardId(record.cardId))throw Error('選擇的信用卡不存在');
   if(direction==='expense'&&record.method==='信用卡'&&!record.cardId&&!oldId)throw Error('固定信用卡扣款需指定一張卡片');
  }else if(type==='card'){
   store='cards';const bank=getF(form,'bank'),last4=getF(form,'last4').trim(),name=truncate(getF(form,'name'),50);
   if(!CARD_BANKS.includes(bank)||!name)throw Error('請填寫銀行與卡片名稱');
   if(last4&&!/^\d{4}$/.test(last4))throw Error('末四碼若有填寫，請輸入四位數字');
   const closeDay=optionalDay(getF(form,'closeDay')),dueDay=optionalDay(getF(form,'dueDay'));if(dueDay&&!closeDay)throw Error('請先設定結帳日');
   record={id:oldId||idNew(),bank,name,last4,closeDay,dueDay,enabled:checked(form,'enabled'),createdAt:state.cards.find(x=>x.id===oldId)?.createdAt||now};
  }else if(type==='bill'){
   store='billChecks';const {cardId,month}=state.editor;const card=cardFor(cardId),old=billRecord(cardId,month),cycle=old||billCycle(card,month);if(!cycle)throw Error('請先設定結帳日');const startDate=getF(form,'startDate'),endDate=getF(form,'endDate'),dueDate=getF(form,'dueDate');if(!validDate(startDate)||!validDate(endDate)||startDate>endDate||!endDate.startsWith(month+'-')||(dueDate&&(!validDate(dueDate)||dueDate<=endDate)))throw Error('請確認帳單期間及繳款日期');record={id:billId(cardId,month),cardId,month,startDate,endDate,dueDate,actualCents:moneyParse(getF(form,'actual'),true),...paymentFields(getF(form,'paid'),getF(form,'paidDate')),note:truncate(getF(form,'note')),createdAt:old?.createdAt||now};
  }else if(type==='target'){
   await saveSettings({targetKg:asNum(getF(form,'kg'),1,500),startKg:getF(form,'startKg')===''?null:asNum(getF(form,'startKg'),1,500)});closeEditor();toast('已更新目標體重');return;
  }else return;
  if(type==='meal'&&!oldId&&duplicateMeal(record)&&!confirm('同日已有相似飲食紀錄，確定另存一筆？'))return;
  if(type==='tx'&&!oldId&&state.transactions.some(t=>t.date===record.date&&t.title===record.title&&t.amountCents===record.amountCents&&t.type===record.type)&&!confirm('同日已有相同名稱與金額的紀錄，確定另存？'))return;
  if(type==='meal'&&!oldId){const writes=[['meals',record]];const linked=getF(form,'existingExpense');if(linked){if(checked(form,'linkExpense'))throw Error('請選擇既有支出或新增支出其中一種');if(!state.transactions.some(t=>t.id===linked&&t.type==='expense'&&t.date===record.date))throw Error('既有支出與飲食日期不符，請重新選擇');record.linkedTxId=linked;}if(checked(form,'linkExpense')){const tx=mealExpense(record,form);if(state.transactions.some(t=>t.date===tx.date&&t.amountCents===tx.amountCents&&t.type==='expense')&&!confirm('同日已有相同金額支出，確定另建一筆？'))return;record.linkedTxId=tx.id;writes.push(['transactions',tx]);}if(checked(form,'saveFavorite')&&(!state.favorites.some(x=>similarFood(x.name,record.name))||confirm('已有相似常用食物，仍要另外建立一筆常用食物？'))){const {date,linkedTxId,portionBasis,...fav}=record;writes.push(['favorites',{...fav,id:idNew()}]);}await SlowDB.putMany(writes);}else await SlowDB.put(store,record);
  if(type==='budget'&&oldId&&oldId!==record.id)await SlowDB.del('budgets',oldId);
  const nextHub=type==='meal'&&completeHubItem();closeEditor();if(type==='recurring')await runAutoRecurring();await refresh();toast('已儲存 ✓');if(nextHub)openMealHub();
 }catch(err){
  const existing=type==='weight'?state.weights.find(w=>w.date===getF(form,'date')&&w.id!==oldId):null;
  showEditorError(err.message||'儲存失敗，請再試一次',existing);
 }finally{editorSaving=false;$('saveEntry').disabled=false;$('personalFloatSave').disabled=false;}
}
async function deleteEditor(){const edit=state.editor;if(!edit?.id||editorSaving)return;if(['installment','recipe'].includes(edit.type)){await deleteExtraEditor(edit);return;}const store={tx:'transactions',meal:'meals',weight:'weights',favorite:'favorites',budget:'budgets',recurring:'recurring',card:'cards'}[edit.type];if(!store)return;if(store==='cards'&&(state.transactions.some(t=>t.cardId===edit.id)||state.recurring.some(r=>r.cardId===edit.id)||state.billChecks.some(r=>r.cardId===edit.id)||state.installments.some(r=>r.cardId===edit.id))){toast('這張卡仍有交易或固定扣款，請改成停用，保留歷史統計');return;}if(!confirm(edit.type==='meal'&&state.meals.find(m=>m.id===edit.id)?.linkedTxId?'刪除飲食紀錄？已連結的支出會保留，請另外管理。':'確定要刪除這筆紀錄嗎？刪除後無法復原。'))return;try{await SlowDB.del(store,edit.id);closeEditor();await refresh();toast('已刪除紀錄');}catch(err){toast('刪除失敗：'+err.message);}}
function quickFavorite(id){const fav=state.favorites.find(x=>x.id===id);if(!fav)return;try{const basis=makePortionBasis(fav),slot=qdNewSlot(),draft={name:fav.name,portion:basis.portion,...portionResult(basis,1),portionBasis:basis,slot,date:state.day,...(fav.nutritionSource?{nutritionSource:cleanNutritionSource(fav.nutritionSource)}:{})};openEditor('meal',null,{aiDraft:draft,quickFavorite:true,quickFavoriteSource:fav});}catch(e){toast(e.message);}}
function csvValue(v){let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
async function downloadFile(name,body,type){
 const blob=new Blob([body],{type});
 // iOS Home Screen PWA: the native share sheet provides an explicit 'Save to Files' route.
 const installed=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 if(installed&&typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&typeof File!=='undefined'){
  const f=new File([blob],name,{type});
  if(navigator.canShare({files:[f]})){await navigator.share({files:[f],title:name});return;}
 }
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
/* __PURE_START__ */
const BACKUP_REMINDER_DEFAULT_DAYS = 7;
const BACKUP_REMINDER_OPTIONS = [3, 7, 14, 30];
const BACKUP_SNOOZE_DAYS = 3;

// 距上次備份經過了幾天（以 24 小時計）。時間無效或從未備份 → null。
function backupDaysSince(at) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

// 備份當下的內容摘要：各資料夾筆數與總數。寫入 settings.lastBackupSummary。
function backupSummary(at = recentTime(), data = state) {
  const counts = {};
  let total = 0;
  for (const s of STORE_NAMES) {
    if (s === 'settings') continue;
    counts[s] = data[s].length;
    total += counts[s];
  }
  return { at, total, counts, fingerprints: backupFingerprints(data) };
}

// 上次備份之後新增了幾筆紀錄（用 createdAt 判斷；沒有 createdAt 的不計）。
function countRecordsSince(at) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return 0;
  let n = 0;
  for (const s of STORE_NAMES) {
    if (s === 'settings') continue;
    for (const r of state[s]) {
      const c = Date.parse(r.createdAt);
      if (Number.isFinite(c) && c > t) n++;
    }
  }
  return n;
}

// 提醒間隔（天）：只接受 3 / 7 / 14 / 30，其他一律回預設 7 天。
function validBackupDays(v) {
  const n = Number(v);
  return BACKUP_REMINDER_OPTIONS.includes(n) ? n : BACKUP_REMINDER_DEFAULT_DAYS;
}

// 稍後提醒的日期：只接受 YYYY-MM-DD，其他一律回 null。
function validBackupSnooze(v) {
  return typeof v === 'string' && validDate(v) ? v : null;
}

// 備份摘要：格式不對就回 null，顯示時會提示重新備份。
function validBackupSummary(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const total = Number(v.total);
  if (!Number.isSafeInteger(total) || total < 0) return null;
  const counts = {};
  if (v.counts && typeof v.counts === 'object') {
    for (const k of STORE_NAMES.filter(k => k !== 'settings')) {
      const n = Number(v.counts[k]);
      if (Number.isSafeInteger(n) && n >= 0) counts[k] = n;
    }
  }
  const fingerprints = {};
  for (const k of STORE_NAMES) {
    const x = v.fingerprints?.[k];
    if (typeof x === 'string' && /^[0-9a-f]{8}:[0-9a-f]{8}$/.test(x)) fingerprints[k] = x;
  }
  return { at: typeof v.at === 'string' ? v.at.slice(0, 40) : null, total, counts, fingerprints };
}

// 目前的備份狀態。level：never（從未備份）/ snoozed（稍後提醒中）/
// overdue（已超過間隔）/ soon（快到期，間隔前 2 天）/ ok（良好）。
// 注意：從未備份時不能用「稍後提醒」帶過，一定會顯示。
function backupStatus() {
  const s = currentSettings();
  const days = validBackupDays(s.backupReminderDays);
  const since = backupDaysSince(s.lastBackupAt);
  if (since === null) return { level: 'never', days, since: null, snoozed: false, newCount: null };
  const snoozedUntil = validBackupSnooze(s.backupSnoozedUntil);
  const snoozed = !!(snoozedUntil && localDay() < snoozedUntil);
  const newCount = countRecordsSince(s.lastBackupAt);
  if (snoozed) return { level: 'snoozed', days, since, snoozed, newCount };
  if (since >= days) return { level: 'overdue', days, since, snoozed, newCount };
  if (since >= days - 2) return { level: 'soon', days, since, snoozed, newCount };
  return { level: 'ok', days, since, snoozed, newCount };
}
/* __PURE_END__ */

// ---- 顯示文字 -------------------------------------------------------

function backupStatusText(st) {
  const s = currentSettings();
  const lastStr = s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleString('zh-TW') : '';
  const newPart = st.newCount ? `上次備份後新增了 ${st.newCount} 筆紀錄。` : '';
  if (st.level === 'never') return '尚無備份匯出紀錄。資料只存在這台裝置，建議立即匯出並確認存入私人檔案。';
  if (st.level === 'snoozed') return `已設定稍後提醒，${s.backupSnoozedUntil} 前不會再提醒。上次匯出：${lastStr}。`;
  if (st.level === 'overdue') return `已經 ${st.since} 天沒有匯出備份了。上次匯出：${lastStr}。${newPart}`;
  if (st.level === 'soon') return `上次匯出是 ${st.since} 天前，再 ${st.days - st.since} 天就滿 ${st.days} 天了。${newPart}`;
  return `尚未到提醒期限。上次匯出：${lastStr}（${st.since} 天前）。${newPart}`;
}

function backupSummaryText() {
  const s = currentSettings().lastBackupSummary;
  if (!s) return '上次備份的內容明細不明（舊版備份），建議重新備份一次。';
  const parts = Object.keys(s.counts || {}).filter((k) => (s.counts[k] || 0) > 0 && DATASETS[k]).map((k) => `${DATASETS[k]} ${s.counts[k]} 筆`);
  return `上次備份共 ${s.total} 筆：${parts.length ? parts.join('、') : '無紀錄'}。`;
}

function backupLevelLabel(st) {
  return { never: '尚未備份', overdue: '該備份了', soon: '快到期', snoozed: '稍後提醒', ok: '未到提醒期限' }[st.level];
}

function backupLevelClass(st) {
  return st.level === 'ok' ? 'pill-good' : 'pill-warning';
}

// ---- 操作 -----------------------------------------------------------

async function snoozeBackupReminder() {
  if (backupStatus().level === 'never') return;
  try {
    await saveSettings({ backupSnoozedUntil: addDays(localDay(), BACKUP_SNOOZE_DAYS) });
    toast(`已設定 ${BACKUP_SNOOZE_DAYS} 天後再提醒備份`);
  } catch (err) { toast('提醒設定失敗：'+err.message); }
}

// ---- 設定頁的提醒卡片 ------------------------------------------------
// 掛在既有的 #lastBackup 文字下方，不用改 index.html。
// renderSettings() 每次執行都會更新內容；卡片本身只建立一次。

function renderBackupReminder() {
  const st = backupStatus();
  const anchor = $('lastBackup');
  if (!anchor || !anchor.parentNode) return;
  let card = $('backupReminderCard');
  if (!card) {
    card = document.createElement('div');
    card.id = 'backupReminderCard';
    card.className = 'backup-management';
    anchor.parentNode.insertBefore(card, anchor.nextSibling);
    card.addEventListener('click', (e) => {
      if (e.target.id === 'backupNowBtn') backupJson();
      if (e.target.id === 'backupSnoozeBtn') snoozeBackupReminder();
    });
    card.addEventListener('change', (e) => {
      if (e.target.id === 'backupInterval') {
        saveSettings({ backupReminderDays: validBackupDays(e.target.value) }).then(()=>toast('已更新備份提醒頻率')).catch(err=>toast('提醒設定失敗：'+err.message));
      }
    });
  }
  const s = currentSettings();
  const options = BACKUP_REMINDER_OPTIONS.map((d) => `<option value="${d}" ${validBackupDays(s.backupReminderDays) === d ? 'selected' : ''}>${d} 天</option>`).join('');
  const intervalOpen=card.querySelector("#backupIntervalFold")?.open; const summaryOpen=card.querySelector("#backupSummaryFold")?.open;
  card.innerHTML = `
    <div class="row-split"><strong>備份狀態</strong><span class="${backupLevelClass(st)}">${esc(backupLevelLabel(st))}</span></div>
    <p class="hint">${esc(backupStatusText(st))}</p>
    <details id="backupSummaryFold" class="compact-tools" ${summaryOpen?'open':''}><summary>${s.lastBackupSummary?`上次備份 ${esc(s.lastBackupSummary.total)} 筆`:'上次備份明細'}</summary><p class="hint">${esc(backupSummaryText())}</p></details>
    <p class="tiny" id="backupVerifiedStatus">${esc(backupVerifiedText(s))}</p>
    <p class="hint" id="backupChanges">${esc(backupChangesText())}</p>
    <div class="button-pair">
      <button type="button" class="primary-btn" id="backupNowBtn">立即備份 JSON</button>
      ${st.level==='never'||st.level==='ok'?'':`<button type="button" class="secondary-btn" id="backupSnoozeBtn">稍後提醒（${BACKUP_SNOOZE_DAYS} 天後）</button>`}
    </div>
    <details id="backupIntervalFold" class="compact-tools" ${intervalOpen?'open':''}><summary>備份提醒頻率</summary><label class="field-label" for="backupInterval">每幾天提醒一次</label>
    <select id="backupInterval" class="select-input">${options}</select>
    <p class="tiny">提醒只在這台裝置上運作，不會上傳任何資料。匯出完成後會自動清除「稍後提醒」，仍請確認檔案實際保存。</p></details>`;
}

// ---- 首頁的提醒橫幅 ----------------------------------------------------
// 掛在既有的 #homeRecurringAlert 下方，不用改 index.html。
// 只有「從未備份 / 已過期 / 快到期」時顯示；良好或稍後提醒中不打擾。

function renderBackupBanner() {
  const st = backupStatus(), settings=currentSettings();
  const show = st.level === 'never' || st.level === 'overdue' || st.level === 'soon';
  const anchor = $('homeInjectionAlert');
  if (!anchor) return;
  let bar = $('homeBackupAlert');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'homeBackupAlert';
    anchor.insertAdjacentElement('afterend', bar);
    bar.addEventListener('click', (e) => {
      if (e.target.closest('[data-backup-now]')) backupJson();
      if (e.target.closest('[data-backup-snooze]')) snoozeBackupReminder();
      if (e.target.closest('[data-backup-settings]')) navTo('settings');
    });
  }
  bar.hidden = false;
  if (!show) {
    const baseline=validBackupSummary(settings.lastBackupSummary)?.fingerprints;
    const comparable=baseline&&STORE_NAMES.every(s=>typeof baseline[s]==='string');
    const now=comparable?backupFingerprints(state):null;
    const changed=comparable&&STORE_NAMES.some(s=>baseline[s]!==now[s]);
    const last=backupDaysSince(settings.lastBackupAt)!==null?new Date(settings.lastBackupAt).toLocaleDateString('zh-TW',{month:'numeric',day:'numeric'}):'—';
    const text=st.level==='snoozed'?`備份｜${settings.backupSnoozedUntil} 再提醒`:changed?`備份｜有未備份變動・上次 ${last}`:comparable?`備份｜上次匯出 ${last}・無變動`:`備份｜上次匯出 ${last}・待建立比較摘要`;
    bar.className='backup-banner backup-compact'+(changed||!comparable?' backup-attention':'');
    bar.innerHTML=`<button type="button" class="backup-compact-button" data-backup-settings><span>${esc(text)}</span><span aria-hidden="true">→</span></button>`;
    return;
  }
  bar.className='backup-banner';
  bar.innerHTML = `
    <strong>✦ ${esc(backupLevelLabel(st))}：</strong>${esc(backupStatusText(st))}
    <span class="backup-actions">
      <button type="button" class="primary-btn" data-backup-now>立即備份</button>
      ${st.level==='never'?'':'<button type="button" class="secondary-btn" data-backup-snooze>稍後提醒</button>'}
      <button type="button" class="text-button" data-backup-settings>去設定 →</button>
    </span>`;
}

// Local comparison only. Not encryption or a cryptographic authenticity guarantee.
function backupCanonical(v){
 if(v===null||typeof v!=='object')return JSON.stringify(v)??'null';
 if(Array.isArray(v))return '['+v.map(backupCanonical).join(',')+']';
 return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+backupCanonical(v[k])).join(',')+'}';
}
function backupFingerprint(rows){
 const str=backupCanonical([...rows].sort((a,b)=>String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0));
 let x=2166136261,y=0x9e3779b9;
 for(let i=0;i<str.length;i++){const c=str.charCodeAt(i);x=Math.imul(x^c,16777619);y=Math.imul(y^c,2246822519);}
 return (x>>>0).toString(16).padStart(8,'0')+':'+(y>>>0).toString(16).padStart(8,'0');
}
function backupFingerprintRows(store,rows){
 if(store==='settings')return rows.map(r=>({id:r.id,targetKg:r.targetKg??null,cardSetupDone:r.cardSetupDone===true,categoryPrefs:cleanCategoryPrefs(r.categoryPrefs),injectionReminder:validateInjectionReminder(r.injectionReminder),backupReminderDays:validBackupDays(r.backupReminderDays),...(cleanFavoritePins(r.favoritePins).length?{favoritePins:cleanFavoritePins(r.favoritePins)}:{}),...(r.personal?{personal:cleanPersonal(r.personal)}:{}),...(Number.isFinite(r.startKg)?{startKg:r.startKg}:{}),...(r.fitdaysLastAt?{fitdaysLastAt:r.fitdaysLastAt}:{}),...(cleanNoSpendDates(r.noSpendDates).length?{noSpendDates:cleanNoSpendDates(r.noSpendDates)}:{})}));
 // Existing restore validation normalizes optional fields. Missing createdAt is kept deterministic.
 return rows.map(r=>{try{const n=validateRecord(store,{...r,createdAt:r.createdAt||'1970-01-01T00:00:00.000Z'});if(store==='weights')delete n.source;return n;}catch(_){return r;}});
}
function backupFingerprints(data){const result={};for(const s of STORE_NAMES)result[s]=backupFingerprint(backupFingerprintRows(s,data[s]||[]));return result;}
function backupChangesText(){
 const baseline=validBackupSummary(currentSettings().lastBackupSummary)?.fingerprints;
 if(!baseline||!STORE_NAMES.every(s=>typeof baseline[s]==='string'))return '尚無完整變動比較基準；下次匯出後會檢查新增、修改與刪除。';
 const now=backupFingerprints(state),changed=STORE_NAMES.filter(s=>baseline[s]!==now[s]);
 return changed.length?'有未備份的資料變動：'+changed.map(s=>DATASETS[s]||'設定').join('、')+'。':'與上次匯出內容相比，未偵測到資料變動。';
}
let backupBusy=false,storageCheckToken=0;
async function renderStorageProtection(){
 const el=$('storageProtectionStatus');if(!el)return;
 const token=++storageCheckToken;
 if(!navigator.storage||typeof navigator.storage.persisted!=='function'){el.textContent='此瀏覽器不支援查詢持久儲存。請維持定期備份。';$('requestStorageProtection').disabled=true;return;}
 try{const yes=await navigator.storage.persisted();if(token!==storageCheckToken)return;el.textContent=yes?'已取得持久儲存保護，可降低自動回收風險；仍需定期備份。':'尚未取得持久儲存保護。可嘗試申請，是否核准由瀏覽器決定。';$('requestStorageProtection').disabled=yes||typeof navigator.storage.persist!=='function';}
 catch(_){if(token===storageCheckToken){el.textContent='目前無法確認儲存保護狀態；請定期備份。';$('requestStorageProtection').disabled=true;}}
}
async function requestStorageProtection(){
 try{if(typeof navigator.storage?.persist!=='function')throw Error('此瀏覽器不支援申請');const yes=await navigator.storage.persist();toast(yes?'已取得持久儲存保護':'瀏覽器未核准持久儲存；請定期備份');}catch(err){toast('儲存保護申請未完成：'+err.message);}finally{await renderStorageProtection();}
}
function backupFileReport(payload,clean){
 const rows=STORE_NAMES.filter(s=>s!=='settings'),total=rows.reduce((n,s)=>n+clean[s].length,0),counts=rows.map(s=>`${DATASETS[s]} ${clean[s].length} 筆`).join('、');
 const summary=validBackupSummary(clean.settings.find(r=>r.id==='main')?.lastBackupSummary);
 const full=summary&&STORE_NAMES.every(s=>typeof summary.fingerprints[s]==='string');
 let integrity='舊版或沒有完整比較摘要；已通過既有還原格式驗證。';
 if(full){const current=backupFingerprints(clean),match=STORE_NAMES.every(s=>current[s]===summary.fingerprints[s])&&summary.total===total&&rows.every(s=>summary.counts[s]===clean[s].length);integrity=match?'內容比較摘要吻合。':'內容比較摘要有出入；建議核對原始檔或重新匯出（舊版轉換也可能造成差異）。';}
 return {total,counts,integrity,verified:!full||integrity==='內容比較摘要吻合。',checkKind:full?'fingerprint':'format',exportedAt:typeof payload.exportedAt==='string'&&Number.isFinite(Date.parse(payload.exportedAt))?new Date(payload.exportedAt).toLocaleString('zh-TW'):'未提供'};
}
async function inspectBackupFile(file){
 const result=$('backupCheckResult');if(!file)return;
 result.textContent='正在本機檢查…';result.hidden=false;
 try{const {payload,clean}=await readBackupJson(file),report=backupFileReport(payload,clean);result.textContent=`格式檢查通過（未還原任何資料）\n檔案：${file.name}\n匯出時間：${report.exportedAt}\n共 ${report.total} 筆（不含設定）\n${report.counts}\n${report.integrity}\n此檢查不代表檔案可永久保存，也不驗證來源真偽。`;if(report.verified){const lastBackupCheck={checkedAt:recentTime(),kind:report.checkKind,exportedAt:typeof payload.exportedAt==='string'?payload.exportedAt:'',file:truncate(file.name,160)};try{await saveSettings({lastBackupCheck});}catch(_){result.textContent+='\n檢查成功，但無法保存檢查時間。';}}}
 catch(err){result.textContent='備份檢查未通過：'+err.message+'。目前本機資料未變更。';}
}
async function backupJson(){
 if(backupBusy)return;backupBusy=true;
 try{
  const at=recentTime(),payload={app:'slowday',version:1,exportedAt:at,data:{}};
  for(const s of STORE_NAMES)payload.data[s]=state[s];
  const settings={...currentSettings(),id:'main',backupReminderDays:validBackupDays(currentSettings().backupReminderDays),lastBackupAt:at,backupSnoozedUntil:null};
  payload.data.settings=[settings];
  const summary=backupSummary(at,payload.data);settings.lastBackupSummary=summary;
  const body=JSON.stringify(payload,null,2);
  await downloadFile(`KIROKU_完整備份_${localDay()}.json`,body,'application/json;charset=utf-8');
  await saveSettings({lastBackupAt:at,backupReminderDays:validBackupDays(currentSettings().backupReminderDays),backupSnoozedUntil:null,lastBackupSummary:summary});
  toast('JSON 已匯出，請確認已存入「檔案」');
 }catch(err){toast(err.name==='AbortError'?'已取消分享，未完成備份':'備份失敗：'+err.message);}finally{backupBusy=false;}
}
async function exportCsv(){try{
 const type=$('csvType').value;if(!CSV_COLS[type])throw Error('資料種類不正確');
 const rows=state[type].map(r=>Object.fromEntries(CSV_COLS[type].map(k=>[k,k==='amountTWD'?String(r.amountCents/100):r[k]??''])));
 const csv='\ufeff'+CSV_COLS[type].join(',')+'\r\n'+rows.map(row=>CSV_COLS[type].map(key=>csvValue(row[key])).join(',')).join('\r\n')+'\r\n';
 await downloadFile(`KIROKU_${DATASETS[type]}_${localDay()}.csv`,csv,'text/csv;charset=utf-8');toast(`已匯出 ${DATASETS[type]} CSV（${rows.length} 筆）`);
 }catch(err){toast(err.name==='AbortError'?'已取消分享，未完成匯出':'CSV 匯出失敗：'+err.message);}}
function parseCSV(src){
 let s=String(src).replace(/^\ufeff/,'');const rows=[];let row=[],cell='',quotes=false;
 for(let i=0;i<s.length;i++){const ch=s[i];if(quotes){if(ch==='"'&&s[i+1]==='"'){cell+='"';i++;}else if(ch==='"')quotes=false;else cell+=ch;}
 else if(ch==='"'){if(cell.length)throw Error('CSV 引號格式不正確');quotes=true;}
 else if(ch===','){row.push(cell);cell='';}
 else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&s[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v!==''))rows.push(row);row=[];cell='';}
 else cell+=ch;}
 if(quotes)throw Error('CSV 引號沒有正確結束');row.push(cell);if(row.some(v=>v!==''))rows.push(row);
 if(!rows.length)throw Error('CSV 是空白的');const heads=rows.shift();if(new Set(heads).size!==heads.length)throw Error('CSV 欄位名稱重複');
 return {heads,rows:rows.map((values,i)=>{if(values.length!==heads.length)throw Error(`CSV 第 ${i+2} 行欄位數不正確`);return Object.fromEntries(heads.map((h,j)=>[h,values[j]]));})};
}
function csvText(s){const v=String(s??'');return /^'[=+\-@]/.test(v)?v.slice(1):v;}
function validateRecord(store,r,fromCSV=false){
 if(!r||typeof r!=='object'||Array.isArray(r))throw Error('紀錄格式錯誤');
 const id=truncate(r.id,store==='billChecks'?136:128);if(!id)throw Error('紀錄 ID 不得空白');
 const createdAt=truncate(r.createdAt||recentTime(),40);const tm={id,createdAt};
 if(store==='transactions'){
  const type=r.type;if(!['expense','income'].includes(type))throw Error('收支類型不正確');const category=fromCSV?csvText(r.category):r.category;
  if(!validDate(r.date)||!validCategoryName(category))throw Error('收支日期或分類不正確');
  const title=truncate(csvText(r.title),80);if(!title)throw Error('收支項目名稱不得為空白');
  const amountCents=fromCSV?moneyParse(r.amountTWD):Number(r.amountCents);
  if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>99999999999)throw Error('收支金額無效');
  const rec= r.recurringId?{recurringId:truncate(r.recurringId,128),recurringMonth:validMonth(r.recurringMonth)?r.recurringMonth:r.date.slice(0,7)}:{};
  const linkage={};if(r.installmentId){linkage.installmentId=truncate(r.installmentId,128);const ix=Number(r.installmentIndex);if(!Number.isInteger(ix)||ix<0||ix>=120||id!==installmentTxId(linkage.installmentId,ix))throw Error('分期連結無效');linkage.installmentIndex=ix;}if(r.mealId)linkage.mealId=truncate(r.mealId,128);return {...tm,...rec,...linkage,date:r.date,type,category,title,amountCents,method:truncate(csvText(r.method),40),cardId:truncate(csvText(r.cardId),128),note:truncate(csvText(r.note),300)};
 }
 if(store==='meals'||store==='favorites'){
  const name=truncate(csvText(r.name),80);if(!name)throw Error('食物名稱不得為空');
  const ret={...tm,name,portion:truncate(csvText(r.portion),80),calories:asNum(r.calories,0,20000),proteinG:asNum(r.proteinG,0,2000)};
  Object.assign(ret,readMacros(k=>r[k]));if(r.nutritionSource)ret.nutritionSource=cleanNutritionSource(r.nutritionSource);if(store==='meals'){if(!validDate(r.date)||!SLOTS.includes(r.slot))throw Error('飲食日期或餐別無效');ret.date=r.date;ret.slot=r.slot;if(r.linkedTxId)ret.linkedTxId=truncate(r.linkedTxId,128);if(r.portionBasis!=null){const b=cleanPortionBasis(r.portionBasis);if(!samePortionResult(ret,b,b.factor)){if(!fromCSV)throw Error('飲食份量基準與營養數值不一致');ret.portionBasis=makePortionBasis(ret);}else ret.portionBasis=b;}}else if(r.slot){if(!SLOTS.includes(r.slot))throw Error('常用食物餐別無效');ret.slot=r.slot;}return ret;
 }
 if(store==='weights'){
  if(!validDate(r.date))throw Error('體重日期格式不正確');const weight={...tm,date:r.date,kg:asNum(r.kg,1,500)};for(const [name,max] of Object.entries({bodyFatPct:100,bmi:100,leanBodyMassKg:500,muscleKg:300,waterPct:100})){if(r[name]!==undefined&&r[name]!==null&&r[name]!=='')weight[name]=asNum(r[name],0,max);}if(r.source==='fitdays-import')weight.source='fitdays-import';return weight;
 }
 if(store==='budgets'){
  const category=fromCSV?csvText(r.category):r.category;
  if(!validMonth(r.month)||!(category==='全部'||validCategoryName(category)))throw Error('預算月份或分類無效');
  const amountCents=fromCSV?moneyParse(r.amountTWD):Number(r.amountCents);
  if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>99999999999)throw Error('預算金額無效');
  return {id:`${r.month}|${category}`,month:r.month,category,amountCents};
 }
 if(store==='recurring'){
  const type=r.type,category=fromCSV?csvText(r.category):r.category,day=Number(r.day),startMonth=r.startMonth,endMonth=r.endMonth||'';
  const amountCents=fromCSV?moneyParse(r.amountTWD):Number(r.amountCents);
  if(!['expense','income'].includes(type)||!validCategoryName(category))throw Error('固定收支分類無效');
  if(!validMonth(startMonth)||(endMonth&&(!validMonth(endMonth)||endMonth<startMonth)))throw Error('固定收支月份無效');
  if(!Number.isInteger(day)||day<1||day>31)throw Error('固定收支日期須為 1～31');
  if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>99999999999)throw Error('固定收支金額錯誤');
  if(!['auto','confirm'].includes(r.mode))throw Error('固定收支模式錯誤');
  const enabled=r.enabled===true||r.enabled==='true';
  const title=truncate(csvText(r.title),80);if(!title)throw Error('固定收支名稱不得空白');
  return {...tm,type,category,title,amountCents,day,startMonth,endMonth,method:truncate(csvText(r.method),40),cardId:truncate(csvText(r.cardId),128),note:truncate(csvText(r.note),300),mode:r.mode,enabled};
 }
 if(store==='recurringHistory'){
  if(!validMonth(r.month)||!['posted','skipped'].includes(r.status))throw Error('固定收支狀態格式錯誤');
  const recurringId=truncate(r.recurringId,128);
  if(!recurringId||r.id!==`${recurringId}|${r.month}`)throw Error('固定收支狀態 ID 無效');
  return {...tm,recurringId,month:r.month,status:r.status,txId:r.txId?truncate(r.txId,128):null};
 }
 if(store==='cards'){
  const bank=csvText(r.bank),name=truncate(csvText(r.name),50),last4=truncate(r.last4||'',4);
  if(!CARD_BANKS.includes(bank)||!name||!!last4&&!/^\d{4}$/.test(last4))throw Error('信用卡資訊格式錯誤');
  const closeDay=optionalDay(r.closeDay),dueDay=optionalDay(r.dueDay);if(dueDay&&!closeDay)throw Error('請先設定結帳日');return {...tm,bank,name,last4,closeDay,dueDay,enabled:r.enabled===true||r.enabled==='true'};
 }
 if(store==='billChecks'){const cardId=truncate(r.cardId,128),month=r.month,startDate=r.startDate,endDate=r.endDate,dueDate=r.dueDate||'',actualCents=Number(r.actualCents);if(!cardId||id!==billId(cardId,month)||!validMonth(month)||!validDate(startDate)||!validDate(endDate)||startDate>endDate||!endDate.startsWith(month+'-')||(dueDate&&(!validDate(dueDate)||dueDate<=endDate))||r.actualCents===''||r.actualCents==null||!Number.isSafeInteger(actualCents)||actualCents<0||actualCents>99999999999)throw Error('帳單核對格式錯誤');return {...tm,cardId,month,startDate,endDate,dueDate,actualCents,note:truncate(csvText(r.note),300),...cleanPayment(r)};}
 if(store==='installments')return validatePlan(r);
 if(store==='recipes')return validateRecipe(r);
 if(store==='injections')return validateInjection(r,fromCSV);
 if(store==='settings'){
  if(id!=='main')throw Error('設定資料 ID 錯誤');const kg=r.targetKg===null||r.targetKg===''||r.targetKg===undefined?null:asNum(r.targetKg,1,500);
  const at=r.lastBackupAt===null||r.lastBackupAt===undefined?null:truncate(r.lastBackupAt,40);
  return {id:'main',targetKg:kg,lastBackupAt:at,cardSetupDone:r.cardSetupDone===true,categoryPrefs:cleanCategoryPrefs(r.categoryPrefs),injectionReminder:validateInjectionReminder(r.injectionReminder),backupReminderDays:validBackupDays(r.backupReminderDays),backupSnoozedUntil:validBackupSnooze(r.backupSnoozedUntil),lastBackupSummary:validBackupSummary(r.lastBackupSummary),...(cleanBackupCheck(r.lastBackupCheck)?{lastBackupCheck:cleanBackupCheck(r.lastBackupCheck)}:{}),favoritePins:cleanFavoritePins(r.favoritePins),...(r.personal?{personal:cleanPersonal(r.personal)}:{}),...(Number.isFinite(r.startKg)&&r.startKg>=1&&r.startKg<=500?{startKg:r.startKg}:{}),...(typeof r.fitdaysLastAt==='string'&&Number.isFinite(Date.parse(r.fitdaysLastAt))?{fitdaysLastAt:truncate(r.fitdaysLastAt,40)}:{}),...(cleanNoSpendDates(r.noSpendDates).length?{noSpendDates:cleanNoSpendDates(r.noSpendDates)}:{})};
 }
 throw Error('不支援的資料種類');
}
function checkUniqueWeights(items){const days=new Set();for(const w of items){if(days.has(w.date))throw Error(`體重日期 ${w.date} 出現重複，請保留每天一筆`);days.add(w.date);}}
async function readBackupJson(file){
 if(!file||file.size>10_000_000)throw Error('檔案過大或無法讀取（上限 10 MB）');
 const payload=JSON.parse(await file.text());if(!payload||typeof payload!=='object'||payload.app!=='slowday'||payload.version!==1||!payload.data||typeof payload.data!=='object'||Array.isArray(payload.data))throw Error('這不是 KIROKU／慢慢日常的相容 JSON 備份');
 const clean={};for(const s of STORE_NAMES){if((payload.data[s]===undefined&&(s==='recurring'||s==='recurringHistory'||s==='cards'||s==='billChecks'||s==='installments'||s==='recipes'||s==='injections'))){clean[s]=[];continue;}if(!Array.isArray(payload.data[s])||payload.data[s].length>50000)throw Error(`${s} 備份格式不正確`);clean[s]=payload.data[s].map(r=>validateRecord(s,r));if(new Set(clean[s].map(r=>r.id)).size!==clean[s].length)throw Error(`${s} 發現重複 ID`);}
 checkUniqueWeights(clean.weights);checkUniqueInjections(clean.injections);
 return {payload,clean};
}
async function importJsonFile(file){
 const {clean}=await readBackupJson(file);
 const counts=STORE_NAMES.filter(s=>s!=='settings').map(s=>`${DATASETS[s]} ${clean[s].length} 筆`).join('、');
 if(!confirm(`將以備份檔完整取代這台裝置目前的所有紀錄，無法復原！\n\n檔案：${file.name}\n內容：${counts}\n\n確定還原嗎？建議先匯出目前資料。`))return;
 await SlowDB.replaceAll(clean);clearHubDraft();await ensureDefaultCards();await refresh();toast('已完整還原 JSON 備份 ✓');
}
async function importCsvFile(file){
 if(!file||file.size>10_000_000)throw Error('CSV 檔案過大（上限 10 MB）');
 const type=$('csvType').value,parsed=parseCSV(await file.text());
 const expected=type==='weights'?['id','date','kg','createdAt']:type==='transactions'?['id','date','type','category','title','amountTWD','method','note','createdAt']:type==='cards'?['id','bank','name','last4','enabled','createdAt']:type==='meals'?['id','date','slot','name','portion','calories','proteinG','createdAt']:type==='favorites'?['id','name','portion','calories','proteinG','createdAt']:CSV_COLS[type];if(!expected||expected.some(k=>!parsed.heads.includes(k)))throw Error(`CSV 欄位不符合「${DATASETS[type]}」，請先選擇正確類型`);
 if(parsed.rows.length>50000)throw Error('單次匯入最多 50,000 筆');
 const cleaned=parsed.rows.map((r,i)=>{try{return validateRecord(type,{...state[type].find(c=>c.id===r.id),...r},true);}catch(err){throw Error(`第 ${i+2} 行：${err.message}`);}});
 if(new Set(cleaned.map(r=>r.id)).size!==cleaned.length)throw Error('CSV 有重複 ID');
 if(type==='weights')checkUniqueWeights([...state.weights.filter(x=>!cleaned.some(y=>y.id===x.id)),...cleaned]);
 if(type==='injections')checkUniqueInjections([...state.injections.filter(x=>!cleaned.some(y=>y.id===x.id)),...cleaned]);
 if(!confirm(`即將從 CSV 匯入 ${DATASETS[type]} ${cleaned.length} 筆。相同 ID 將更新，其餘新增；其他資料保留。確定嗎？`))return;
 await SlowDB.bulkPut(type,cleaned);await refresh();toast(`已匯入 ${cleaned.length} 筆 ${DATASETS[type]} ✓`);
}
// FITDAYS / Apple Health -> local-only bridge. No network, HealthKit, or account access.
function fitdaysDate(value){
 const raw=String(value??'').trim().replace(/[年月]/g,'/').replace(/日/g,'');
 const match=raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s|T|$)/);
 if(!match)throw Error('日期格式不支援，請使用 YYYY-MM-DD 或 YYYY/MM/DD');
 const date=`${match[1]}-${pad(+match[2])}-${pad(+match[3])}`;
 if(!validDate(date))throw Error('日期無效：'+raw);
 return date;
}
function fitdaysNumber(value,min,max,label){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const clean=String(value).replace(/,/g,'').trim().replace(/[％]/g,'%');
 const m=clean.match(/^-?\d+(?:\.\d+)?/);
 if(!m)throw Error(`${label} 不是有效數字：${clean.slice(0,30)}`);
 const n=Number(m[0]);if(!Number.isFinite(n)||n<min||n>max)throw Error(`${label} 超出範圍 (${min}~${max})`);
 return Math.round(n*100)/100;
}
function fitdaysPct(value,label){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const raw=String(value).trim(),s=raw.replace(/,/g,'').replace(/[％]/g,'%');
 const m=s.match(/^-?\d+(?:\.\d+)?/);if(!m)throw Error(`${label} 不是有效百分比`);
 let n=Number(m[0]);
 // Apple Health may provide a 0..1 ratio. Do not round before converting (0.335 -> 33.5).
 if(!s.includes('%')&&n>0&&n<=1)n*=100;
 if(!Number.isFinite(n)||n<0||n>100)throw Error(`${label} 必須介於 0 到 100%`);
 return Math.round(n*100)/100;
}
function fitdaysFromJSON(obj){
 if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('紀錄應為 JSON 物件');
 const date=fitdaysDate(obj.date??obj.measurementDate??obj.day);
 const kg=fitdaysNumber(obj.weightKg??obj.kg??obj.weight??obj.bodyMass,1,500,'體重');
 if(kg===null)throw Error('缺少體重 weightKg');
 const fields={};
 for(const [key,aliases,max,dateAliases] of [
  ['bodyFatPct',['bodyFatPct','bodyFat','fatPercentage'],100,['bodyFatDate','bodyFatPctDate']],
  ['bmi',['bmi','BMI'],100,['bmiDate']],
  ['leanBodyMassKg',['leanBodyMassKg','leanBodyMass','leanKg','fatFreeMassKg'],500,['leanBodyMassDate','leanDate']],
  ['muscleKg',['muscleKg','muscleMassKg'],300,['muscleDate']],
  ['waterPct',['waterPct','bodyWaterPct'],100,['waterDate']]]){
   const found=aliases.find(k=>Object.hasOwn(obj,k));
   if(found){
    const v=key.endsWith('Pct')?fitdaysPct(obj[found],key):fitdaysNumber(obj[found],0,max,key);
    if(v!==null){
     const dateKey=dateAliases.find(k=>Object.hasOwn(obj,k)&&String(obj[k]??'').trim());
     if(dateKey&&fitdaysDate(obj[dateKey])!==date)throw Error(`${key} 的量測日期與體重日期不同，請勿把不同天的數據合成一筆`);
     fields[key]=v;
    }
   }
 }
 return {date,kg,...fields};
}
function fitdaysFromCSV(src){
 const parsed=parseCSV(src);if(!parsed.rows.length)throw Error('CSV 裡沒有資料');
 const normalize=s=>String(s).toLowerCase().replace(/\s+/g,'').replace(/[()%％（）\[\]【】_\-\.\/:]/g,'');
 const heads=parsed.heads.map(normalize);
 function find(keys){const idx=heads.findIndex(h=>keys.some(k=>h===normalize(k)));return idx<0?null:parsed.heads[idx];}
 const nameMap={date:find(['date','datetime','measurementdate','測量日期','測量時間','日期','時間日期','日期時間','測試日期']),weightKg:find(['weight','weightkg','bodyweight','體重','體重kg','重量kg','重量']),bodyFatPct:find(['bodyfat','bodyfat%','bodyfatpercentage','bodyfatpct','fat','體脂','體脂率','體脂肪率','脂肪率']),bmi:find(['bmi','身體質量指數','體質指數']),leanBodyMassKg:find(['leanbodymass','leanbodymasskg','leanmass','leanmasskg','fatfreemass','fatfreemasskg','淨體重','淨體重kg','去脂體重','去脂體重kg','除脂體重']),muscleKg:find(['muscle','musclemass','musclemasskg','肌肉量','肌肉重','肌肉重量']),waterPct:find(['water','bodywater','bodywater%','waterpercentage','體水分','水分率','水分'])};
 if(!nameMap.date||!nameMap.weightKg)throw Error('找不到「日期」和「體重」欄位，請使用 FITDAYS 的資料表匯出 CSV（不是比較圖圖片）');
 if(parsed.rows.length>20000)throw Error('單次最多匯入 20,000 筆');
 const entries=parsed.rows.map((row,i)=>{try{const obj={};for(const [key,column] of Object.entries(nameMap))if(column)obj[key]=row[column];return fitdaysFromJSON(obj);}catch(err){throw Error(`CSV 第 ${i+2} 行：${err.message}`);}});
 return entries;
}
async function saveFitdaysRecords(records,previewConfirmed=false){
 if(!Array.isArray(records)||!records.length)throw Error('沒有可匯入的資料');
 if(records.length>20000)throw Error('一次最多 20,000 筆');
 // Same-day last row wins. Preserve existing IDs so no duplicate day is created.
 const rows=new Map();for(const x of records)rows.set(x.date,{...(rows.get(x.date)||{}),...x});
 const existing=new Map(state.weights.map(w=>[w.date,w]));
 const overwrite=[...rows.keys()].filter(d=>existing.has(d)).length;const diffFields={kg:'體重',bodyFatPct:'體脂率',bmi:'BMI',leanBodyMassKg:'淨體重',muscleKg:'肌肉量',waterPct:'體水分'};const differences=[...rows.values()].filter(x=>existing.has(x.date)).map(x=>{const old=existing.get(x.date),changes=Object.entries(diffFields).filter(([k])=>x[k]!=null&&x[k]!==old[k]).map(([k,label])=>`${label} ${old[k]??'—'} → ${x[k]}`);return changes.length?x.date+'：'+changes.join('、'):'';}).filter(Boolean).slice(0,8).join('\n');
 const question=`準備匯入 ${rows.size} 天 FITDAYS／Apple 健康紀錄。\n其中 ${overwrite} 天已有資料，會保留原 ID，更新體重與本次提供的身體數據（其他既有欄位保留）。\n\n請確認日期與數字是否正確；建議先在「設定」備份。確定匯入嗎？${differences?'\n\n本次數據差異（最多顯示 8 天）：\n'+differences:''}`;
 if((!previewConfirmed||overwrite>0||rows.size>1)&&!confirm(question))return false;
 const items=[...rows.values()].map(x=>{const old=existing.get(x.date);return {...old,...x,id:old?.id||idNew(),createdAt:old?.createdAt||recentTime(),source:'fitdays-import'};});
 await SlowDB.putMany([...items.map(x=>['weights',x]),['settings',{...currentSettings(),fitdaysLastAt:recentTime()}]]);await refresh();
 $('fitdaysSyncStatus').textContent=`已匯入 ${items.length} 天，更新 ${overwrite} 天；最近一次：${new Date().toLocaleString('zh-TW')}`;
 toast(`FITDAYS 匯入成功 ${items.length} 天 ✓`);return true;
}
function readFitdaysPaste(src){
 const str=src.trim();
 if(!str)throw Error('請先貼上捷徑輸出的 JSON');
 if(str.length>1000000)throw Error('資料過長');
 let parsed;try{parsed=JSON.parse(str);}catch(err){throw Error('JSON 格式不完整，請重新執行捷徑並貼上全部文字');}
 const arr=Array.isArray(parsed)?parsed:(Array.isArray(parsed.records)?parsed.records:[parsed]);
 if(!arr.length)throw Error('沒有可匯入的體重紀錄');
 if(arr.length>20000)throw Error('一次最多 20,000 筆');
 return arr.map(fitdaysFromJSON);
}
// AI Photo-to-Meal bridge v1.5.1 — repair common copy/paste artifacts safely; no API or auto-save.
const AI_PROMPT=`請根據我提供的餐點補充資訊，以及我有附上時的照片，估算「我實際吃下的份量」的熱量與蛋白質。請用繁體中文回答。

判斷時：
1. 優先採用照片中清楚可辨識的營養標示，以及我明確提供的實際食用份量、店家與餐點品項。
2. 如果我提供店家／品牌、完整品項名稱，先以此辨別餐點種類、配料與份量；若你能取得並核實該品項的官方營養資訊，可依該資訊換算實際食用份量，但不可虛構官方數據或假稱已查證。
3. 如果沒有可靠營養資料，就結合照片和描述估算，並在 notes 寫明主要假設與不確定因素（如用油、醬料、尺寸、實際重量）。若照片與描述有矛盾，優先向我確認，不要假裝知道。
4. 按我實際吃下的份量計算，沒有吃的配菜、少加的醬料應扣除。多個食物請合併成一筆整份總計；不應自行套用減重目標。

只回傳單一純文字 JSON 物件，不要 Markdown、程式碼區塊、HTML 格式或前後解說。請使用正常空白及英文雙引號，不要輸出 &#x20;、&nbsp;、HTML 編碼或每行結尾的反斜線\。格式與鍵名固定如下：
{
  "name": "主要餐點名稱（繁體中文）",
  "portion": "實際吃下的份量，例如 1 份／半份／中杯 360 ml",
  "calories": 650,
  "proteinG": 35,
  "carbG": null,
  "fatG": null,
  "sugarG": null,
  "fiberG": null,
  "notes": "估算依據及不確定處，最多 90 字"
}
carbG、fatG、sugarG、fiberG 分別為整份碳水、脂肪、糖、膳食纖維克數，能合理估計才填數字，不明填 null，不要填 0 代替未知。calories 必須是整份餐點的 kcal 單一數字，proteinG 必須是整份餐點的蛋白質克數單一數字；不能寫單位或區間。資訊不足到無法合理估算時，請先簡短詢問必要細節，不要捏造數字。`;
function buildAIPrompt(context){
 const details=String(context??'').trim().slice(0,1000);
 return `${AI_PROMPT}

【我提供的餐點補充資訊】
${details||'未提供，請以照片判斷並註明不確定處。'}`;
}
function syncAIPrompt(){
 const area=$('aiPrompt');if(area)area.value=buildAIPrompt($('aiMealContext')?.value||'');
}
let aiPhotoObjectUrl=null;
let aiPhotoFile=null;
function aiNumeric(v,kind,max){
 let n=v;
 if(typeof v==='string'){
  const clean=v.trim().replaceAll(',','');
  const pattern=kind==='calories'?/^([0-9]+(?:\.[0-9]{1,2})?)\s*(?:kcal|大卡|千卡)?$/i:/^([0-9]+(?:\.[0-9]{1,2})?)\s*(?:g|克|公克)?$/i;
  const m=clean.match(pattern);
  if(!m)throw Error(`${kind==='calories'?'熱量':'蛋白質'}應是單一數字（不要範圍或文字）`);
  n=Number(m[1]);
 }
 if(typeof n!=='number'||!Number.isFinite(n)||n<0||n>max)throw Error(`${kind==='calories'?'熱量':'蛋白質'}數值不合理，請重新檢查`);
 return Math.round(n*100)/100;
}
// Common iPhone/share-sheet copies turn indentation into HTML spaces and append
// a backslash at the end of each line. Only normalize this known *invalid*
// representation after ordinary JSON.parse has already failed.
function normalizeAIPaste(text){
 return String(text)
  .replace(/&amp;(?=(?:#x20|#32|nbsp);)/gi,'&')
  .replace(/(?:&#x20;|&#32;|&nbsp;)/gi,' ')
  .replace(/\\[ \t]*(?=\r?\n)/g,'');
}
function parseAIMeal(src){
 const raw=String(src??'').trim().replace(/^\uFEFF/,'');
 if(!raw)throw Error('請先貼上 ChatGPT 的營養分析 JSON');
 if(raw.length>30000)throw Error('內容太長，請只貼一筆餐點的 JSON');
 let data;
 try{data=JSON.parse(raw);}catch(_){
  // Accept a Markdown JSON fence/preface, or repair known copy/paste artifacts.
  const fence=raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const text=normalizeAIPaste(fence?fence[1]:raw);
  const left=text.indexOf('{'),right=text.lastIndexOf('}');
  if(left<0||right<=left)throw Error('找不到 JSON；請讓 ChatGPT 只輸出 JSON 物件');
  try{data=JSON.parse(text.slice(left,right+1));}catch(_){throw Error('JSON 格式不正確。請確認英文引號、逗號與大括號；若看到 &#x20; 或行尾反斜線，請重新複製完整 JSON');}
 }
 if(!data||Array.isArray(data)||typeof data!=='object')throw Error('一次只能匯入一筆餐點的 JSON 物件');
 const name=truncate(data.name??data.foodName??data.food??'',80);
 const portion=truncate(data.portion??data.serving??'',80);
 if(!name)throw Error('缺少食物名稱（name）');
 if(data.calories===undefined||data.calories===null||data.proteinG===undefined||data.proteinG===null)throw Error('缺少 calories 或 proteinG 數字');
 const calories=aiNumeric(data.calories,'calories',20000);
 const proteinG=aiNumeric(data.proteinG,'proteinG',2000);
 const notes=truncate(data.notes??data.assumptions??'',300);
 return {name,portion,calories,proteinG,notes,...readMacros(k=>data[k])};
}
function updateAITarget(){if($('aiDateTarget'))$('aiDateTarget').textContent=state.day;}
function setAIPreview(){
 const el=$('aiResultPreview'),button=$('aiFillMeal'),source=$('aiResultText').value;
 button.disabled=true;el.className='ai-preview';
 el.hidden=!source.trim();
 if(!source.trim()){el.textContent='';return;}
 try{
  const meal=parseAIMeal(source);
  // Use textContent to avoid rendering untrusted model output as HTML.
  el.className='ai-preview ai-preview-ready';
  el.textContent=`預覽：${meal.name}\n份量：${meal.portion||'尚未提供'}\n熱量：約 ${numFmt(meal.calories)} kcal｜蛋白質：約 ${numFmt(meal.proteinG)} g${macroInline(meal)}${meal.notes?'\n備註：'+meal.notes:''}`;
  button.disabled=false;
 }catch(err){el.className='ai-preview ai-preview-invalid';el.textContent='無法填入：'+err.message;}
}
async function copyAIPrompt(){
 syncAIPrompt();
 const text=$('aiPrompt').value;
 try{if(!navigator.clipboard?.writeText)throw Error('clipboard unavailable');await navigator.clipboard.writeText(text);toast('已複製分析指令，請到 ChatGPT 上傳餐點照片並貼上');}
 catch(_){const details=document.querySelector('.ai-prompt-details');if(details)details.open=true;const el=$('aiPrompt');el.focus();el.select();el.scrollIntoView({block:'center',behavior:'smooth'});toast('無法自動複製，請在展開的指令欄位長按選取並點「拷貝」');}
}
function focusAIPaste(){const el=$('aiResultText');el.focus();el.select();el.scrollIntoView({block:'center',behavior:'smooth'});toast('請點一下／長按文字框，選擇「貼上」');}
async function pasteAIClipboard(){
 try{if(!navigator.clipboard?.readText)throw Error('clipboard unavailable');const data=await navigator.clipboard.readText();if(!data.trim())throw Error('clipboard empty');$('aiResultText').value=data;setAIPreview();}
 catch(_){focusAIPaste();toast('iPhone 無法直接讀取，請使用文字框內的「貼上」');}
}
function fillAIMeal(){
 let draft;try{draft=parseAIMeal($('aiResultText').value);}catch(err){setAIPreview();toast(err.message);return;}
 if(!validDate(state.day)){toast('請先設定正確飲食日期');return;}
 openEditor('meal',null,{aiDraft:draft});
 $('modalTitle').textContent='確認 AI 估算飲食';
 const info=document.createElement('p');info.className='ai-editor-note';info.textContent='已自動填入估算值。請確認實際食用份量、日期與餐別，必要時修改熱量及蛋白質，再按「儲存紀錄」。';
 $('modalFields').prepend(info);
}
function updateAIPhoto(event){
 const file=event.target.files?.[0]||null;
 if(aiPhotoObjectUrl){URL.revokeObjectURL(aiPhotoObjectUrl);aiPhotoObjectUrl=null;}
 aiPhotoFile=null;$('aiPhotoArea').hidden=true;
 if(!file)return;
 if(!file.type.startsWith('image/')){toast('請選擇照片檔案');event.target.value='';return;}
 if(file.size>25*1024*1024){toast('照片大於 25MB，請選擇較小的圖片');event.target.value='';return;}
 aiPhotoFile=file;aiPhotoObjectUrl=URL.createObjectURL(file);
 $('aiPhotoPreview').src=aiPhotoObjectUrl;$('aiPhotoFileName').textContent=`${file.name||'餐點照片'}（僅本頁預覽，不會儲存）`;
 $('aiPhotoArea').hidden=false;
}
async function shareAIPhoto(){
 if(!aiPhotoFile){toast('請先選擇照片');return;}
 try{
  if(typeof navigator.share!=='function'||typeof navigator.canShare!=='function'||!navigator.canShare({files:[aiPhotoFile]}))throw Error('不支援照片分享');
  await navigator.share({files:[aiPhotoFile],title:'餐點照片'});
  toast('若分享選單沒有 ChatGPT，請在 ChatGPT 中自行上傳照片');
 }catch(err){if(err.name!=='AbortError')toast('此裝置無法直接分享至 ChatGPT，請在 ChatGPT 內上傳相同照片');}
}
function clearAIPhoto(){
 if(aiPhotoObjectUrl){URL.revokeObjectURL(aiPhotoObjectUrl);aiPhotoObjectUrl=null;}
 aiPhotoFile=null;$('aiPhotoInput').value='';$('aiPhotoPreview').removeAttribute('src');$('aiPhotoArea').hidden=true;
}

let fitdaysImportBusy=false,fitdaysPasteBusy=false;
function setPasteHint(message,isError=false){const el=$('fitdaysPasteHint');el.textContent=message;el.hidden=!message;el.classList.toggle('paste-hint-warning',isError);}
function clearFitdaysPending(){ $('fitdaysSyncText').value='';$('fitdaysManual').hidden=true;$('fitdaysPending').hidden=true;$('fitdaysJsonPreview').hidden=true;$('importHealthText').disabled=true;setPasteHint(''); }
function previewFitdaysPaste(){
 const el=$('fitdaysJsonPreview'),src=$('fitdaysSyncText').value;
 $('importHealthText').disabled=true;el.hidden=!src.trim();
 if(!src.trim()){el.className='sync-preview';el.textContent='';return false;}
 try{
  const records=readFitdaysPaste(src),byDate=new Map();for(const row of records)byDate.set(row.date,{...(byDate.get(row.date)||{}),...row});
  const rows=[...byDate.values()].sort((a,b)=>b.date.localeCompare(a.date));
  const overwrite=rows.filter(x=>state.weights.some(w=>w.date===x.date)).length;
  const fields=[['kg','體重',' kg'],['bodyFatPct','體脂','%'],['bmi','BMI',''],['leanBodyMassKg','淨體重',' kg']];
  let html=rows.length===1?`<strong>${esc(rows[0].date)} · 待確認匯入</strong><div class="fitdays-metrics">${fields.filter(([k])=>rows[0][k]!=null).map(([k,n,u])=>`<div><small>${n}</small><strong>${esc(numFmt(rows[0][k]))}${u}</strong></div>`).join('')}</div>`:`<strong>${rows.length} 天待確認匯入</strong><p>${esc(rows[rows.length-1].date)} ～ ${esc(rows[0].date)}</p>`;
  if(overwrite)html+=`<p class="tiny">已有 ${overwrite} 天紀錄，匯入前會再次確認更新。</p>`;
  if(rows[0].date<localDay())html+='<p class="tiny">注意：最新量測並非今天。</p>';
  el.className='sync-preview sync-preview-ok';el.innerHTML=html;$('importHealthText').disabled=fitdaysImportBusy;return true;
 }catch(err){el.className='sync-preview sync-preview-warning';el.textContent='尚無法匯入：'+err.message;return false;}
}
function focusHealthPaste(){const area=$('fitdaysSyncText');$('fitdaysPending').hidden=false;$('fitdaysManual').hidden=false;area.focus();area.select();setPasteHint('請長按文字欄位，選擇「貼上」。');}
async function pasteHealthClipboard(){
 if(fitdaysPasteBusy||fitdaysImportBusy)return;fitdaysPasteBusy=true;$('personalPaste').disabled=true;
 const area=$('fitdaysSyncText');
 try{if(!navigator.clipboard?.readText)throw Error('clipboard unavailable');const value=await navigator.clipboard.readText();if(!value.trim())throw Error('empty clipboard');area.value=value;$('fitdaysPending').hidden=false;$('fitdaysManual').hidden=true;setPasteHint('');if(!previewFitdaysPaste()){$('fitdaysManual').hidden=false;setPasteHint('請檢查或重新貼上捷徑資料。',true);}}
 catch(err){focusHealthPaste();setPasteHint('無法直接讀取剪貼簿，請長按欄位手動貼上。',true);}
 finally{fitdaysPasteBusy=false;$('personalPaste').disabled=false;}
}
async function importFitdaysText(){
 if(fitdaysImportBusy||fitdaysPasteBusy)return;fitdaysImportBusy=true;$('importHealthText').disabled=true;$('clearHealthText').disabled=true;$('personalPaste').disabled=true;
 try{const records=readFitdaysPaste($('fitdaysSyncText').value);const saved=await saveFitdaysRecords(records,true);if(saved){clearFitdaysPending();$('personalSyncDetails').open=false;}}
 catch(err){alert('FITDAYS／Apple 健康匯入失敗：'+err.message);}
 finally{fitdaysImportBusy=false;$('clearHealthText').disabled=false;$('personalPaste').disabled=false;previewFitdaysPaste();}
}
async function importFitdaysCsvFile(file){
 if(!file)throw Error('請選取 CSV 檔案');if(file.size>10_000_000)throw Error('CSV 檔案不能超過 10 MB');
 if(!file.name.toLowerCase().endsWith('.csv'))throw Error('請先將 Excel／Numbers 檔案轉存為 CSV');
 const s=await file.text();if(s.slice(0,2)==='PK')throw Error('這是 Excel 檔案，不是真正的 CSV。請先用 Numbers 匯出 CSV');
 const saved=await saveFitdaysRecords(fitdaysFromCSV(s));if(saved){clearFitdaysPending();$('personalSyncDetails').open=false;}return saved;
}
// v2.0: local-only extensions. Optional nutrition values remain absent when unknown.
const MACROS=[['carbG','碳水化合物'],['fatG','脂肪'],['sugarG','糖'],['fiberG','膳食纖維']];
let editorSaving=false,installBusy=false,calendarDay='',portionSource=null;
function readMacros(get){const out={};for(const [k] of MACROS){const v=get(k);if(v!=null&&String(v).trim()!=='')out[k]=asNum(v,0,20000);}return out;}
function macroFields(r){return `<details class="v2-editor-extra" ${MACROS.some(([k])=>r?.[k]!=null)?'open':''}><summary>其他營養素（選填）</summary><div class="form-grid">${MACROS.map(([k,n])=>field(n+'（g）',k,'number',r?.[k]??'','min="0" max="20000" step="0.01" inputmode="decimal"')).join('')}</div><p class="tiny">留空表示未知，不等於 0。</p></details>`;}
function macroInline(r){return MACROS.filter(([k])=>r[k]!=null).map(([k,n])=>` · ${n} ${numFmt(r[k])}g`).join('');}
function nutritionSummary(meals){return MACROS.map(([k,n])=>{const known=meals.filter(m=>Number.isFinite(m[k]));return {key:k,name:n,known:known.length,total:known.reduce((s,m)=>s+m[k],0),count:meals.length};});}
function linkedFields(){return `<details class="v2-editor-extra" id="qdMealLink"><summary><span id="qdMealLinkTitle">同時新增記帳支出（選填）</span></summary><input type="checkbox" name="linkExpense" hidden aria-hidden="true" tabindex="-1"><div id="mealLinkFields" hidden><div class="form-grid">${field('消費金額（NT$）','linkAmount','number','','min="0.01" step="0.01" inputmode="decimal"')}${selectField('分類','linkCategory',categoryOptions('expense'),categoryOptions('expense').includes('餐飲')?'餐飲':categoryOptions('expense')[0])}${selectField('付款方式','linkMethod',PAYMENT_METHODS,'信用卡',true)}<div class="field full" id="mealLinkCard"><label for="f-linkCardId">信用卡</label><select id="f-linkCardId" name="linkCardId">${cardOptions(defaultCardId())}</select></div></div><p class="tiny">最後儲存才新增支出；已記過的餐費請改用連結既有支出。</p><button type="button" class="text-button" id="qdCancelLink">取消同時記帳</button></div></details>`;}
function mealExpense(meal,form){const method=getF(form,'linkMethod'),cardId=method==='信用卡'?getF(form,'linkCardId'):'';if(!PAYMENT_METHODS.includes(method)||!categoryOptions('expense').includes(getF(form,'linkCategory'))||(method==='信用卡'&&(!cardId||!validCardId(cardId))))throw Error('請確認同步記帳的分類、付款方式與卡片');return {id:'meal:'+meal.id,mealId:meal.id,date:meal.date,type:'expense',category:getF(form,'linkCategory'),title:meal.name,amountCents:moneyParse(getF(form,'linkAmount')),method,cardId,note:'由飲食紀錄同步新增',createdAt:meal.createdAt};}
function scaledNutrition(base,factor){const n=Number(factor);if(!Number.isFinite(n)||n<=0||n>100)throw Error('份量倍率須大於 0 且不超過 100');const out={};for(const k of ['calories','proteinG',...MACROS.map(x=>x[0])])if(base[k]!=null)out[k]=asNum(Number(base[k])*n,0,k==='calories'?20000:k==='proteinG'?2000:20000);return out;}
function openPortion(base){const slot=qdNewSlot();showMealForm();portionSource={...base};state.editor={type:'portion',id:null};$('modalTitle').textContent='選擇食用份量';$('deleteEntry').hidden=true;$('saveEntry').textContent='確認並填入飲食';const grams=portionGrams(base.portion);$('modalFields').innerHTML=`<h3>${esc(base.name)}</h3><p class="hint">基準：${esc(base.portion||'1 份')} · ${numFmt(base.calories)} kcal · 蛋白質 ${numFmt(base.proteinG)} g</p><p class="tiny" id="portionCurrent"></p><div class="v2-chips hub-scale">${[.25,.5,.75,1,1.5,2].map(n=>`<button type="button" class="secondary-btn" data-v2-factor="${n}" aria-pressed="${n===1}">${n} 倍</button>`).join('')}</div><details class="portion-advanced"><summary>自訂倍率／重量</summary><div class="form-grid">${field('基準份量倍率','factor','number','1','required min="0.000001" max="100" step="any" inputmode="decimal"',true)}${grams==null?'':`<label>實際重量（克）<input type="number" id="portionWeight" class="select-input" min="0.000001" step="any" inputmode="decimal" value="${grams}"></label><button type="button" id="portionWeightApply" class="secondary-btn">依重量換算</button>`}</div></details><div class="form-grid">${selectField('餐別','slot',SLOTS,slot,true)}</div><p id="portionPreview" class="hint"></p>`;if(grams!=null)$('portionWeightApply').onclick=()=>{const f=Number($('portionWeight').value)/grams;try{portionFactor(f);$('f-factor').value=f;previewPortion();}catch(e){$('portionPreview').textContent=e.message;}};clearEditorError();if(!$('editor').open)$('editor').showModal();markEditorBaseline();previewPortion();}
function previewPortion(){if(!$('portionPreview'))return;try{const f=Number($('f-factor').value),n=scaledNutrition(portionSource,f),g=portionGrams(portionSource.portion);$('portionCurrent').textContent='目前 '+numFmt(f)+' 倍';if(g!=null&&$('portionWeight'))$('portionWeight').value=Math.round(g*f*100)/100;document.querySelectorAll('[data-v2-factor]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.v2Factor)===f)));$('portionPreview').textContent=`${numFmt(n.calories)} kcal · 蛋白質 ${numFmt(n.proteinG)} g${macroInline(n)}`;}catch(e){$('portionPreview').textContent=e.message;}}
function finishPortion(form){const factor=Number(getF(form,'factor')),n=scaledNutrition(portionSource,factor),slot=getF(form,'slot');const basis=makePortionBasis(portionSource);basis.factor=factor;const draft={name:portionSource.name,portion:scaledPortionLabel(basis,factor)||'1 份',...n,portionBasis:basis,...(portionSource.nutritionSource?{nutritionSource:{...portionSource.nutritionSource,factor:(portionSource.nutritionSource.factor||1)*factor}}:{})};openEditor('meal',null,{aiDraft:{...draft,slot}});}
function copyMeal(id){const m=state.meals.find(r=>r.id===id);if(!m)return;const {id:oldId,linkedTxId,createdAt,...draft}=m;openEditor('meal',null,{aiDraft:{...draft,date:state.day,slot:qdNewSlot()}});}
function installmentTxId(id,index){return `inst:${id}:${index}`;}
function validatePlan(r){const id=truncate(r.id,96),title=truncate(r.title,80),cardId=truncate(r.cardId,128),category=r.category,amountCents=Number(r.amountCents),count=Number(r.count),firstDate=r.firstDate;if(!id||!title||!cardId||!validCategoryName(category)||!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>99999999999||!Number.isInteger(count)||count<2||count>120||amountCents<count||!validDate(firstDate)||!validMonth(monthShift(firstDate.slice(0,7),count-1)))throw Error('分期名稱、卡片、金額、首期日期或期數無效');if(!Array.isArray(r.posted||[])||(r.posted||[]).some(i=>!Number.isInteger(i)||i<0||i>=count))throw Error('分期入帳狀態不正確');return {id,title,cardId,category,amountCents,count,firstDate,posted:[...new Set(r.posted||[])],createdAt:truncate(r.createdAt||recentTime(),40)};}
function installmentSchedule(plan){const q=Math.floor(plan.amountCents/plan.count),rem=plan.amountCents%plan.count;return Array.from({length:plan.count},(_,i)=>({index:i,date:scheduledDate({day:+plan.firstDate.slice(-2)},monthShift(plan.firstDate.slice(0,7),i)),amountCents:q+(i<rem?1:0),id:installmentTxId(plan.id,i)}));}
function planLocked(p){return p.posted.length>0||state.transactions.some(t=>t.installmentId===p.id||t.id.startsWith('inst:'+p.id+':'));}
function renderInstallments(){const el=$('installmentArea');const open=new Set([...el.querySelectorAll('details[open]')].map(d=>d.dataset.plan));for(const plan of state.installments)if(readFold('plan-'+plan.id))open.add(plan.id);if(!state.installments.length){el.innerHTML=empty('尚未設定信用卡分期。');return;}el.innerHTML=state.installments.map(p=>{const schedule=installmentSchedule(p),present=schedule.filter(x=>state.transactions.some(t=>t.id===x.id)),pending=schedule.filter(x=>!state.transactions.some(t=>t.id===x.id)),remaining=sumCents(pending);return `<details class="v2-sub" data-plan="${esc(p.id)}" ${open.has(p.id)?'open':''}><summary><strong>${esc(p.title)}</strong> <span>${present.length}/${p.count} 期 · 尚未記帳 ${fmtMoney(remaining)}</span></summary><p class="hint">${esc(cardFor(p.cardId)?cardLabel(cardFor(p.cardId)):'未找到卡片')} · 總額 ${fmtMoney(p.amountCents)} · ${esc(p.firstDate)} 首期。已記帳不代表已繳款。</p>${!planLocked(p)?`<button type="button" class="text-button" data-edit="installment:${esc(p.id)}">修改／刪除計畫</button>`:'<p class="tiny">已有入帳，計畫金額與期數鎖定。</p>'}<div class="v2-period-list">${schedule.map(x=>{const tx=state.transactions.find(t=>t.id===x.id);return `<div class="v2-list-row"><div><strong>第 ${x.index+1} 期 · ${esc(x.date)}</strong><small>${fmtMoney(x.amountCents)}${tx?' · 已入帳 '+esc(tx.date):p.posted.includes(x.index)?' · 原交易已刪除':x.date>localDay()?' · 尚未到期':' · 待確認'}</small></div>${tx?`<button class="text-button" type="button" data-edit="tx:${esc(tx.id)}">查看</button>`:`<button class="text-button" type="button" data-v2-post="${esc(p.id)}" data-v2-index="${x.index}" ${x.date>localDay()?'disabled':''}>${p.posted.includes(x.index)?'重新入帳':'確認入帳'}</button>`}</div>`;}).join('')}</div></details>`;}).join('');}
async function postPlan(id,i){if(installBusy)return;const p=state.installments.find(x=>x.id===id),x=p&&installmentSchedule(p)[i];if(!x||x.date>localDay()||state.transactions.some(t=>t.id===x.id)||!cardFor(p.cardId))return;if(!confirm(`第 ${i+1} 期 ${fmtMoney(x.amountCents)}，日期 ${x.date}。若已手動記過這期，請取消，勿重複記帳。確定入帳？`))return;installBusy=true;try{await SlowDB.postInstallment(p,i,{id:x.id,installmentId:p.id,installmentIndex:i,date:x.date,type:'expense',title:truncate(`${p.title}（${i+1}/${p.count}）`,80),category:p.category,amountCents:x.amountCents,method:'信用卡',cardId:p.cardId,note:'分期付款（單期）',createdAt:recentTime()});await refresh();toast('本期已入帳');}catch(e){toast(e.message);}finally{installBusy=false;}}
function cleanRecipeLinks(raw){if(raw==null)return [];if(!Array.isArray(raw)||raw.length>5)throw Error('食譜來源最多 5 個網址');const links=[];for(const v of raw){if(typeof v!=='string')throw Error('食譜網址格式錯誤');const url=v.trim();if(!url)continue;if(url.length>2000||!/^https?:\/\//i.test(url)||/[\s\x00-\x1f\x7f]/.test(url))throw Error('請輸入完整的 http:// 或 https:// 食譜網址');let parsed;try{parsed=new URL(url);}catch(_){throw Error('食譜網址格式錯誤');}if(!['https:','http:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password)throw Error('食譜網址不正確');if(!links.includes(parsed.href))links.push(parsed.href);}return links;}
function recipeLinkRow(url='',i=0){return `<div class="recipe-link-row"><input type="url" name="recipeSource" aria-label="食譜來源網址 ${i+1}" placeholder="https://…" maxlength="2000" inputmode="url" value="${esc(url)}"><button type="button" class="text-button" data-recipe-remove-link aria-label="移除來源網址">移除</button></div>`;}
function recipeLinkFields(r){const links=cleanRecipeLinks(r?.sourceUrls);return `<div class="field full"><label>原始食譜／影片連結（選填）</label><div id="recipeSourceRows">${(links.length?links:['']).map(recipeLinkRow).join('')}</div><button type="button" class="text-button" data-recipe-add-link>＋ 新增其他來源</button><p class="tiny">儲存後可直接開啟 YouTube、食譜網站等來源。</p></div>`;}
function recipeLinksHTML(r){const links=cleanRecipeLinks(r.sourceUrls);return links.length?`<div class="recipe-source-links">${links.map((url,i)=>{const host=new URL(url).hostname.replace(/^www\./,'');const video=host==='youtube.com'||host.endsWith('.youtube.com')||host==='youtu.be';return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="開啟來源 ${i+1}：${esc(host)}">${video?'觀看料理影片':'查看原始食譜'}${links.length>1?' '+(i+1):''} ↗ <small>${esc(host)}</small></a>`;}).join('')}</div>`:'';}
function resizeRecipeInstructions(){const el=$('f-instructions');if(!el)return;const large=el.classList.contains('recipe-writing-large');el.style.height='auto';const min=large?Math.max(270,Math.min(700,($('editor').clientHeight||window.innerHeight)*.72)):180;const max=large?Math.max(min,900):360;el.style.height=Math.min(max,Math.max(min,el.scrollHeight+2))+'px';}
function handleRecipeEditorClick(btn){if(state.editor?.type!=='recipe')return false;if(btn.hasAttribute('data-recipe-expand')){const el=$('f-instructions');const large=el.classList.toggle('recipe-writing-large');btn.textContent=large?'縮小編輯':'放大編輯';btn.setAttribute('aria-expanded',String(large));resizeRecipeInstructions();if(large)el.scrollIntoView({block:'start',behavior:'instant'});return true;}if(btn.hasAttribute('data-recipe-add-link')){const rows=$('recipeSourceRows');if(rows.children.length>=5){toast('最多 5 個來源');return true;}rows.insertAdjacentHTML('beforeend',recipeLinkRow('',rows.children.length));return true;}if(btn.hasAttribute('data-recipe-remove-link')){const rows=$('recipeSourceRows'),row=btn.closest('.recipe-link-row');if(rows.children.length===1)row.querySelector('input').value='';else row.remove();return true;}return false;}
function validateRecipe(r){const id=truncate(r.id,96),name=truncate(r.name,80),yieldCount=Number(r.yieldCount);if(!id||!name||!Number.isFinite(yieldCount)||yieldCount<=0||yieldCount>10000||!Array.isArray(r.ingredients)||!r.ingredients.length||r.ingredients.length>50)throw Error('請填食譜名稱、總份數與食材（最多 50 項）');const ingredients=r.ingredients.map(i=>{if(!i||typeof i!=='object'||Array.isArray(i))throw Error('食材格式無效');const name=truncate(i.name,80),grams=asNum(i.grams,0.01,100000);if(!name)throw Error('食材名稱不可空白');return {name,grams,calories:asNum(i.calories,0,20000),proteinG:asNum(i.proteinG,0,2000),...readMacros(k=>i[k])};});const lastCooked=r.lastCooked||'';if(lastCooked&&!validDate(lastCooked))throw Error('料理日期格式錯誤');return {id,name,yieldCount,ingredients,notes:truncate(r.notes,2000),instructions:truncate(r.instructions,12000),...(cleanRecipeLinks(r.sourceUrls).length?{sourceUrls:cleanRecipeLinks(r.sourceUrls)}:{}),lastCooked,createdAt:truncate(r.createdAt||recentTime(),40)};}
function recipeNutrition(r){const totals={},per={};for(const k of ['calories','proteinG',...MACROS.map(x=>x[0])]){if(r.ingredients.every(i=>Number.isFinite(i[k]))){totals[k]=r.ingredients.reduce((s,i)=>s+i[k]*i.grams/100,0);per[k]=Math.round(totals[k]/r.yieldCount*100)/100;}}return {totals,per};}
function recipeRow(i={}){return `<div class="v2-ingredient"><div class="row-split"><strong>食材</strong><button type="button" class="text-button" data-v2-rm-ingredient>移除</button></div><div class="form-grid"><div class="field full"><label>名稱</label><input data-ing="name" required maxlength="80" value="${esc(i.name||'')}"></div>${[['grams','使用重量（g）'],['calories','每 100g 熱量（kcal）'],['proteinG','每 100g 蛋白質（g）'],...MACROS.map(([k,n])=>[k,'每 100g '+n+'（g）'])].map(([k,n])=>`<div class="field"><label>${esc(n)}</label><input data-ing="${k}" type="number" inputmode="decimal" min="${k==='grams'?'0.01':'0'}" step="0.01" ${['grams','calories','proteinG'].includes(k)?'required':''} value="${esc(i[k]??'')}"></div>`).join('')}</div></div>`;}
function openExtraEditor(type,id,draft=null){showMealForm();const store=type==='installment'?'installments':'recipes',r=id?state[store].find(x=>x.id===id):draft;if(id&&!r)return;if(type==='installment'&&r&&planLocked(r)){toast('已入帳的計畫不可修改');return;}state.editor={type,id};$('modalTitle').textContent=(id?'編輯':'新增')+(type==='installment'?'分期計畫':'食譜');$('deleteEntry').hidden=!id;$('saveEntry').textContent='儲存紀錄';if(type==='installment')$('modalFields').innerHTML=`<p class="hint">只在逐期確認後才計入支出及信用卡帳單。總額請包含已知分期費用；不要再另記整筆購買金額。</p><div class="form-grid">${field('品項名稱','title','text',r?.title||'','required maxlength="80"',true)}${field('總金額（含已知費用）','amount','number',r?String(r.amountCents/100):'','required min="0.01" step="0.01" inputmode="decimal"',true)}${field('期數','count','number',r?.count||3,'required min="2" max="120" step="1"')}${field('首期預計入帳日','firstDate','date',r?.firstDate||localDay(),'required')}${selectField('支出分類','category',categoryOptions('expense',r?.category),r?.category||categoryOptions('expense')[0],true)}<div class="field full"><label for="f-cardId">信用卡</label><select name="cardId" id="f-cardId" required>${cardOptions(r?.cardId||defaultCardId())}</select></div></div>`;else $('modalFields').innerHTML=`<div class="form-grid">${field('食譜名稱','name','text',r?.name||'','required maxlength="80"',true)}${field('整批可分成幾份／片','yieldCount','number',r?.yieldCount||1,'required min="0.01" max="10000" step="0.01"',true)}${field('最近料理日期（選填）','lastCooked','date',r?.lastCooked||'','',true)}<div class="field full"><div class="recipe-writing-head"><label for="f-instructions">料理作法（選填）</label><button type="button" class="text-button" data-recipe-expand aria-expanded="false">放大編輯</button></div><textarea id="f-instructions" name="instructions" rows="6" maxlength="12000">${esc(r?.instructions||'')}</textarea></div>${recipeLinkFields(r)}<div class="field full"><label for="f-notes">備註／營養估算依據（選填）</label><textarea id="f-notes" name="notes" maxlength="2000">${esc(r?.notes||'')}</textarea></div></div><p class="hint">每個食材輸入使用重量與每 100g 營養；未知的其他營養素留空。</p><div id="recipeIngredients">${(r?.ingredients||[{}]).map(recipeRow).join('')}</div><button type="button" class="secondary-btn full-btn" data-v2-add-ingredient>＋ 新增食材</button>`;clearEditorError();if(!$('editor').open)$('editor').showModal();if(type==='recipe')resizeRecipeInstructions();markEditorBaseline();}
async function saveExtraEditor(edit,form){const now=recentTime();if(edit.type==='portion'){finishPortion(form);return;}if(edit.type==='installment'){const old=state.installments.find(p=>p.id===edit.id);if(old&&planLocked(old))throw Error('分期已入帳');const p=validatePlan({id:edit.id||idNew(),title:getF(form,'title'),cardId:getF(form,'cardId'),category:getF(form,'category'),amountCents:moneyParse(getF(form,'amount')),count:getF(form,'count'),firstDate:getF(form,'firstDate'),posted:[],createdAt:old?.createdAt||now});if(!cardFor(p.cardId)||!categoryOptions('expense',old?.category).includes(p.category))throw Error('請確認信用卡與分類');await SlowDB.put('installments',p);}else{const r=validateRecipe({id:edit.id||idNew(),name:getF(form,'name'),yieldCount:getF(form,'yieldCount'),notes:getF(form,'notes'),instructions:getF(form,'instructions'),sourceUrls:[...$('recipeSourceRows').querySelectorAll('input')].map(el=>el.value),lastCooked:getF(form,'lastCooked'),ingredients:[...$('recipeIngredients').querySelectorAll('.v2-ingredient')].map(el=>Object.fromEntries([...el.querySelectorAll('[data-ing]')].map(f=>[f.dataset.ing,f.value]))),createdAt:state.recipes.find(r=>r.id===edit.id)?.createdAt||now});await SlowDB.put('recipes',r);if(edit.aiRecipe){$('recipeAIText').value='';previewAIRecipe();}}closeEditor();await refresh();toast('已儲存 ✓');}
async function deleteExtraEditor(edit){const store=edit.type==='installment'?'installments':'recipes',p=state[store].find(r=>r.id===edit.id);if(!p)return;if(edit.type==='installment'&&planLocked(p)){toast('已入帳的分期計畫不能刪除');return;}if(!confirm('刪除這個計畫或食譜？已記帳／飲食的獨立紀錄保留。'))return;try{await SlowDB.del(store,p.id);closeEditor();await refresh();}catch(e){showEditorError(e.message);}}
function renderRecipes(){const q=slNorm($('recipeSearch').value);const rows=[...state.recipes].sort((a,b)=>(b.lastCooked||b.createdAt||'').localeCompare(a.lastCooked||a.createdAt||''));const card=(r,library)=>{const n=recipeNutrition(r);return `<div class="v2-list-row recipe-card"><div><strong>${esc(r.name)}</strong><small>整批 ${numFmt(n.totals.calories)} kcal · ${numFmt(r.yieldCount)} 份</small><small>每份 ${numFmt(n.per.calories)} kcal · 蛋白質 ${numFmt(n.per.proteinG)} g${macroInline(n.per)}</small>${r.lastCooked?`<small>最近料理：${esc(r.lastCooked)}</small>`:''}${library?recipeLinksHTML(r):''}${library?`<details class="recipe-info"><summary>食材、作法與備註</summary><p>${r.ingredients.map(i=>esc(i.name)+' '+numFmt(i.grams)+' g').join('、')}</p>${r.instructions?`<p>${esc(r.instructions)}</p>`:''}${r.notes?`<p>${esc(r.notes)}</p>`:''}</details>`:''}</div><div><button type="button" class="text-button" data-v2-recipe="${esc(r.id)}">加入飲食</button>${library?`<button type="button" class="text-button" data-edit="recipe:${esc(r.id)}">編輯</button>`:''}</div></div>`;};$('recipeArea').innerHTML=rows.length?rows.map(r=>card(r,false)).join(''):empty('還沒有食譜，請到料理專區新增。');const found=rows.filter(r=>slMatch(q,[r.name,...r.ingredients.map(i=>i.name)].join(' ')));$('recipeLibrary').innerHTML=found.length?found.map(r=>card(r,true)).join(''):empty(q?'找不到符合的料理':'還沒有食譜，可手動新增或使用 GPT 分析。');}
function calendarEvents(date){const month=date.slice(0,7),out=[];for(const r of state.recurring){if(r.enabled&&recurringApplies(r,month)&&scheduledDate(r,month)===date){const status=occurrenceState(r,month).status;out.push({label:r.title,detail:'固定'+(r.type==='income'?'收入':'扣款')+' · '+fmtMoney(r.amountCents)+' · '+({posted:'已入帳',skipped:'已略過',missing:'交易已刪除',pending:'待確認'}[status]||status)});}}for(const p of state.installments){for(const x of installmentSchedule(p)){if(x.date===date)out.push({label:p.title,detail:`分期 ${x.index+1}/${p.count} · ${fmtMoney(x.amountCents)} · ${state.transactions.some(t=>t.id===x.id)?'已入帳':'待確認'}`});}}for(const c of state.cards.filter(c=>c.enabled)){for(const m of [monthShift(month,-1),month]){const cycle=billRecord(c.id,m)||billCycle(c,m);if(!cycle)continue;if(cycle.endDate===date)out.push({label:cardLabel(c),detail:'結帳日（以銀行為準）'});if(cycle.dueDate===date)out.push({label:cardLabel(c),detail:'預估繳款日（以銀行為準）'});}}return out;}
function calendarHTML(month,mode){if(!validMonth(month))return empty('請選擇月份');const days=dailyLedger(month,state.transactions),offset=asDay(month+'-01').getDay();return `<div class="v2-calendar">${['日','一','二','三','四','五','六'].map(x=>`<span class="v2-weekday">${x}</span>`).join('')}${'<span></span>'.repeat(offset)}${days.map(d=>{const meals=mode==='food'?dayMeals(d.date):[],value=mode==='food'?(meals.length?numFmt(meals.reduce((s,m)=>s+m.calories,0)):'—'):(d.count?numFmt(d.expense/100):'—'),active=mode==='food'?d.date===state.day:d.date===calendarDay,events=mode==='money'?calendarEvents(d.date):[];return `<button type="button" class="v2-day ${active?'v2-selected':''} ${d.date===localDay()?'v2-today':''}" data-v2-calendar="${mode}" data-v2-date="${d.date}" aria-label="${d.date} ${mode==='food'?'熱量':'支出'} ${value}"><b>${Number(d.date.slice(-2))}</b><small>${value}</small>${mode==='money'&&(d.income||events.length)?`<i>${d.income?'＋':''}${events.length?' •':''}</i>`:''}</button>`;}).join('')}</div><p class="tiny">${mode==='food'?'每日已記錄熱量（kcal）':'每日已記帳支出（NT$）；＋ 有收入、• 有固定收支／分期／卡片日期'}；— 無紀錄。</p>`;}
function renderMoneyCalendar(){if(calendarDay&&!calendarDay.startsWith(state.month+'-'))calendarDay='';$('moneyCalendar').innerHTML=calendarHTML(state.month,'money');const rows=state.transactions.filter(t=>t.date===calendarDay).sort(byDateDesc);$('moneyCalendarDetail').innerHTML=calendarDay?`<div class="row-split"><h3>${esc(calendarDay)}</h3><button type="button" class="text-button" data-v2-close-calendar>收合 ×</button></div><p class="hint">收入 ${fmtMoney(sumCents(rows.filter(r=>r.type==='income')))} · 支出 ${fmtMoney(sumCents(rows.filter(r=>r.type==='expense')))}</p>${rows.length?rows.map(r=>itemHTML(r,'tx')).join(''):empty('這天沒有紀錄')}${calendarEvents(calendarDay).map(e=>`<div class="v2-list-row"><div><strong>${esc(e.label)}</strong><small>${esc(e.detail)}</small></div></div>`).join('')}`:'';}
function annualReport(year,tx){const rows=tx.filter(t=>t.date.startsWith(year+'-')),expense=rows.filter(t=>t.type==='expense'),income=sumCents(rows.filter(t=>t.type==='income')),out=sumCents(expense);return {income,expense:out,net:income-out,months:Array.from({length:12},(_,i)=>{const m=`${year}-${pad(i+1)}`,r=rows.filter(t=>t.date.startsWith(m+'-'));return {month:m,expense:sumCents(r.filter(t=>t.type==='expense')),income:sumCents(r.filter(t=>t.type==='income'))};}),categories:categorySums(rows),cards:[...new Set(expense.filter(isCardExpense).map(t=>t.cardId||''))].map(id=>({id,total:sumCents(expense.filter(t=>isCardExpense(t)&&(t.cardId||'')===id))})).sort((a,b)=>b.total-a.total)};}
function renderAnnual(){const year=$('annualYear').value;if(!/^\d{4}$/.test(year)||+year<1900||+year>2200){$('annualArea').innerHTML=empty('請輸入正確年度');return;}const r=annualReport(year,state.transactions),max=Math.max(1,...r.months.map(x=>x.expense));$('annualArea').innerHTML=`<div class="today-ledger-totals"><div><span>收入</span><strong>${fmtMoney(r.income)}</strong></div><div><span>支出</span><strong>${fmtMoney(r.expense)}</strong></div></div><p class="hint">年度結餘 ${fmtMoney(r.net)} · 結餘率 ${r.income?numFmt(r.net/r.income*100)+'%':'—'}。只計已記帳交易，非銀行資產餘額。</p>${r.months.map(x=>`<div class="compare-row"><span>${x.month.slice(-2)} 月</span><div class="category-meter"><div style="width:${100*x.expense/max}%"></div></div><strong>${fmtMoney(x.expense)}<small class="v2-income-line">收入 ${fmtMoney(x.income)}</small></strong></div>`).join('')}<h3>年度分類排行</h3>${r.categories.map(x=>`<div class="v2-list-row"><span>${esc(x.category)}</span><strong>${fmtMoney(x.total)}</strong></div>`).join('')||empty('沒有支出')}<h3>年度信用卡消費</h3>${r.cards.map(x=>`<div class="v2-list-row"><span>${esc(cardFor(x.id)?cardLabel(cardFor(x.id)):'未指定／已移除卡片')}</span><strong>${fmtMoney(x.total)}</strong></div>`).join('')||empty('沒有刷卡消費')}`;}
function renderMoneyExtras(){renderInstallments();renderMoneyCalendar();renderAnnual();}
let copyMealLimit=30;
function findCopyMeals(meals,query,day){const terms=slTerms(query);return meals.filter(m=>terms.length?terms.every(t=>slNorm([m.name,m.portion,m.slot,m.date].join(' ')).includes(t)):m.date===day).sort(byDateDesc);}
function renderCopyMeals(){const day=$('copyMealDay').value,q=$('copyMealQuery').value,rows=findCopyMeals(state.meals,q,day);$('copyMealArea').innerHTML=(q.trim()?`<p class="tiny">全部日期共 ${rows.length} 筆，顯示 ${Math.min(copyMealLimit,rows.length)} 筆</p>`:'')+(rows.length?rows.slice(0,copyMealLimit).map(m=>`<div class="v2-list-row"><div><strong>${esc(m.name)}</strong><small>${esc(m.date)} · ${esc(m.slot)} · ${esc(m.portion||'')} · ${numFmt(m.calories)} kcal</small></div><button type="button" class="text-button" data-v2-copy-meal="${esc(m.id)}">複製 →</button></div>`).join(''):empty(q.trim()?'找不到符合的歷史餐點':'來源日沒有飲食紀錄'));$('copyMealMore').hidden=rows.length<=copyMealLimit;}
function renderFoodExtras(){const meals=dayMeals(state.day);$('macroSummary').innerHTML=nutritionSummary(meals).map(x=>`<div class="v2-list-row"><span>${esc(x.name)}</span><div><strong>${x.known?numFmt(x.total)+' g':'—'}</strong><small>${x.known}/${x.count} 筆有數值</small></div></div>`).join('')+'<p class="tiny">缺漏的營養素不當成零；合計僅包含已填寫的紀錄。</p>';$('foodCalendarMonth').value=state.day.slice(0,7);$('foodCalendar').innerHTML=calendarHTML($('foodCalendarMonth').value,'food');renderCopyMeals();renderRecipes();}
function rangeSummary(start,end,weights,meals){const ws=weights.filter(w=>w.date>=start&&w.date<=end).sort((a,b)=>a.date.localeCompare(b.date)),ms=meals.filter(m=>m.date>=start&&m.date<=end),by=new Map();for(const m of ms){const x=by.get(m.date)||{date:m.date,calories:0,proteinG:0};x.calories+=m.calories;x.proteinG+=m.proteinG;by.set(m.date,x);}const food=[...by.values()].sort((a,b)=>a.date.localeCompare(b.date));const first=ws[0],last=ws[ws.length-1];const changes=BODY_METRICS.map(metric=>{const valid=ws.filter(w=>Number.isFinite(metric.get(w))),a=valid[0],b=valid[valid.length-1];return {metric,a,b,delta:valid.length>1?metric.get(b)-metric.get(a):null};});return {ws,food,first,last,changes,avgWeight:ws.length?ws.reduce((s,w)=>s+w.kg,0)/ws.length:null,avgCal:food.length?food.reduce((s,m)=>s+m.calories,0)/food.length:null,avgProtein:food.length?food.reduce((s,m)=>s+m.proteinG,0)/food.length:null};}
function sharedChart(rows,start,end,key,label,unit,bars=false){if(!rows.length)return empty('期間內沒有'+label+'紀錄');const ms=d=>Date.parse(d+'T12:00:00Z'),span=Math.max(86400000,ms(end)-ms(start)),X=d=>38+(ms(d)-ms(start))/span*272,values=rows.map(r=>r[key]),min=bars?0:Math.min(...values)-.2,max=Math.max(min+1,...values)+(bars?0:.2),Y=v=>116-(v-min)/(max-min)*93;const guides=[0,1,2].map(i=>{const n=min+(max-min)*(2-i)/2,y=Y(n);return `<line x1="38" x2="310" y1="${y}" y2="${y}" stroke="var(--p-e2e2d9)" stroke-dasharray="3 4"/><text x="34" y="${y+4}" text-anchor="end" font-size="10" fill="#777">${numFmt(n)}</text>`;}).join('');const barWidth=Math.max(.5,Math.min(12,272/(span/86400000+1)*.7));return `<div class="v2-chart"><strong>${esc(label)}（${esc(unit)}）</strong><svg viewBox="0 0 324 144" role="img" aria-label="${esc(label)} ${esc(start)} 至 ${esc(end)}">${guides}${bars?rows.map(r=>`<rect x="${X(r.date)-barWidth/2}" y="${Y(r[key])}" width="${barWidth}" height="${Math.max(0,116-Y(r[key]))}" rx="1" fill="var(--p-c3a58f)"><title>${r.date} ${numFmt(r[key])}</title></rect>`).join(''):`${rows.length>1?`<polyline points="${rows.map(r=>`${X(r.date)},${Y(r[key])}`).join(' ')}" fill="none" stroke="var(--p-829778)" stroke-width="2"/>`:''}${rows.map(r=>`<circle cx="${X(r.date)}" cy="${Y(r[key])}" r="2.6" fill="var(--p-829778)"><title>${r.date} ${numFmt(r[key])}</title></circle>`).join('')}`}<text x="38" y="137" font-size="10" fill="#777">${dd(start)}</text><text x="310" y="137" text-anchor="end" font-size="10" fill="#777">${dd(end)}</text></svg></div>`;}
function renderRange(){const start=$('rangeStart').value,end=$('rangeEnd').value;if(!validDate(start)||!validDate(end)||start>end){$('rangeArea').innerHTML=empty('請確認開始及結束日期');$('combinedArea').innerHTML='';return;}const r=rangeSummary(start,end,state.weights,state.meals);$('rangeArea').innerHTML=`<p class="hint">體重 ${r.ws.length} 天 · 飲食 ${r.food.length} 天（有紀錄日）</p>${r.changes.map(({metric,a,b,delta})=>`<div class="v2-list-row"><div><strong>${esc(metric.label)}</strong><small>${a?`${esc(a.date)} ${numFmt(metric.get(a))}`:'—'}${b&&b!==a?` → ${esc(b.date)} ${numFmt(metric.get(b))}`:''}</small></div><strong>${delta==null?'—':(delta>0?'+':'')+numFmt(delta)+' '+esc(metric.unit)}</strong></div>`).join('')}<p class="hint">期間平均體重 ${r.avgWeight==null?'—':numFmt(r.avgWeight)+' kg'}；平均已記錄熱量 ${r.avgCal==null?'—':numFmt(r.avgCal)+' kcal'}，蛋白質 ${r.avgProtein==null?'—':numFmt(r.avgProtein)+' g'}。各指標依首末有效紀錄比較。</p>`;$('combinedArea').innerHTML=sharedChart(r.food,start,end,'calories','每日已記錄熱量','kcal',true)+sharedChart(r.ws,start,end,'kg','體重','kg')+'<p class="tiny">缺少飲食紀錄不表示未進食；體重連線只連接已量測日期。</p>';}
function handleExtraClick(btn){const d=btn.dataset;if(d.v2Factor){$('f-factor').value=d.v2Factor;previewPortion();return true;}if(d.v2Post){postPlan(d.v2Post,Number(d.v2Index));return true;}if(d.v2Calendar){if(d.v2Calendar==='money'){calendarDay=calendarDay===d.v2Date?'':d.v2Date;renderMoneyCalendar();}else{state.day=d.v2Date;renderFood();updateAITarget();$('mealList').scrollIntoView({block:'start',behavior:'smooth'});}return true;}if(btn.hasAttribute('data-v2-close-calendar')){calendarDay='';renderMoneyCalendar();return true;}if(d.v2CopyMeal){copyMeal(d.v2CopyMeal);return true;}if(d.v2Recipe){const r=state.recipes.find(x=>x.id===d.v2Recipe);if(r){try{navTo('food');openPortion({name:r.name,portion:'食譜 1 份',...recipeNutrition(r).per});}catch(e){toast(e.message);}}return true;}if(btn.hasAttribute('data-v2-add-ingredient')){if($('recipeIngredients').children.length>=50){toast('最多 50 項食材');return true;}$('recipeIngredients').insertAdjacentHTML('beforeend',recipeRow());return true;}if(btn.hasAttribute('data-v2-rm-ingredient')){if($('recipeIngredients').children.length>1)btn.closest('.v2-ingredient').remove();else toast('至少保留一項食材');return true;}return false;}
const RECIPE_AI_PROMPT=`請根據我附上的食譜截圖整理一份可匯入的食譜。優先使用截圖中的品牌營養標示，否則使用一般食材合理估算；請區分生重、熟重，不要把整批熱量當成每 100g。請以可食用重量克數表示所有食材，並填入每 100g 熱量(kcal)、蛋白質(g)、碳水化合物(g)、脂肪(g)、糖(g)、膳食纖維(g)。整批可分成幾份/片請用 yieldCount；若截圖無法確認份數、重量、熱量或蛋白質，先詢問我，不要捏造。其餘未知營養素用 null，勿假裝為零。估算依據、假設及換算方式放 notes，料理作法放 instructions。回覆只給一個 JSON 程式碼區塊，格式如下（數字僅為格式例子，不是實際食譜）：
{"name":"料理名稱","yieldCount":10,"ingredients":[{"name":"食材","grams":100,"calories":360,"proteinG":10,"carbG":75,"fatG":null,"sugarG":null,"fiberG":null}],"instructions":"料理步驟","notes":"估算依據與假設"}`;
function parseAIRecipe(src){const raw=String(src??'').trim().replace(/^\uFEFF/,'');if(!raw||raw.length>100000)throw Error('請貼上一份完整食譜 JSON（最多 100000 字元）');let d;try{d=JSON.parse(raw);}catch(_){const fence=raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);const t=normalizeAIPaste(fence?fence[1]:raw),l=t.indexOf('{'),r=t.lastIndexOf('}');if(l<0||r<=l)throw Error('找不到食譜 JSON');try{d=JSON.parse(t.slice(l,r+1));}catch(e){throw Error('JSON 格式不正確，請重新複製完整程式碼區塊');}}if(!d||typeof d!=='object'||Array.isArray(d))throw Error('請提供一份食譜物件');return validateRecipe({...d,id:'draft',lastCooked:''});}
function previewAIRecipe(){const el=$('recipeAIPreview'),btn=$('recipeAIFill'),v=$('recipeAIText').value;el.hidden=!v.trim();btn.disabled=true;if(!v.trim()){el.textContent='';return;}try{const r=parseAIRecipe(v),n=recipeNutrition(r);el.className='ai-preview ai-preview-ready';el.textContent=`${r.name} · ${r.ingredients.length} 項食材 · ${r.yieldCount} 份\n整批 ${numFmt(n.totals.calories)} kcal\n每份 ${numFmt(n.per.calories)} kcal · 蛋白質 ${numFmt(n.per.proteinG)} g${macroInline(n.per)}${r.notes?'\n估算備註：'+r.notes:''}`;btn.disabled=false;}catch(e){el.className='ai-preview ai-preview-invalid';el.textContent=e.message;}}
function setupRecipeAI(){$('recipeAIPrompt').value=RECIPE_AI_PROMPT;$('recipeAIText').addEventListener('input',previewAIRecipe);$('recipeCopyPrompt').addEventListener('click',async()=>{const el=$('recipeAIPrompt');try{await navigator.clipboard.writeText(el.value);toast('已複製，請至 ChatGPT 上傳食譜截圖');}catch(_){el.focus();el.select();toast('請長按指令欄位，選擇拷貝');}});$('recipePaste').addEventListener('click',async()=>{const el=$('recipeAIText');try{el.value=await navigator.clipboard.readText();previewAIRecipe();}catch(_){el.focus();toast('請長按文字框，選擇貼上');}});$('recipeClear').addEventListener('click',()=>{$('recipeAIText').value='';previewAIRecipe();});$('recipeAIFill').addEventListener('click',()=>{try{openExtraEditor('recipe',null,parseAIRecipe($('recipeAIText').value));state.editor.aiRecipe=true;$('modalTitle').textContent='確認 GPT 食譜估算';}catch(e){toast(e.message);}});}

function setupExtras(){ $('annualYear').value=localDay().slice(0,4);$('foodCalendarMonth').value=state.day.slice(0,7);$('copyMealDay').value=addDays(state.day,-1);$('rangeStart').value=addDays(localDay(),-89);$('rangeEnd').value=localDay();$('annualYear').addEventListener('change',renderAnnual);$('copyMealDay').addEventListener('change',()=>{copyMealLimit=30;renderCopyMeals();});$('copyMealQuery').addEventListener('input',()=>{copyMealLimit=30;renderCopyMeals();});$('copyMealMore').addEventListener('click',()=>{copyMealLimit+=30;renderCopyMeals();});setupRecipeAI();$('recipeSearch').addEventListener('input',renderRecipes);$('foodCalendarMonth').addEventListener('change',()=>{$('foodCalendar').innerHTML=calendarHTML($('foodCalendarMonth').value,'food');});for(const id of ['rangeStart','rangeEnd'])$(id).addEventListener('change',renderRange);$('entryForm').addEventListener('input',e=>{if(e.target.name==='factor')previewPortion();if(e.target.id==='f-instructions')resizeRecipeInstructions();});$('entryForm').addEventListener('change',e=>{if(e.target.name==='linkExpense')$('mealLinkFields').hidden=!e.target.checked;if(e.target.name==='linkMethod')$('mealLinkCard').hidden=e.target.value!=='信用卡';});}

// User-entered medication history and calendar reminders only; no dosing decisions.
function validateInjection(r,fromCSV=false){
 const id=truncate(r.id,128),date=r.date,status=r.status,plannedDate=r.plannedDate||'';
 if(!id||!validDate(date)||!['done','skipped'].includes(status)||(plannedDate&&!validDate(plannedDate)))throw Error('施打紀錄的日期或狀態不正確');
 let doseMg=null;if(status==='done')doseMg=asNum(r.doseMg,0.01,999999);
 else if(r.doseMg!==null&&r.doseMg!==undefined&&r.doseMg!=='')throw Error('跳過紀錄不應含施打劑量');
 return {id,date,status,doseMg,plannedDate,note:truncate(fromCSV?csvText(r.note):r.note,300),createdAt:truncate(r.createdAt||recentTime(),40)};
}
function checkUniqueInjections(items){const days=new Set(),plans=new Set();for(const r of items){if(days.has(r.date))throw Error(`${r.date} 已有施打或跳過紀錄，請編輯原紀錄`);days.add(r.date);const p=r.plannedDate||r.date;if(plans.has(p))throw Error(`${p} 已有對應排程紀錄，請編輯原紀錄`);plans.add(p);}}
function validateInjectionReminder(r){if(r==null)return null;if(typeof r!=='object'||Array.isArray(r)||!validDate(r.anchor)||typeof r.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))throw Error('施打提醒日期或時間不正確');return {anchor:r.anchor,time:r.time};}
function injectionSchedule(reminder,records,today){
 if(!reminder)return null;const {anchor,time}=reminder;
 const dayNumber=s=>{const [y,m,d]=s.split('-').map(Number);return Date.UTC(y,m-1,d)/86400000;};
 const elapsed=dayNumber(today)-dayNumber(anchor);
 const scheduled=elapsed<0?null:addDays(anchor,Math.floor(elapsed/7)*7);
 const next=scheduled?addDays(scheduled,7):anchor;
 const record=scheduled?records.find(r=>(r.plannedDate||r.date)===scheduled&&r.date<=today)||null:null;
 return {scheduled,next,time,record,unlogged:!!scheduled&&!record};
}
let injectionEditing=null,injectionBusy=false,injectionReminderBusy=false;
function injectionStatusLabel(r){return r.status==='done'?`已施打 ${numFmt(r.doseMg)} mg`:'跳過（未施打）';}
function renderInjections(){
 const items=[...state.injections].sort(byDateDesc),today=localDay(),latest=items.find(r=>r.status==='done'&&r.date<=today),rem=currentSettings().injectionReminder||null,plan=injectionSchedule(rem,items,today);
 const alert=$('homeInjectionAlert');alert.hidden=!plan;let status='';
 if(plan){if(plan.unlogged)status=plan.scheduled===today?`今日排程 ${plan.time}・尚未記錄`:`${plan.scheduled} 排程尚未記錄`;
 else if(plan.record)status=`${plan.scheduled} 排程：${injectionStatusLabel(plan.record)}`;
 else status='尚未到第一個排程日';alert.textContent=`猛健樂｜${status} · ${plan.unlogged?'後續排程':'下次排程'} ${plan.next} ${plan.time} →`;}
 else alert.textContent='';
 $('injectionSummary').innerHTML=`<div class="injection-overview"><div><span class="tiny">最近一次實際施打</span><strong>${latest?esc(latest.date)+' · '+esc(numFmt(latest.doseMg))+' mg':'尚未記錄'}</strong></div><div><span class="tiny">${plan?.unlogged?'目前排程日':'下次排程日'}</span><strong>${plan?esc(plan.unlogged?plan.scheduled:plan.next)+' '+esc(plan.time):'未設定提醒'}</strong></div></div>${plan?`<p class="hint injection-status">${esc(status)}${plan.unlogged?'；請確認既有紀錄及醫師安排，並非補打指示。':''}</p>`:''}`;
 $('injectionCount').textContent=`${items.length} 筆`;
 $('injectionList').innerHTML=items.length?items.map(r=>`<div class="injection-row"><div class="item-body"><div class="item-title">${esc(r.date)} · ${esc(injectionStatusLabel(r))}</div>${r.plannedDate?`<div class="item-sub">原排程：${esc(r.plannedDate)}</div>`:''}${r.note?`<div class="item-sub injection-note">${esc(r.note)}</div>`:''}</div><button type="button" class="text-button" data-injection-edit="${esc(r.id)}">編輯</button><button type="button" class="text-button" data-injection-delete="${esc(r.id)}">刪除</button></div>`).join(''):empty('尚未建立施打紀錄。');
 // Do not overwrite in-progress reminder edits on background refresh.
 if(!document.activeElement||!$('injectionReminderForm').contains(document.activeElement)){
  if(!$('injectionReminderForm').dataset.dirty){$('injectionAnchor').value=rem?.anchor||'';$('injectionTime').value=rem?.time||'';}
 }
}
function openInjection(id=null){const r=id?state.injections.find(x=>x.id===id):null;if(id&&!r)return;injectionEditing=r?.id||null;$('injectionFormTitle').textContent=r?'編輯施打紀錄':'新增施打紀錄';$('injectionDate').value=r?.date||localDay();$('injectionDate').max=localDay();$('injectionStatus').value=r?.status||'done';$('injectionDose').value=r?.doseMg??'';$('injectionPlanned').value=r?.plannedDate||'';$('injectionNote').value=r?.note||'';$('injectionError').textContent='';$('injectionForm').hidden=false;toggleInjectionDose();}
function toggleInjectionDose(){const skip=$('injectionStatus').value==='skipped';$('injectionDoseField').hidden=skip;$('injectionDose').disabled=skip;$('injectionDose').required=!skip;}
function setupInjections(){
 $('homeInjectionAlert').addEventListener('click',()=>{navTo('weight');$('injectionSection').scrollIntoView({block:'start'});});
 $('injectionAdd').addEventListener('click',()=>openInjection());$('injectionCancel').addEventListener('click',()=>{$('injectionForm').hidden=true;injectionEditing=null;});$('injectionStatus').addEventListener('change',toggleInjectionDose);
 $('injectionList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||injectionBusy)return;if(b.dataset.injectionEdit){openInjection(b.dataset.injectionEdit);return;}if(b.dataset.injectionDelete&&confirm('確定刪除此筆施打紀錄？')){injectionBusy=true;try{await SlowDB.del('injections',b.dataset.injectionDelete);if(injectionEditing===b.dataset.injectionDelete){$('injectionForm').hidden=true;injectionEditing=null;}await refresh();toast('已刪除施打紀錄');}catch(err){toast(err.message);}finally{injectionBusy=false;}}});
 $('injectionForm').addEventListener('submit',async e=>{e.preventDefault();if(injectionBusy)return;injectionBusy=true;$('injectionSave').disabled=true;try{const existing=state.injections.find(r=>r.id===injectionEditing);const r=validateInjection({id:existing?.id||idNew(),date:$('injectionDate').value,status:$('injectionStatus').value,doseMg:$('injectionStatus').value==='skipped'?null:$('injectionDose').value,plannedDate:$('injectionPlanned').value,note:$('injectionNote').value,createdAt:existing?.createdAt||recentTime()});if(r.date>localDay())throw Error('請記錄已發生的日期，未來日期請使用提醒排程');const all=await SlowDB.all('injections');checkUniqueInjections([...all.filter(x=>x.id!==r.id),r]);await SlowDB.put('injections',r);$('injectionForm').hidden=true;injectionEditing=null;await refresh();$('injectionHistory').open=true;toast('已儲存施打紀錄');}catch(err){$('injectionError').textContent=err.message;}finally{injectionBusy=false;$('injectionSave').disabled=false;}});
 const form=$('injectionReminderForm');form.addEventListener('input',()=>{form.dataset.dirty='1';});
 async function setReminder(r){if(injectionReminderBusy)return;injectionReminderBusy=true;$('injectionReminderError').textContent='';try{await saveSettings({injectionReminder:r});delete form.dataset.dirty;$('injectionAnchor').value=r?.anchor||'';$('injectionTime').value=r?.time||'';toast(r?'已儲存 App 內每週提醒':'已關閉 App 內提醒');}catch(err){$('injectionReminderError').textContent=err.message;}finally{injectionReminderBusy=false;}}
 form.addEventListener('submit',e=>{e.preventDefault();try{setReminder(validateInjectionReminder({anchor:$('injectionAnchor').value,time:$('injectionTime').value}));}catch(err){$('injectionReminderError').textContent=err.message;}});
 $('injectionDisable').addEventListener('click',()=>setReminder(null));
 $('injectionCopyReminder').addEventListener('click',async()=>{const r=currentSettings().injectionReminder;const next=r?injectionSchedule(r,state.injections,localDay()):null;const text='確認猛健樂施打安排'+(next?`｜每週${['日','一','二','三','四','五','六'][asDay(r.anchor).getDay()]} ${r.time}`:'')+'（依醫師安排）';try{await navigator.clipboard.writeText(text);toast('已複製提醒文字，請到 iPhone 提醒事項貼上');}catch(_){window.prompt('請複製提醒文字',text);}});
}

function setupEvents(){
 document.addEventListener('click',(e)=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.noSpend){toggleNoSpend(btn.dataset.noSpend);return;}if(handleRecipeEditorClick(btn))return;
  if(handleExtraClick(btn))return;
  if(btn.dataset.favoritePin){toggleFavoritePin(btn.dataset.favoritePin);return;}
  if(btn.dataset.copyTx){copyTransaction(btn.dataset.copyTx);return;}
  if(btn.dataset.todayJump){const dest=btn.dataset.todayJump;if(dest==='food')changeFoodDay(localDay());if(dest==='money')changeMoneyDay(localDay());navTo(dest);if(dest==='weight')$('fitdaysSyncCard').scrollIntoView({block:'start'});else if(dest==='money')$('txList').scrollIntoView({block:'nearest'});return;}
  if(btn.dataset.foodShift){shiftDiaryDay('food',btn.dataset.foodShift);return;}
  if(btn.dataset.moneyShift){shiftDiaryDay('money',btn.dataset.moneyShift);return;}
  if(btn.dataset.catOp){changeCategory(btn.dataset.catOp,btn.dataset.catName);return;}
  if(btn.dataset.categoryDetail){selectedCategory=selectedCategory===btn.dataset.categoryDetail?'':btn.dataset.categoryDetail;renderCategoryBreakdown(monthsTx(state.month));return;}
  if(btn.hasAttribute('data-close-category')){selectedCategory='';renderCategoryBreakdown(monthsTx(state.month));return;}
  if(btn.dataset.billCard){openBillEditor(btn.dataset.billCard,btn.dataset.billMonth);return;}
  if(btn.dataset.billDelete){if(confirm('清除這筆帳單核對？原本消費不受影響。'))SlowDB.del('billChecks',btn.dataset.billDelete).then(refresh).catch(err=>toast(err.message));return;}
  if(btn.dataset.nav){if(btn.dataset.nav==='food'&&state.page==='home'&&!btn.classList.contains('tab'))changeFoodDay(localDay());navTo(btn.dataset.nav);return;}
  if(btn.dataset.ledgerDay){const date=btn.dataset.ledgerDay;if(validDate(date)&&date.startsWith(state.month+'-')){selectedLedgerDay=selectedLedgerDay===date?'':date;renderLedgerDays(monthsTx(state.month));}return;}
  if(btn.hasAttribute('data-close-ledger')){selectedLedgerDay='';renderLedgerDays(monthsTx(state.month));return;}
  if(btn.dataset.recOp){const id=btn.dataset.recId,month=btn.dataset.recMonth,op=btn.dataset.recOp;recurringMark(id,month,op).catch(err=>toast(err.message));return;}
  if(btn.dataset.bodyMetric){activeBodyMetric=btn.dataset.bodyMetric;renderBodyComposition();return;}
  if(btn.dataset.bodyPeriod){activeBodyPeriod=Number(btn.dataset.bodyPeriod);renderBodyComposition();return;}
  if(btn.dataset.add){if(btn.dataset.add==='tx'){openEditor('tx',null,{defaultType:btn.dataset.defaultType,defaultDate:state.page==='money'?state.moneyDay:localDay()});return;}if(btn.dataset.add==='meal'){if(state.page==='home')changeFoodDay(localDay());openMealHub();return;}openEditor(btn.dataset.add,null,{defaultType:btn.dataset.defaultType,defaultDate:btn.dataset.add==='tx'&&state.page==='money'?state.moneyDay:undefined});return;}
  if(btn.dataset.edit){const val=btn.dataset.edit;const pos=val.indexOf(':');openEditor(val.slice(0,pos),val.slice(pos+1));return;}
  if(btn.dataset.quickfav){quickFavorite(btn.dataset.quickfav);return;}
  if(btn.hasAttribute('data-close')){requestCloseEditor();return;}
 });
 setupExtras();setupInjections();setupGemini();setupMealHub();
 $('categoryKind').addEventListener('change',e=>{categoryKind=e.target.value;$('categoryManageStatus').textContent='';renderCategoryManager();});
 $('categoryAddForm').addEventListener('submit',e=>{e.preventDefault();changeCategory('add',$('newCategory').value);});
 $('entryForm').addEventListener('submit',saveEditor);
 $('editExistingWeight').addEventListener('click',()=>{
  const id=$('editExistingWeight').dataset.existingId;
  if(id&&state.weights.some(w=>w.id===id)){if(allowDiscardEditor())openEditor('weight',id);}
  else showEditorError('找不到當日紀錄，請先重新載入頁面。');
 });
 $('deleteEntry').addEventListener('click',deleteEditor);
 for(const id of ['searchQuery','searchScope','searchKind','searchCard'])$(id).addEventListener(id==='searchQuery'?'input':'change',()=>{searchLimit=30;renderTxSearch();});$('searchMore').addEventListener('click',()=>{searchLimit+=30;renderTxSearch();});
 $('moneyMonth').addEventListener('change',e=>changeMoneyMonth(e.target.value));
 $('moneyDay').addEventListener('change',e=>changeMoneyDay(e.target.value));
 $('foodDay').addEventListener('change',e=>changeFoodDay(e.target.value));
 $('favoriteQuery').addEventListener('input',()=>{favoriteLimit=12;renderFavorites();});$('favoriteOrder').addEventListener('change',()=>{favoriteLimit=12;renderFavorites();});
 $('favoriteMore').addEventListener('click',()=>{favoriteLimit+=12;renderFavorites();});$('favoriteLess').addEventListener('click',()=>{favoriteLimit=12;renderFavorites();});
 $('weightMore').addEventListener('click',()=>{weightLimit+=30;renderWeightHistory();});$('weightLess').addEventListener('click',()=>{weightLimit=7;renderWeightHistory();});
 $('weeklyPrev').addEventListener('click',()=>{weeklyOffset=Math.min(520,weeklyOffset+1);renderWeekly();});$('weeklyNext').addEventListener('click',()=>{weeklyOffset=Math.max(0,weeklyOffset-1);renderWeekly();});
 $('entryForm').addEventListener('change',e=>{if(e.target.name==='type'&&['tx','recurring'].includes(state.editor?.type)){
  const prev=$('f-category')?.value;const cats=categoryOptions(e.target.value);$('f-category').innerHTML=optionList(cats,cats.includes(prev)?prev:cats[0]);
 }if(['type','method'].includes(e.target.name))refreshCardField();});
 // Native photo picker dismissal can dispatch events at the modal. The hub closes only via its own X.
 $('editor').addEventListener('click',e=>{if(e.target!==$('editor')||!$('mealHub').hidden||!$('txHub').hidden)return;const r=$('editor').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)requestCloseEditor();});
 $('editor').addEventListener('cancel',e=>{if(e.target!==$('editor'))return;e.preventDefault();if($('mealHub').hidden&&$('txHub').hidden)requestCloseEditor();});$('exportCsv').addEventListener('click',exportCsv);
 $('checkBackupBtn')?.addEventListener('click',()=>$('checkBackupFile')?.click());
 $('checkBackupFile')?.addEventListener('change',async e=>{try{await inspectBackupFile(e.target.files[0]);}finally{e.target.value='';}});
 $('requestStorageProtection')?.addEventListener('click',requestStorageProtection);
 $('importJsonBtn').addEventListener('click',()=>$('importJson').click());$('importCsvBtn').addEventListener('click',()=>$('importCsv').click());
 $('importJson').addEventListener('change',async(e)=>{try{await importJsonFile(e.target.files[0]);}catch(err){alert('JSON 還原失敗：'+err.message);}finally{e.target.value='';}});
 $('importCsv').addEventListener('change',async(e)=>{try{await importCsvFile(e.target.files[0]);}catch(err){alert('CSV 匯入失敗：'+err.message);}finally{e.target.value='';}});
 syncAIPrompt();
 $('aiMealContext').addEventListener('input',syncAIPrompt);
 updateAITarget();
 $('aiCopyPrompt').addEventListener('click',copyAIPrompt);
 $('aiPhotoInput').addEventListener('change',updateAIPhoto);
 $('aiClearPhoto').addEventListener('click',clearAIPhoto);
 $('aiSharePhoto').addEventListener('click',shareAIPhoto);
 $('aiResultText').addEventListener('input',setAIPreview);
 $('aiQuickPaste').addEventListener('click',pasteAIClipboard);
 $('aiFocusPaste').addEventListener('click',focusAIPaste);
 $('aiFillMeal').addEventListener('click',fillAIMeal);
 $('aiClearText').addEventListener('click',()=>{$('aiResultText').value='';setAIPreview();toast('只清除 AI 待填內容，沒有刪除任何正式紀錄');});
 $('importHealthText').addEventListener('click',importFitdaysText);
 $('focusHealthPaste').addEventListener('click',focusHealthPaste);
 $('fitdaysSyncText').addEventListener('input',previewFitdaysPaste);
 $('clearHealthText').addEventListener('click',clearFitdaysPending);
 $('importFitdaysCsvBtn').addEventListener('click',()=>$('fitdaysCsvFile').click());
 $('fitdaysCsvFile').addEventListener('change',async(e)=>{if(fitdaysImportBusy||fitdaysPasteBusy){e.target.value='';return;}fitdaysImportBusy=true;$('personalPaste').disabled=true;$('importHealthText').disabled=true;try{await importFitdaysCsvFile(e.target.files[0]);}catch(err){alert('FITDAYS CSV 匯入失敗：'+err.message);}finally{e.target.value='';fitdaysImportBusy=false;$('personalPaste').disabled=false;previewFitdaysPaste();}});
 window.addEventListener('online',updateNetwork);window.addEventListener('offline',updateNetwork);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){rollover();runAutoRecurring().then(refresh).catch(err=>console.warn('固定收支同步失敗',err));}});
}
function updateNetwork(){const online=navigator.onLine;$('netStatus').textContent=online?'● 本機紀錄':'● 離線可用';$('netStatus').classList.toggle('offline',!online);}
async function boot(){
 state.month=localMonth();state.moneyDay=localDay();state.day=localDay();$('moneyMonth').value=state.month;$('foodDay').value=state.day;
 setupEvents();setupPersonal();setupSmartRefinement();updateNetwork();
 try{await SlowDB.open();await ensureDefaultCards();await runAutoRecurring();await refresh();}catch(err){alert('無法開啟本機資料庫：'+err.message+'。請使用一般 Safari 模式並確認裝置有可用空間。');}
 if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{if(navigator.onLine)reg.update().catch(()=>{});}).catch(()=>{toast('離線快取尚未啟用，請檢查網路連線');});
 }
}
// KIROKU 2.4: explicit online AI requests; no automatic uploads, no API key in browser.
let geminiConfig={url:'',token:''},geminiBusy=false;
const geminiLocalKey='kiroku-relay-v1';
function geminiURL(v){const u=new URL(v.trim());if(u.protocol!=='https:'||!u.hostname.endsWith('.workers.dev')||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/')throw Error('請輸入 HTTPS workers.dev 網址，不含路徑或參數');return u.origin;}
function geminiSettings(){const token=$('geminiToken').value.trim();if(!/^[a-f0-9]{64}$/i.test(token))throw Error('請輸入 64 位十六進位連線密碼（不是 Google API Key）');return {url:geminiURL($('geminiURL').value),token};}
function geminiSetStatus(s){$('geminiStatus').textContent=s;}
async function geminiRequest(path,body,config=geminiConfig){if(!config.url||!config.token)throw Error('請先至設定 → Gemini AI 連線設定完成設定');if(navigator.onLine===false)throw Error('目前離線，仍可手動記錄及匯入 JSON');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),65000);try{const r=await fetch(config.url+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+config.token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});let j;try{j=await r.json();}catch(_){throw Error('中繼服務沒有回傳可讀資料');}if(!r.ok)throw Error(typeof j.error==='string'?j.error:'中繼連線失敗');return j;}catch(e){if(e.name==='AbortError')throw Error('連線逾時；請確認用量後再手動重試');throw e;}finally{clearTimeout(timer);}}
function geminiQuota(q){if(q&&Number.isFinite(q.monthlyUsed)){lastQuota={...q,at:recentTime()};renderQuota();}return `今日 ${q.dailyUsed}/${q.dailyLimit} 次 · 本月 ${q.monthlyUsed}/${q.monthlyLimit} 次（含失敗嘗試）`;}
async function geminiImage(file,edge=1600,quality=.85){if(!file)return '';if(!file.type.startsWith('image/')||file.size>25*1024*1024)throw Error('請選擇 25 MB 以內的圖片');const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight)throw Error('照片無法讀取');const ratio=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const out=canvas.toDataURL('image/jpeg',quality).split(',')[1];if(!out||out.length>4400000)throw Error('圖片轉換失敗或過大');return out;}catch(e){throw Error('圖片無法轉換，請改用 JPG 或 PNG 截圖。'+(e.message||''));}finally{URL.revokeObjectURL(url);}}
function geminiReceipt(d){if(!d||typeof d.title!=='string'||!d.title.trim()||d.currency!=='TWD'||typeof d.amountTWD!=='number'||!Number.isFinite(d.amountTWD)||d.amountTWD<=0||d.amountTWD>999999999)throw Error('無法確認新台幣實付總額或店名，請手動記帳');return {title:truncate(d.title,80),date:validDate(d.date)?d.date:'',amountCents:moneyParse(d.amountTWD.toFixed(2)),type:'expense',category:categoryOptions('expense').includes(d.category)?d.category:categoryOptions('expense').includes('其他支出')?'其他支出':categoryOptions('expense')[0],method:'現金',note:truncate(d.notes,300)};}
function geminiDraft(kind,d){if(kind==='meal')return parseAIMeal(JSON.stringify(d));if(kind==='recipe'){if(!d||!Number.isFinite(d.yieldCount)||d.yieldCount<=0||!Array.isArray(d.ingredients)||d.ingredients.some(i=>!i||!['grams','calories','proteinG'].every(k=>typeof i[k]==='number'&&Number.isFinite(i[k]))))throw Error('食譜缺少份數、重量或必要營養，請補充後再分析或手動建立');return parseAIRecipe(JSON.stringify(d));}return geminiReceipt(d);}
function geminiSources(box,r){box.replaceChildren();if(!r.sources?.length&&!r.suggestions)return;const label=document.createElement('p');label.textContent='Google 搜尋參考來源（不代表官方已核實）';box.append(label);for(const s of r.sources||[]){try{const u=new URL(s.url);if(u.protocol!=='https:')continue;const a=document.createElement('a');a.href=u.href;a.textContent=s.title;a.target='_blank';a.rel='noopener noreferrer';box.append(a);}catch(_){}}if(r.suggestions){const frame=document.createElement('iframe');frame.title='Google 搜尋建議';frame.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');frame.referrerPolicy='no-referrer';const doc=new DOMParser().parseFromString(r.suggestions,'text/html');const allowed=new Set(['HTML','HEAD','BODY','STYLE','DIV','SPAN','A','P','B','STRONG','EM','SMALL','UL','LI','OL','BR','SVG','PATH','G','CIRCLE','RECT','POLYLINE','LINE','TITLE']);for(const n of [...doc.querySelectorAll('*')]){if(!allowed.has(n.tagName.toUpperCase())){n.remove();continue;}for(const a of [...n.attributes]){const k=a.name.toLowerCase();if(k==='href'&&n.tagName==='A'){try{const u=new URL(a.value);if(u.protocol!=='https:'||!['google.com','www.google.com','www.google.com.tw','google.com.tw'].includes(u.hostname))n.removeAttribute(a.name);}catch(_){n.removeAttribute(a.name);}}else if(!['class','id','style','aria-label','role','title','viewbox','width','height','d','fill','stroke','stroke-width','cx','cy','r','x','y','x1','x2','y1','y2','points','rx','ry','xmlns'].includes(k))n.removeAttribute(a.name);}if(n.tagName==='A'){n.target='_blank';n.rel='noopener noreferrer';}}frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'">'+doc.head.innerHTML+doc.body.innerHTML;box.append(frame);}}
function geminiPanel(kind){if(kind==='recipe'){qdRecipePanel();return;}const pre='gemini-'+kind,el=x=>$(pre+'-'+x),text=el('text'),photo=el('photo'),mode=el('mode'),run=el('run'),fill=el('fill'),out=el('out'),sources=el('sources');let draft=null,targetDay='';const reset=()=>{draft=null;fill.disabled=true;out.textContent='';sources.replaceChildren();};for(const x of [text,photo,mode].filter(Boolean))x.addEventListener('change',reset);if(mode)mode.addEventListener('change',()=>{photo.disabled=mode.value==='search';if(photo.disabled)photo.value='';});run.addEventListener('click',async()=>{if(geminiBusy)return;reset();if(!geminiConfig.url){out.textContent='請先設定 Gemini 連線。';if($('editor').open)closeEditor();navTo('settings');$('slGeminiGroup').open=true;$('geminiSettings').open=true;$('geminiSettings').scrollIntoView({block:'start'});return;}if(navigator.onLine===false){out.textContent='離線時請使用手動記錄。';return;}const search=mode?.value==='search',model=search?'flash':mode?.value==='lite'?'lite':kind==='receipt'?'lite':'flash';if(!photo.files[0]&&!text.value.trim()){out.textContent='請先選擇照片或輸入內容。';return;}if(kind==='receipt'&&!photo.files[0]){out.textContent='請先選擇收據照片。';return;}if(!confirm(search?'將商品名稱與補充文字送往 Gemini 及 Google 搜尋；不會傳送照片。繼續？':'將本次選擇的照片及補充文字送往 Cloudflare 中繼及 Google Gemini；不會上傳其他紀錄。繼續？'))return;geminiBusy=true;run.disabled=true;photo.disabled=true;text.disabled=true;if(mode)mode.disabled=true;targetDay=state.day;out.textContent='分析中…';try{const image=search?'':await geminiImage(photo.files[0]);const r=await geminiRequest('/analyze',{kind,text:text.value.trim(),image,model,search:!!search});geminiSetStatus(geminiQuota(r.quota));geminiSources(sources,r);const raw=r.result;try{draft=geminiDraft(kind,raw);}catch(e){out.textContent='需要補充資料：'+e.message+'\n'+String(raw?.notes||'');return;}const info=kind==='meal'?`${draft.name}｜${draft.portion||'份量待確認'}\n${draft.calories} kcal · 蛋白質 ${draft.proteinG} g${macroInline(draft)}\n${draft.notes||''}\n飲食日期：${targetDay}`:kind==='recipe'?`${draft.name} · ${draft.yieldCount} 份 · ${draft.ingredients.length} 項食材\n${draft.notes||''}`:`${draft.title} · ${fmtMoney(draft.amountCents)}\n日期：${draft.date||'待填'} · 建議分類：${draft.category}\n${truncate(draft.note,60)}\n付款方式請自行確認。`;out.textContent=info+'\n'+(search&&!r.sources?.length?'未取得可查證來源，請視為估算。\n':'')+geminiQuota(r.quota);fill.disabled=false;}catch(e){out.textContent='分析未完成：'+e.message+'。可使用原本手動方式。';}finally{geminiBusy=false;run.disabled=false;photo.disabled=!!(mode&&mode.value==='search');text.disabled=false;if(mode)mode.disabled=false;}});fill.addEventListener('click',()=>{if(!draft||($('editor').open&&!(kind==='receipt'&&!$('txHub').hidden)))return;const d=draft;try{if(kind==='meal'){if(!validDate(targetDay))throw Error('飲食日期無效');changeFoodDay(targetDay);openEditor('meal',null,{aiDraft:d});$('modalTitle').textContent='確認 Gemini 飲食分析';const n=document.createElement('p');n.className='hint';n.textContent='估算值請核對份量、日期、餐別與來源。'+(d.notes||'');$('modalFields').prepend(n);}else if(kind==='recipe'){openExtraEditor('recipe',null,d);$('modalTitle').textContent='確認 Gemini 食譜';}else{openEditor('tx',null,{copyDraft:{...d,date:d.date||localDay()}});$('modalTitle').textContent='確認 Gemini 收據';if(!d.date)$('f-date').value='';$('f-method').value='';const m=$('f-method'),o=document.createElement('option');o.value='';o.textContent='請選擇付款方式';o.disabled=true;m.prepend(o);m.value='';m.required=true;refreshCardField();}fill.disabled=true;draft=null;out.textContent+='\n已開啟確認表單，尚未儲存。';}catch(e){toast(e.message);}});}
function setupGemini(){try{const saved=JSON.parse(localStorage.getItem(geminiLocalKey)||'null');if(saved&&typeof saved.url==='string'&&/^[a-f0-9]{64}$/i.test(saved.token)){geminiConfig={url:geminiURL(saved.url),token:saved.token};$('geminiURL').value=geminiConfig.url;$('geminiToken').value=geminiConfig.token;$('geminiRemember').checked=true;geminiSetStatus('已載入本機連線設定，尚未測試');}}catch(_){}$('geminiGenerate').addEventListener('click',()=>{const a=crypto.getRandomValues(new Uint8Array(32));$('geminiToken').value=Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');geminiSetStatus('已產生密碼，請複製到 Cloudflare 的 KIROKU_TOKEN Secret。');});$('geminiCopy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('geminiToken').value);toast('已複製連線密碼');}catch(_){$('geminiToken').type='text';$('geminiToken').select();toast('請長按複製密碼');}});$('geminiShow').addEventListener('click',()=>{$('geminiToken').type=$('geminiToken').type==='password'?'text':'password';});$('geminiSave').addEventListener('click',async()=>{const btn=$('geminiSave');btn.disabled=true;try{const c=geminiSettings();const status=await geminiRequest('/status',null,c);geminiConfig=c;if($('geminiRemember').checked)localStorage.setItem(geminiLocalKey,JSON.stringify(c));else localStorage.removeItem(geminiLocalKey);geminiSetStatus('中繼已連通（未呼叫 Gemini） · '+(status.relayVersion||'舊版中繼')+' · '+geminiQuota(status));}catch(e){geminiSetStatus('設定未完成：'+e.message);}finally{btn.disabled=false;}});$('geminiForget').addEventListener('click',()=>{geminiConfig={url:'',token:''};localStorage.removeItem(geminiLocalKey);$('geminiURL').value='';$('geminiToken').value='';$('geminiRemember').checked=false;geminiSetStatus('本機連線設定已清除');});for(const k of ['recipe','receipt'])geminiPanel(k);}

// AI First: a single dialog switches between input, library, and the existing editor.
const HUB_KEYS=['calories','proteinG','carbG','fatG','sugarG','fiberG'];
const HUB_LABELS={calories:'熱量',proteinG:'蛋白質',carbG:'碳水化合物',fatG:'脂肪',sugarG:'糖',fiberG:'膳食纖維'};
let hubFiles=[],hubItems=[],hubContext=null,hubActive=null,hubTab='ai';
function showMealForm(){captureEditorOrigin();$('txHub').hidden=true;$('mealHub').hidden=true;$('entryForm').hidden=false;$('editor').scrollTop=0;}
function setHubTab(tab){hubTab=tab;for(const t of ['ai','fav','manual'])$('hub-'+t).hidden=t!==tab;for(const b of document.querySelectorAll('[data-hub-tab]'))b.setAttribute('aria-pressed',String(b.dataset.hubTab===tab));}
function openMealHub(){if(!$('editor').open||!qdMealSlot)qdMealSlot=qdTimeSlot();captureEditorOrigin();$('txHub').hidden=true;state.editor=null;if(!hubItems.length&&!hubFiles.length&&!$('hubText').value.trim()){$('hubBasis').value=personal().basis;$('hubSplit').checked=personal().split;$('hubPhotoControls').hidden=personal().basis==='official';}$('entryForm').hidden=true;$('mealHub').hidden=false;$('hubDate').textContent='紀錄日期：'+state.day;setHubTab(hubItems.length||hubFiles.length||$('hubText').value?'ai':navigator.onLine===false?(state.favorites.length?'fav':'manual'):'ai');renderHubPending();renderHubMatches();if(!$('editor').open)$('editor').showModal();$('editor').scrollTop=0;}
function hubSlot(name,slot,fallback=qdTimeSlot()){if(slot==='咖啡／手搖飲'||/拿鐵|咖啡|手搖|奶茶|紅茶|綠茶|烏龍茶|美式咖啡|氣泡飲|果汁|可可飲/.test(name))return '咖啡／手搖飲';return SLOTS.includes(fallback)?fallback:qdTimeSlot();}
function hubNumber(v,k){if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>(k==='calories'?20000:k==='proteinG'?2000:20000))return null;return Math.round(v*100)/100;}
function normalizeHubItems(raw,ctx){const items=Array.isArray(raw?.items)?raw.items:raw&&typeof raw==='object'?[raw]:[];if(!items.length||items.length>8||(!ctx.split&&items.length>1))throw Error('分析未回傳有效食物項目，請手動新增');return items.map(r=>{if(!r||typeof r!=='object'||Array.isArray(r))throw Error('食物格式不正確');const d={name:truncate(typeof r.name==='string'?r.name:'',80),portion:truncate(typeof r.portion==='string'?r.portion:'',80),date:ctx.date,slot:hubSlot(String(r.name||''),r.slot,ctx.defaultSlot),notes:truncate(typeof r.notes==='string'?r.notes:'',600),fieldSources:{}};for(const k of HUB_KEYS){d[k]=hubNumber(r[k],k);const s=r.fieldSources?.[k];d.fieldSources[k]=d[k]===null?'unknown':s==='label'&&ctx.hasPhotos?'label':s==='official'&&ctx.search&&ctx.sources.length?'official':'estimate';}return {draft:d,base:{...d},fields:null,factor:1};});}
function nutritionWarnings(d){const warnings=[];if(d.carbG!=null&&d.sugarG!=null&&d.sugarG>d.carbG+.1)warnings.push('糖量不能高於總碳水');if(d.carbG!=null&&d.fiberG!=null&&d.fiberG>d.carbG+.1)warnings.push('膳食纖維高於總碳水，請核對標示基準');if([d.calories,d.proteinG,d.carbG,d.fatG].every(v=>v!=null)){const approx=4*d.proteinG+4*d.carbG+9*d.fatG;if(Math.abs(d.calories-approx)>Math.max(50,d.calories*.25))warnings.push('熱量與三大營養素換算差距較大，請核對');}return warnings;}
function renderHubPhotos(){const area=$('hubPhotos');area.replaceChildren();hubFiles.forEach((f,i)=>{const row=document.createElement('div');row.className='row-split';const label=document.createElement('span');label.textContent=f.name||'照片 '+(i+1);const b=document.createElement('button');b.type='button';b.className='text-button';b.textContent='移除';b.disabled=geminiBusy;b.onclick=()=>{hubFiles.splice(i,1);renderHubPhotos();};row.append(label,b);area.append(row);});}
function addHubFiles(files){const incoming=[...files];if(hubFiles.length+incoming.length>3){$('hubStatus').textContent='最多同時分析 3 張照片，請先移除多餘照片。';return;}if(incoming.some(f=>!f.type.startsWith('image/')||f.size>25*1024*1024)){$('hubStatus').textContent='請選擇每張 25 MB 以內的圖片。';return;}hubFiles.push(...incoming);renderHubPhotos();}
function clearHubDraft(){hubItems=[];hubActive=null;hubContext=null;hubFiles=[];$('hubText').value='';$('hubBasis').value=personal().basis;$('hubPhotoControls').hidden=personal().basis==='official';$('hubSplit').checked=personal().split;$('hubStatus').textContent='';renderHubPhotos();renderHubPending();renderHubMatches();}
function renderHubMatches(){const q=favoriteNameKey($('hubText').value);const box=$('hubMatches');box.replaceChildren();if(q.length<2)return;const matches=state.favorites.filter(f=>{const k=favoriteNameKey(f.name);return k.length>=2&&(q.includes(k)||k.includes(q)||similarFood(q,k));}).slice(0,3);if(!matches.length)return;const p=document.createElement('p');p.className='hint';p.textContent='可能已有常用食物，可直接沿用，不消耗 API：';box.append(p);for(const f of matches){const b=document.createElement('button');b.type='button';b.className='secondary-btn full-btn';b.textContent=f.name+' · '+numFmt(f.calories)+' kcal';b.onclick=()=>quickFavorite(f.id);box.append(b);}}
function renderHubPending(){const box=$('hubPending');box.replaceChildren();persistHub();if(!hubItems.length)return;const title=document.createElement('p');title.className='hint';title.textContent='尚未儲存 '+hubItems.length+' 筆 · 原選日期 '+hubContext.date;box.append(title);for(const item of hubItems){const row=document.createElement('div');row.className='row-split hub-pending-row';const b=document.createElement('button');b.type='button';b.className='secondary-btn';b.textContent=(item.draft.name||'待命名食物')+' · '+(item.draft.calories==null?'待補熱量':item.draft.calories+' kcal')+' →';b.onclick=()=>reviewHubItem(item);const skip=document.createElement('button');skip.type='button';skip.className='text-button';skip.textContent='略過';skip.onclick=()=>{if(confirm('略過這筆待確認食物？不影響已儲存紀錄。')){hubItems=hubItems.filter(x=>x!==item);if(!hubItems.length)clearHubDraft();else renderHubPending();}};row.append(b,skip);box.append(row);}if(hubItems.length>1)renderBatchControls(box);}
function formNutrition(){const d={};for(const k of HUB_KEYS){const v=$('f-'+k)?.value;d[k]=v==null||v===''?null:Number(v);}return d;}
function rememberHubEdits(){if(!hubActive||state.editor?.type!=='meal')return;const item=hubActive;const f=$('entryForm');item.fields={};for(const input of f.querySelectorAll('input[name],select[name],textarea[name]')){if(input.type==='checkbox')item.fields[input.name]={checked:input.checked};else if(input.type==='radio'){if(input.checked)item.fields[input.name]={value:input.value};}else item.fields[input.name]={value:input.value};}for(const k of ['name','portion','date','slot'])item.draft[k]=getF(f,k);Object.assign(item.draft,formNutrition());hubActive=null;persistHub();}
function completeHubItem(){if(!hubActive)return false;hubItems=hubItems.filter(x=>x!==hubActive);hubActive=null;if(!hubItems.length){clearHubDraft();return false;}return true;}
function reviewHubItem(item){if(geminiBusy||!hubItems.includes(item))return;hubActive=item;openEditor('meal',null,{aiDraft:item.draft});$('modalTitle').textContent='確認飲食紀錄';if(item.fields){for(const [k,v] of Object.entries(item.fields)){const el=$('entryForm').elements.namedItem(k);if(!el)continue;if('checked'in v)el.checked=v.checked;else el.value=v.value;}if($('entryForm').elements.namedItem('linkExpense')?.checked){$('mealLinkFields').hidden=false;$('mealLinkFields').closest('details').open=true;$('mealLinkCard').hidden=getF($('entryForm'),'linkMethod')!=='信用卡';}qdUpdateMealLink();}const top=document.createElement('div');top.className='hub-review';top.innerHTML='<p class="hint">AI 分析完成 · 請核對後儲存。缺少的熱量或蛋白質請自行補足。</p><div class="hub-base-info"><strong>AI 已分析份量：'+esc(item.base.portion||'未說明，請核對')+'</strong><p class="tiny">若已說明吃多少，AI 已依該份量估算，維持 1 倍即可。只有要再調整時才選其他倍率。</p></div><div class="v2-chips hub-scale"><span class="tiny" id="hubRatioStatus">目前 '+numFmt(item.factor)+' 倍（相對於 AI 分析份量）</span>'+[.25,.5,.75,1,1.5,2].map(v=>`<button type="button" class="secondary-btn" data-hub-factor="${v}" aria-pressed="${item.factor===v}">${v} 倍</button>`).join('')+'</div><p class="hub-warning" id="hubWarning" role="status"></p>';const warn=()=>{const a=nutritionWarnings(formNutrition());$('hubWarning').textContent=a.join('；');};$('modalFields').prepend(top);for(const k of HUB_KEYS){const input=$('f-'+k);if(!input)continue;const label=document.createElement('small');label.className='hub-source';const names={unknown:'未取得，請補足',label:'照片標示（AI 辨識）',official:'AI 判定原廠資料（待核對）',estimate:'AI 估算'};label.textContent=item.draft[k]!==item.base[k]?'已調整／比例換算':names[item.base.fieldSources[k]];input.after(label);input.addEventListener('input',()=>{label.textContent='已手動修改';warn();});}
 const details=document.createElement('details');details.className='v2-editor-extra';const summary=document.createElement('summary');summary.textContent='分析依據與資料來源';details.append(summary);const notes=document.createElement('p');notes.className='hint';notes.textContent=[item.base.notes,hubContext?.notes].filter(Boolean).join('；')||'無額外分析說明。';details.append(notes);const sources=document.createElement('div');sources.className='gemini-sources';geminiSources(sources,hubContext||{});const frame=sources.querySelector('iframe');details.append(sources);$('modalFields').append(details);if(frame)$('modalFields').append(frame);if(hubContext?.search&&!hubContext.sources.length){const p=document.createElement('p');p.className='tiny';p.textContent='未取得可查證來源，不能視為已核實的官方資料。';details.append(p);}const back=document.createElement('button');back.type='button';back.className='text-button';back.textContent='返回新增／待確認清單';back.onclick=()=>{rememberHubEdits();openMealHub();};top.prepend(back);if(hubItems.length>1)$('saveEntry').textContent='儲存這筆・下一項';top.querySelectorAll('[data-hub-factor]').forEach(b=>{b.onclick=()=>{const prior=formNutrition();const expectedPortion=item.factor===1?item.base.portion:`${item.factor} × ${item.base.portion||'原分析份量'}`;const edited=HUB_KEYS.some(k=>prior[k]!== (item.base[k]==null?null:Math.round(item.base[k]*item.factor*100)/100))||$('f-portion').value!==expectedPortion;if(edited&&!confirm('按原分析數值重新換算份量？會覆蓋目前營養數字與份量的手動修改。'))return;const f=Number(b.dataset.hubFactor);item.factor=f;top.querySelectorAll('[data-hub-factor]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));for(const k of HUB_KEYS){const n=item.base[k];$('f-'+k).value=n==null?'':String(Math.round(n*f*100)/100);$('f-'+k).dispatchEvent(new Event('input'));$('f-'+k).nextElementSibling.textContent=n==null?'未取得，請補足':({label:'照片標示（AI 辨識）',official:'AI 判定原廠資料（待核對）',estimate:'AI 估算',unknown:'來源未明'})[item.base.fieldSources[k]]+(f===1?'':' · '+f+' 倍換算');}$('f-portion').value=f===1?item.base.portion:`${f} × ${item.base.portion||'原分析份量'}`;if($('personalFactor'))$('personalFactor').value=f;if($('hubRatioStatus'))$('hubRatioStatus').textContent='目前 '+numFmt(f)+' 倍（相對於 AI 分析份量）';warn();};});warn();addCustomRatio(top,item,warn);$('editor').scrollTop=0;}
async function runHub(){if(geminiBusy)return;const out=$('hubStatus'),text=$('hubText').value.trim(),basis=$('hubBasis').value,split=$('hubSplit').checked;const files=[...hubFiles];if(!text&&!files.length){out.textContent='請拍照或輸入商品名稱。';return;}if(basis==='label'&&!files.length){out.textContent='請拍攝營養標示。';return;}const search=basis==='official'||(basis==='auto'&&!files.length);if(search&&!text){out.textContent='請輸入商品名稱、規格及食用份量。';return;}if(hubItems.length&&!confirm('開始新分析會取代尚未儲存的分析草稿，繼續？'))return;if(!geminiConfig.url||navigator.onLine===false){out.textContent='尚未連線或目前離線，可使用常用食物及手動新增。';return;}if(!confirm(search?'只送出本次商品文字給 Gemini 及 Google 搜尋，不傳照片。請勿輸入個資。繼續？':`將本次 ${files.length} 張照片及補充文字傳至 Cloudflare 與 Gemini，不傳送其他紀錄。繼續？`))return;const date=state.day,defaultSlot=qdNewSlot();if(!validDate(date)){out.textContent='請先選擇有效的飲食日期。';return;}geminiBusy=true;const controls=['hubRun','hubCamera','hubFiles','hubText','hubBasis','hubSplit','hubClear'].map($);controls.forEach(x=>x.disabled=true);renderHubPhotos();out.textContent='分析中…';let ready=null;try{const status=await geminiRequest('/status');if(status.mealV2!==true)throw Error('中繼仍為舊版，請先部署 Worker v2.4.2（本次未呼叫 Gemini）');let images=search?[]:await Promise.all(files.map(f=>geminiImage(f,1600,.85)));if(images.reduce((n,x)=>n+x.length,0)>4400000)images=await Promise.all(files.map(f=>geminiImage(f,1000,.72)));if(images.reduce((n,x)=>n+x.length,0)>4400000)throw Error('照片總大小過大，請減少照片');const r=await geminiRequest('/analyze',{kind:'meal',text,model:'flash',search,mealV2:true,basis,split,images});const ctx={date,defaultSlot,search,split,hasPhotos:!!images.length,sources:Array.isArray(r.sources)?r.sources:[],suggestions:r.suggestions||'',notes:truncate(r.result?.notes||'',120)};const result=normalizeHubItems(r.result,ctx);hubContext=ctx;hubItems=result;out.textContent='分析完成 · '+geminiQuota(r.quota);geminiSetStatus((r.relayVersion||'')+' · '+geminiQuota(r.quota));renderHubPending();ready=result[0];}catch(e){out.textContent='分析未完成：'+e.message+'。照片及文字已保留。';}finally{geminiBusy=false;controls.forEach(x=>x.disabled=false);renderHubPhotos();}persistHub();if(ready&&hubItems.length===1&&$('editor').open&&!$('mealHub').hidden&&hubTab==='ai')reviewHubItem(ready);}
function setupMealHub(){for(const b of document.querySelectorAll('[data-hub-tab]'))b.addEventListener('click',()=>setHubTab(b.dataset.hubTab));$('hubManual').addEventListener('click',()=>openEditor('meal'));for(const id of ['hubCamera','hubFiles']){const picker=$(id);picker.addEventListener('cancel',e=>{e.stopPropagation();});picker.addEventListener('change',e=>{if(e.target.files?.length)addHubFiles(e.target.files);e.target.value='';});}$('hubText').addEventListener('input',renderHubMatches);$('hubRun').addEventListener('click',runHub);$('hubClear').addEventListener('click',()=>{if(confirm('清除本次未儲存草稿及照片？'))clearHubDraft();});$('hubBasis').addEventListener('change',()=>{$('hubPhotoControls').hidden=$('hubBasis').value==='official';$('hubStatus').textContent=$('hubBasis').value==='official'?'官方模式只傳文字；已選照片將保留但不送出。':'';});$('geminiDiagnose').addEventListener('click',async()=>{if(geminiBusy||!confirm('將呼叫 Gemini 1 次進行無個資測試，會計入用量。繼續？'))return;geminiBusy=true;$('geminiDiagnose').disabled=true;try{const s=await geminiRequest('/status');geminiSetStatus('中繼 '+(s.relayVersion||'舊版')+' · 密碼及 D1 正常 · Gemini 測試中');const r=await geminiRequest('/analyze',{kind:'meal',text:'測試：白開水 100ml',image:'',model:'flash',search:false});geminiSetStatus('中繼 '+(s.relayVersion||'舊版')+' · Gemini 回傳成功（未測圖片或搜尋） · '+geminiQuota(r.quota));}catch(e){geminiSetStatus('診斷：'+e.message);}finally{geminiBusy=false;$('geminiDiagnose').disabled=false;}});}

// v2.5 Personal Edition: local preferences and draft storage; never transmit them.
let moneyPrivate=false,lastQuota=null,personalDate=localDay(),txHubDate='',txHubType='expense',batchBusy=false;
const PERSONAL_THEMES=[['strawberry','草莓牛奶與水藍','#FAF7F6','#DBE7F3','#F2DCE1','#A16B7B'],['blue','晨霧水藍','#F3F6FA','#DCE7F2','#E8EEF5','#55789C'],['rose','奶霜玫瑰','#FBF5F3','#F0DAD9','#F5E6E8','#9A6570'],['lemon','奶油檸檬','#FAF9F0','#F4E9AE','#EEEBD9','#826B28'],['oat','燕麥奶茶','#F8F5F0','#E9E0D4','#E6DDD2','#806A55'],['grey','珍珠霧灰','#F5F5F6','#E4E6EA','#EEEFF1','#616D80'],['classic','經典 KIROKU','#F8F6F0','#E6EBDD','#F2E5D6','#586C56']];
const HOME_KEYS={overview:'今日總覽',backup:'備份狀態',injection:'施打提醒',weight:'體重與同步',quick:'快速記一筆',food:'今日飲食',weekly:'七天洞察',bills:'待繳帳單'};
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x||{},k);
function cleanPersonal(v){const d=v&&typeof v==='object'?v:{};const keys=Object.keys(HOME_KEYS),order=[...new Set((Array.isArray(d.order)?d.order:[]).filter(x=>keys.includes(x)))];for(const k of keys)if(!order.includes(k))order.push(k);return {theme:PERSONAL_THEMES.some(t=>t[0]===d.theme)?d.theme:'strawberry',font:['small','normal','large'].includes(d.font)?d.font:'normal',density:d.density==='compact'?'compact':'normal',privacy:d.privacy===true,basis:['auto','label','photo','official'].includes(d.basis)?d.basis:'auto',split:d.split===true,injectionMarks:d.injectionMarks===true,order,hidden:[...new Set((Array.isArray(d.hidden)?d.hidden:['bills']).filter(k=>keys.includes(k)&&!['backup','injection'].includes(k)))]};}
function personal(){return cleanPersonal(currentSettings().personal);}
function applyPersonal(){const p=personal();const root=document.documentElement;root.dataset.theme=p.theme;root.dataset.font=p.font;root.dataset.density=p.density;root.dataset.privacy=String(p.privacy);moneyPrivate=p.privacy;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',PERSONAL_THEMES.find(t=>t[0]===p.theme)[2]);}
let prefQueue=Promise.resolve();function changePersonal(patch){prefQueue=prefQueue.catch(()=>{}).then(()=>saveSettings({personal:cleanPersonal({...personal(),...patch})})).catch(e=>toast(e.message));return prefQueue;}
function groupHome(){const page=$('page-home');if($('personalHomeGroups'))return;const div=document.createElement('div');div.id='personalHomeGroups';page.append(div);const groups={overview:[page.querySelector('.hero-grid')],backup:[$('homeBackupAlert')],injection:[$('homeInjectionAlert')],weight:[page.querySelector('.gentle-card'),page.querySelector('.today-status')],quick:[page.querySelector('.quick-grid')?.previousElementSibling,page.querySelector('.quick-grid')],food:[$('homeMealList')?.previousElementSibling,$('homeMealList')],weekly:[$('weeklyReview')],bills:[]};for(const [k,nodes] of Object.entries(groups)){const section=document.createElement('div');section.id='personal-home-'+k;section.className='personal-home-group';for(const node of nodes)if(node)section.append(node);if(k==='bills')section.innerHTML='<article class="card"><h2>信用卡待繳帳單</h2><div id="personalDue"></div></article>';div.append(section);}}
function renderHomePrefs(){groupHome();const p=personal();for(const k of p.order){const el=$('personal-home-'+k);if(el){el.hidden=p.hidden.includes(k);$('personalHomeGroups').append(el);}}const due=$('personalDue');if(due){const bills=state.billChecks.filter(b=>Number.isSafeInteger(b.paidCents)&&b.paidCents<b.actualCents).sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));due.innerHTML=bills.length?bills.slice(0,6).map(b=>`<button class="compact-daily-row" type="button" data-bill-card="${esc(b.cardId)}" data-bill-month="${esc(b.month)}"><span>${esc(cardFor(b.cardId)?cardLabel(cardFor(b.cardId)):'信用卡')} · ${esc(b.dueDate||b.month)}</span><strong>${fmtMoney(b.actualCents-(b.paidCents||0))}</strong></button>`).join(''):'<p class="hint">沒有已標記待繳的帳單；未填繳款狀態的舊帳單請另行核對。</p>';}
 const list=$('personalHomeList');list.replaceChildren();for(const [i,k] of p.order.entries()){const row=document.createElement('div');row.className='row-split';const label=document.createElement('label');label.className='check-row';const check=document.createElement('input');check.type='checkbox';check.checked=!p.hidden.includes(k);check.disabled=['backup','injection'].includes(k);check.onchange=()=>changePersonal({hidden:check.checked?p.hidden.filter(x=>x!==k):[...p.hidden,k]});label.append(check,HOME_KEYS[k]);row.append(label);for(const n of [-1,1]){const b=document.createElement('button');b.type='button';b.className='secondary-btn';b.textContent=n<0?'↑':'↓';b.disabled=i+n<0||i+n>=p.order.length;b.onclick=()=>{const o=[...p.order];[o[i],o[i+n]]=[o[i+n],o[i]];changePersonal({order:o});};row.append(b);}list.append(row);}}
function renderPersonal(){const p=personal();$('personalFont').value=p.font;$('personalDensity').value=p.density;$('personalPrivacy').checked=p.privacy;$('personalBasis').value=p.basis;$('personalSplit').checked=p.split;$('personalInjection').checked=p.injectionMarks;$('personalInjectionLegend').hidden=activeBodyMetric!=='weight'||!p.injectionMarks;for(const b of $('personalThemes').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.theme===p.theme));renderHomePrefs();renderFitState();renderGoal();renderDining();renderGlobalSearch();renderQuota();}
function renderFitState(){const w=state.weights.find(x=>x.date===localDay()),at=currentSettings().fitdaysLastAt,done=w?.source==='fitdays-import';const el=$('personalFitdays');el.textContent=(done?'✓ 今日已同步':w?'今日已有體重紀錄（來源未標記）':'今日尚未匯入')+(at?' · 最近匯入 '+new Date(at).toLocaleString('zh-TW'):'');$('personalPaste').textContent=done?'再次匯入':'貼上捷徑資料';$('personalPaste').classList.toggle('secondary-btn',done);$('personalPaste').classList.toggle('primary-btn',!done);}
function renderGoal(){const s=currentSettings(),w=latestWeight(),el=$('personalGoalContent');if(!w||!Number.isFinite(s.startKg)||!Number.isFinite(s.targetKg)||s.startKg===s.targetKg){el.innerHTML='<p class="hint">設定起始與目標體重後顯示進度。</p><button type="button" class="text-button" data-add="target">設定目標 →</button>';return;}const progress=(w.kg-s.startKg)/(s.targetKg-s.startKg)*100;el.innerHTML=`<div class="row-split"><span>起始 ${numFmt(s.startKg)} kg → 目標 ${numFmt(s.targetKg)} kg</span><strong>${Math.round(Math.max(0,Math.min(100,progress)))}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${Math.max(0,Math.min(100,progress))}%"></div></div><p class="hint">目前 ${numFmt(w.kg)} kg · 與起始差 ${numFmt(w.kg-s.startKg)} kg · 與目標差 ${numFmt(Math.abs(w.kg-s.targetKg))} kg</p><button type="button" class="text-button" data-add="target">修改起始與目標 →</button>`;}
function renderDining(){const m=state.month,meals=state.meals.filter(x=>x.date.startsWith(m)),tx=state.transactions.filter(t=>t.date.startsWith(m)&&t.type==='expense'),food=tx.filter(t=>/餐飲|飲料|咖啡|食物|外食/.test(t.category)),linked=new Set(meals.map(x=>x.linkedTxId).filter(Boolean)),match=tx.filter(t=>linked.has(t.id)),bevs=meals.filter(x=>x.slot==='咖啡／手搖飲');$('personalDiningContent').innerHTML=`<p class="hint">${esc(m)} · 分類含餐飲、飲料、咖啡、食物、外食；與飲食連結資料另計，不重複加總。</p><div class="row-split"><span>餐飲類支出</span><strong>${fmtMoney(sumCents(food))}</strong></div><div class="row-split"><span>已連結支出（${match.length} 筆）</span><strong>${fmtMoney(sumCents(match))}</strong></div><div class="row-split"><span>平均每筆已連結支出</span><strong>${match.length?fmtMoney(sumCents(match)/match.length):'—'}</strong></div><p class="hint">飲食 ${meals.length} 筆 · 咖啡／手搖飲 ${bevs.length} 筆（不是杯數）</p>`;}
function renderGlobalSearch(){const q=$('personalQuery').value.trim().toLocaleLowerCase();const el=$('personalResults');if(!q){el.textContent='輸入關鍵字即可搜尋本機紀錄。';return;}const rows=[...state.transactions.map(r=>({r,type:'tx',name:r.title,more:r.category+' '+r.note+' '+r.date})),...state.meals.map(r=>({r,type:'meal',name:r.name,more:r.portion+' '+r.date})),...state.favorites.map(r=>({r,type:'favorite',name:r.name,more:r.portion})),...state.recipes.map(r=>({r,type:'recipe',name:r.name,more:r.ingredients.map(i=>i.name).join(' ')}))].filter(x=>(x.name+' '+x.more).toLocaleLowerCase().includes(q));el.innerHTML=`<p class="hint">${rows.length} 筆 · 最多顯示 40 筆</p>`+rows.slice(0,40).map(x=>`<button type="button" class="compact-daily-row" data-edit="${x.type}:${esc(x.r.id)}"><span>${esc(x.name)}</span><small>${({tx:'收支',meal:'飲食',favorite:'常用',recipe:'食譜'})[x.type]} ${esc(x.r.date||'')}</small></button>`).join('');}
function renderQuota(){const e=$('personalQuotaText');if(!e||!lastQuota)return;e.textContent=`今日 ${lastQuota.dailyUsed}/${lastQuota.dailyLimit} 次 · 本月 ${lastQuota.monthlyUsed}/${lastQuota.monthlyLimit} 次；模型費用情境估算 US$ ${(lastQuota.monthlyUsed*.00975).toFixed(2)}（約 NT$ ${Math.round(lastQuota.monthlyUsed*.00975*32)}） · 更新 ${new Date(lastQuota.at).toLocaleString('zh-TW')}`;}
function paymentFields(p,date){if(date&&!validDate(date))throw Error('繳款日期格式不正確');if(p===''){if(date)throw Error('有繳款日期時請填已繳金額');return {};}return {paidCents:moneyParse(p,true),paidDate:date||''};}
function cleanPayment(r){const out={};if(own(r,'paidCents')){if(!Number.isSafeInteger(r.paidCents)||r.paidCents<0||r.paidCents>99999999999)throw Error('已繳金額無效');out.paidCents=r.paidCents;}if(r.paidDate){if(!validDate(r.paidDate))throw Error('繳款日期無效');out.paidDate=r.paidDate;}else if(own(r,'paidDate'))out.paidDate='';return out;}
function paymentDisplay(r){if(!Number.isSafeInteger(r.paidCents))return '<p class="hint">尚未記錄繳款狀態；修改帳單可填累計已繳金額（待繳請填 0）。</p>';const p=r.paidCents;return `<p class="hint"><strong>${p>=r.actualCents?'已繳清':p>0?'部分繳款':'待繳'}</strong> · 已繳 ${fmtMoney(p)} · 尚待 ${fmtMoney(Math.max(0,r.actualCents-p))}${r.paidDate?' · '+esc(r.paidDate):''}</p>`;}
function cleanNutritionSource(r){const fields={};for(const k of HUB_KEYS){const v=r?.fields?.[k];if(['unknown','label','official','estimate','manual','scaled'].includes(v))fields[k]=v;}const sources=(Array.isArray(r?.sources)?r.sources:[]).slice(0,10).flatMap(s=>{try{const u=new URL(s.url);return u.protocol==='https:'?[{url:u.href.slice(0,1500),title:truncate(s.title,160)}]:[];}catch(_){return [];}});return {fields,notes:truncate(r?.notes,600),sources,basePortion:truncate(r?.basePortion,80),factor:Number.isFinite(r?.factor)&&r.factor>0?r.factor:1};}
function sourceForItem(item,record){const fields={};for(const k of HUB_KEYS){const expected=item.base[k]==null?null:Math.round(item.base[k]*item.factor*100)/100;fields[k]=record[k]==null?'unknown':Math.abs(record[k]-expected)<.00001&&expected!=null?(item.base.fieldSources[k]||'estimate'):'manual';}return cleanNutritionSource({fields,notes:item.base.notes,sources:hubContext?.sources,basePortion:item.base.portion,factor:item.factor});}
function sourceForExisting(before,record){const s=cleanNutritionSource(before.nutritionSource);for(const k of HUB_KEYS)if((before[k]??null)!==(record[k]??null))s.fields[k]=record[k]==null?'unknown':'manual';return s;}
function sourceDetails(r){const s=cleanNutritionSource(r),names={label:'照片標示（AI 辨識）',official:'原廠待核對',estimate:'AI 估算',manual:'手動修改',scaled:'比例換算',unknown:'未知'};return `<details class="v2-editor-extra"><summary>營養資料來源</summary><p class="hint">${Object.entries(s.fields).map(([k,v])=>esc(HUB_LABELS[k])+': '+names[v]).join(' · ')}${s.factor!==1?' · 初次 AI 確認倍率 × '+numFmt(s.factor):''}</p><p class="hint">${esc(s.notes)}</p>${s.sources.map(x=>`<a class="text-button" target="_blank" rel="noopener noreferrer" href="${esc(x.url)}">${esc(x.title||'來源')} ↗</a>`).join('')}</details>`;}
function existingExpenseField(day){const rows=state.transactions.filter(t=>t.date===day&&t.type==='expense').sort(byDateDesc);return `<details class="v2-editor-extra"><summary>連結既有支出（選填）</summary><label for="f-existingExpense">${esc(day)} 的支出</label><select class="select-input" name="existingExpense" id="f-existingExpense"><option value="">不連結</option>${rows.map(t=>`<option value="${esc(t.id)}">${esc(t.title)} · ${fmtMoney(t.amountCents)}</option>`).join('')}</select><p class="tiny">只建立關聯，不新增支出。多道食物可共用同一筆支出。</p></details>`;}
function similarFoodKey(s){return String(s||'').normalize('NFKC').toLocaleLowerCase('zh-TW').replace(/[\s\p{P}\p{S}]/gu,'').replace(/(?:letscafe|lets咖啡)/g,'');}
function similarFood(a,b){const x=similarFoodKey(a),y=similarFoodKey(b);return !!x&&!!y&&(x===y||(Math.min(x.length,y.length)>=4&&(x.includes(y)||y.includes(x))));}
function duplicateMeal(r){return state.meals.some(m=>m.date===r.date&&m.slot===r.slot&&similarFood(m.name,r.name));}
const DRAFT_KEY='kiroku-meal-draft-v2';
function persistHub(){try{if(!hubItems.length&&!$('hubText').value.trim()){localStorage.removeItem(DRAFT_KEY);return;}const snapshot={items:hubItems,context:hubContext?{...hubContext,suggestions:''}:null,text:$('hubText').value,basis:$('hubBasis').value,split:$('hubSplit').checked};localStorage.setItem(DRAFT_KEY,JSON.stringify(snapshot));}catch(_){}}
function restoreHub(){try{const d=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');if(!d)return;$('hubText').value=typeof d.text==='string'?d.text.slice(0,1800):'';if(['auto','label','photo','official'].includes(d.basis))$('hubBasis').value=d.basis;$('hubSplit').checked=d.split===true;$('hubPhotoControls').hidden=$('hubBasis').value==='official';if(d.context&&validDate(d.context.date)&&Array.isArray(d.items)&&d.items.length<=8){hubContext=d.context;hubItems=d.items.filter(x=>x?.draft&&x?.base&&typeof x.draft.name==='string');}$('hubStatus').textContent='已恢復文字／分析草稿；照片需重新選擇。';}catch(_){}}
function addCustomRatio(top,item,warn){const div=document.createElement('details');div.className='portion-advanced';div.innerHTML='<summary>自訂倍率／重量</summary><div class="form-grid"><label>自訂倍率<input id="personalFactor" class="select-input" type="number" min="0.01" max="100" step="0.01" inputmode="decimal" value="'+item.factor+'"></label><label>換算<input id="personalGrams" class="select-input" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="實際克數"></label><button type="button" class="secondary-btn" id="personalFactorApply">套用倍率</button><button type="button" class="secondary-btn" id="personalGramsApply">依克數換算</button></div>';top.append(div);const apply=f=>{try{const n=scaledNutrition(item.base,f);if(!confirm('按原分析數值換算，會覆蓋目前手動數字。繼續？'))return;item.factor=f;for(const k of HUB_KEYS){$('f-'+k).value=n[k]==null?'':String(Math.round(n[k]*100)/100);$('f-'+k).nextElementSibling.textContent=n[k]==null?'未取得':'原分析 × '+numFmt(f);}$('f-portion').value=f===1?item.base.portion:`${numFmt(f)} × ${item.base.portion||'原分析份量'}`;top.querySelectorAll('[data-hub-factor]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.hubFactor)===f)));$('personalFactor').value=f;if($('hubRatioStatus'))$('hubRatioStatus').textContent='目前 '+numFmt(f)+' 倍（相對於 AI 分析份量）';warn();}catch(e){$('hubWarning').textContent=e.message;}};$('personalFactorApply').onclick=()=>apply(Number($('personalFactor').value));$('personalGramsApply').onclick=()=>{const m=item.base.portion?.match(/(\d+(?:\.\d+)?)\s*(?:克|g\b)/i);if(!m||Number(m[1])<=0){$('hubWarning').textContent='原分析份量沒有明確克數，請用倍率。';return;}apply(Number($('personalGrams').value)/Number(m[1]));};}
function renderBatchControls(box){const wrap=document.createElement('div');wrap.className='card';wrap.innerHTML='<h3>整餐確認</h3><p class="tiny">請先核對每道食物，勾選需儲存的項目；需要修改請點上方該筆。</p><div id="personalBatchRows"></div><div id="personalBatchTotals" class="hint"></div><div id="personalBatchLink"></div><button type="button" class="primary-btn full-btn" id="personalBatchSave">一次儲存選取項目</button><p class="hint" id="personalBatchError" role="alert"></p>';box.append(wrap);const rows=$('personalBatchRows');for(const [i,it] of hubItems.entries()){const row=document.createElement('label');row.className='check-row';const cb=document.createElement('input');cb.type='checkbox';cb.checked=true;cb.dataset.batchIndex=i;cb.onchange=total;row.append(cb,`${it.draft.name||'待命名'} · ${it.draft.portion||'份量待確認'} · ${it.draft.calories??'未知'} kcal`);rows.append(row);const ratios=document.createElement('div');ratios.className='v2-chips personal-batch-ratios';const val=document.createElement('input');val.type='number';val.min='.01';val.max='100';val.step='.01';val.value=it.factor;val.setAttribute('aria-label','食用倍率');const btn=document.createElement('button');btn.type='button';btn.className='secondary-btn';btn.textContent='套用倍率';btn.onclick=()=>{try{const f=Number(val.value),n=scaledNutrition(it.base,f);if(it.fields&&!confirm('重新換算會覆蓋該項已修改的營養數字，繼續？'))return;it.factor=f;for(const k of HUB_KEYS)it.draft[k]=n[k]==null?null:Math.round(n[k]*100)/100;it.draft.portion=f===1?it.base.portion:`${numFmt(f)} × ${it.base.portion||'原分析份量'}`;if(it.fields){for(const k of HUB_KEYS)it.fields[k]={value:it.draft[k]??''};it.fields.portion={value:it.draft.portion};}persistHub();row.lastChild.textContent=`${it.draft.name} · ${it.draft.portion} · ${it.draft.calories??'未知'} kcal`;total();}catch(e){$('personalBatchError').textContent=e.message;}};ratios.append(val,btn);rows.append(ratios);}function selected(){return [...rows.querySelectorAll('input:checked')].map(x=>hubItems[Number(x.dataset.batchIndex)]).filter(Boolean);}function total(){const arr=selected();$('personalBatchTotals').textContent=`選取 ${arr.length} 筆 · 已知熱量 ${numFmt(arr.reduce((n,x)=>n+(x.draft.calories||0),0))} kcal · 已知蛋白質 ${numFmt(arr.reduce((n,x)=>n+(x.draft.proteinG||0),0))} g`;}
 $('personalBatchLink').innerHTML=existingExpenseField(hubContext.date)+'<details><summary>或新增整餐支出（選填）</summary><label>整餐金額（NT$）<input type="number" class="select-input" id="personalBatchAmount" min="0.01" step="0.01"></label><label>支出分類<select class="select-input" id="personalBatchCategory">'+optionList(categoryOptions('expense'),categoryOptions('expense').includes('餐飲')?'餐飲':categoryOptions('expense')[0])+'</select></label><label>付款方式<select class="select-input" id="personalBatchMethod">'+optionList(PAYMENT_METHODS,defaultCardId()?'信用卡':'現金')+'</select></label><label>信用卡<select class="select-input" id="personalBatchCard">'+cardOptions(defaultCardId())+'</select></label></details>';total();$('personalBatchSave').onclick=async()=>{if(batchBusy||editorSaving)return;const arr=selected();if(!arr.length)return;const err=$('personalBatchError');try{const now=recentTime();const records=arr.map(it=>{const d=it.draft;if(!d.name||d.calories==null||d.proteinG==null||nutritionWarnings(d).some(w=>w.includes('糖量')))throw Error('有缺漏或矛盾資料：'+d.name+'，請先編輯該項。');return validateRecord('meals',{...d,id:idNew(),createdAt:now,nutritionSource:sourceForItem(it,d),portionBasis:basisForNewMeal(d,it)});});if(records.some(duplicateMeal)&&!confirm('有相同餐別與名稱的既有紀錄，仍要新增？'))return;let existing=$('personalBatchLink').querySelector('[name=existingExpense]').value,amount=$('personalBatchAmount').value;if(existing&&amount)throw Error('請選擇連結或新增支出其中一種');if((existing||amount)&&records.some(r=>r.date!==hubContext.date))throw Error('不同日期的食物不能共用本餐支出，請先分開儲存');if(existing&&!state.transactions.some(t=>t.id===existing&&t.type==='expense'&&t.date===hubContext.date))throw Error('既有支出已不存在');const writes=records.map(r=>['meals',r]);if(arr.some(it=>it.fields?.linkExpense?.checked||it.fields?.existingExpense?.value)&&!confirm('批次儲存使用下方整餐支出設定，個別支出設定不會另存。繼續？'))return;for(const [i,it] of arr.entries()){if(it.fields?.saveFavorite?.checked&&(!state.favorites.some(x=>similarFood(x.name,records[i].name))||confirm('已有相似常用食物 '+records[i].name+'，仍要建立？'))){const {date,linkedTxId,portionBasis,...fav}=records[i];writes.push(['favorites',{...fav,id:idNew()}]);}}if(amount){const cents=moneyParse(amount),method=$('personalBatchMethod').value,cardId=method==='信用卡'?$('personalBatchCard').value:'';if(method==='信用卡'&&(!cardId||!validCardId(cardId)))throw Error('請選擇信用卡');if(state.transactions.some(t=>t.date===hubContext.date&&t.type==='expense'&&t.amountCents===cents)&&!confirm('同日已有相同金額的支出，確定新增？'))return;existing=idNew();writes.push(['transactions',{id:existing,date:hubContext.date,type:'expense',category:$('personalBatchCategory').value,title:truncate(records.map(r=>r.name).join('、'),80),amountCents:cents,method,cardId,note:'整餐同步記帳',createdAt:now}]);}if(existing)records.forEach(r=>r.linkedTxId=existing);if(!confirm(`儲存 ${records.length} 筆飲食${amount?'及 1 筆支出':''}？`))return;batchBusy=true;$('personalBatchSave').disabled=true;await SlowDB.putMany(writes);hubItems=hubItems.filter(x=>!arr.includes(x));if(!hubItems.length)clearHubDraft();else renderHubPending();persistHub();await refresh();if(!hubItems.length)closeEditor();toast('整餐已儲存');}catch(e){err.textContent=e.message;}finally{batchBusy=false;if($('personalBatchSave'))$('personalBatchSave').disabled=false;}};}
function openTxHub(type,date){captureEditorOrigin();txHubType=type||'expense';txHubDate=date;state.editor=null;$('entryForm').hidden=true;$('mealHub').hidden=true;$('txHub').hidden=false;$('personalTxDate').textContent='紀錄日期：'+date;const unique=new Map();for(const r of [...state.transactions].sort(byDateDesc))if(!r.recurringId&&!r.installmentId&&!unique.has(txTitleKey(r)))unique.set(txTitleKey(r),r);const txUsage=recentUsage(state.transactions.filter(r=>!r.recurringId&&!r.installmentId),txTitleKey);$('personalTxList').innerHTML=[...unique.values()].sort((a,b)=>compareUsage(txUsage,txTitleKey(a),txTitleKey(b))).slice(0,12).map(r=>`<button type="button" class="compact-daily-row" data-personal-tx="${esc(r.id)}"><span>${esc(r.title)}</span><strong>${fmtMoney(r.amountCents)}</strong></button>`).join('')||'<p class="hint">尚無常用收支。</p>';if(!$('editor').open)$('editor').showModal();$('editor').scrollTop=0;}
function decorateTxForm(){
 if(state.editor?.id)return;
 const top=document.createElement('div');top.className='v2-chips';const back=document.createElement('button');back.type='button';back.className='text-button';back.textContent='其他新增方式（常用收支／AI 收據）';back.onclick=()=>{if(!allowDiscardEditor())return;openTxHub(getF($('entryForm'),'type'),$('f-date').value);};top.append(back);$('modalFields').prepend(top);
 const field=$('f-category').closest('.field'),hint=document.createElement('div');hint.className='category-suggestion';hint.hidden=true;const btn=document.createElement('button');btn.type='button';btn.className='text-button';hint.append(btn);field.append(hint);
 const update=()=>{const cat=historicalCategory($('f-title').value,getF($('entryForm'),'type'),state.transactions,[...$('f-category').options].map(o=>o.value));hint.hidden=!cat||cat===$('f-category').value;btn.textContent=cat?'建議：'+cat+'（套用）':'';btn.onclick=()=>{if(cat&&[...$('f-category').options].some(o=>o.value===cat)){$('f-category').value=cat;update();}};};
 $('f-title').addEventListener('input',update);$('entryForm').querySelectorAll('[name=type]').forEach(x=>x.addEventListener('change',()=>queueMicrotask(update)));$('f-category').addEventListener('change',update);update();
}
function rollover(){const now=localDay();if(now===personalDate)return;const prev=personalDate;personalDate=now;if(state.day===prev)state.day=now;if(state.moneyDay===prev){state.moneyDay=now;state.month=now.slice(0,7);}renderAll();updateAITarget();}
function readFold(key){try{return localStorage.getItem('kiroku-dynamic-fold-'+key)==='1';}catch(_){return false;}}
function setupPersonal(){document.addEventListener('toggle',e=>{const d=e.target;if(!d?.matches?.('details[data-card-panel],details[data-plan]')||!d.isConnected)return;const key=d.dataset.cardPanel?'card-'+d.dataset.cardPanel:'plan-'+d.dataset.plan;try{localStorage.setItem('kiroku-dynamic-fold-'+key,d.open?'1':'0');}catch(_){}},true);for(const t of PERSONAL_THEMES){const b=document.createElement('button');b.type='button';b.dataset.theme=t[0];b.className='theme-choice';b.innerHTML=`<span class="theme-swatches"><i style="background:${t[3]}"></i><i style="background:${t[4]}"></i><i style="background:${t[5]}"></i></span>${t[1]}`;b.onclick=()=>changePersonal({theme:t[0]});$('personalThemes').append(b);}for(const [id,k,cb] of [['personalFont','font'],['personalDensity','density'],['personalPrivacy','privacy',true],['personalBasis','basis'],['personalSplit','split',true],['personalInjection','injectionMarks',true]])$(id).onchange=()=>changePersonal({[k]:cb?$(id).checked:$(id).value});$('personalQuery').oninput=renderGlobalSearch;for(const [sel,dest] of [['.hero-money','money'],['.hero-food','food']]){const el=document.querySelector(sel);if(!el)continue;el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label',dest==='money'?'查看今日收支':'查看今日飲食');const jump=()=>{if(dest==='money')changeMoneyDay(localDay());else changeFoodDay(localDay());navTo(dest);};el.onclick=jump;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();jump();}};}$('personalPaste').onclick=pasteHealthClipboard;$('personalReceiptHost').append($('gemini-receipt'));$('personalTxManual').onclick=()=>openEditor('tx',null,{defaultType:txHubType,defaultDate:txHubDate});$('personalTxList').onclick=e=>{const b=e.target.closest('[data-personal-tx]');if(!b)return;const r=state.transactions.find(x=>x.id===b.dataset.personalTx);if(r)openEditor('tx',null,{copyDraft:{...r,date:txHubDate}});};const chips=document.createElement('div');chips.className='v2-chips';for(const text of ['吃完整份','飯吃一半','無糖','醬料另放']){const b=document.createElement('button');b.type='button';b.className='secondary-btn';b.textContent=text;b.onclick=()=>{$('hubText').value=($('hubText').value.trim()+' '+text).trim();renderHubMatches();persistHub();};chips.append(b);}$('hubText').after(chips);for(const id of ['hubText','hubBasis','hubSplit'])$(id).addEventListener(id==='hubText'?'input':'change',persistHub);$('entryForm').addEventListener('change',e=>{if(e.target.name==='date'&&$('f-existingExpense')){const old=$('f-existingExpense').closest('details');const holder=document.createElement('div');holder.innerHTML=existingExpenseField(e.target.value);holder.firstElementChild.open=old.open;old.replaceWith(holder.firstElementChild);}});$('entryForm').addEventListener('input',()=>{if(hubActive){const it=hubActive;rememberHubEdits();hubActive=it;}});window.addEventListener('pagehide',()=>{if(hubActive){const it=hubActive;rememberHubEdits();hubActive=it;}persistHub();});restoreHub();const details=[...document.querySelectorAll('main details')];for(const [i,d] of details.entries()){if(d.id==='personalSyncDetails'||d.id==='fitdaysHelp')continue;const key='kiroku-fold-v1-'+(d.id||d.dataset.foldKey||i);try{const v=localStorage.getItem(key);if(v!==null)d.open=v==='1';}catch(_){}d.addEventListener('toggle',()=>{try{localStorage.setItem(key,d.open?'1':'0');}catch(_){}});}setInterval(rollover,30000);setupRefinement();}
function setupRefinement(){
 document.addEventListener('click',e=>{
  const t=e.target;if(!(t instanceof Element))return;
  let summary=t.closest('summary');let detail=summary?.parentElement;
  if(!summary&&t.matches('details')){detail=t;summary=detail.querySelector(':scope > summary');if(!summary||e.clientY>summary.getBoundingClientRect().bottom+2)return;}
  if(!summary||detail?.tagName!=='DETAILS'||t.closest('button,a,input,select,textarea,label'))return;
  const wasOpen=detail.open;
  if(t===detail){detail.open=!detail.open;}
  if(wasOpen)requestAnimationFrame(()=>{if(!detail.open&&summary.isConnected&&summary.getBoundingClientRect().top<8)summary.scrollIntoView({block:'start',behavior:'instant'});});
 });
 // Native summary supplies keyboard access. Hide only legacy static disclosure labels, preserve counts and other status text.
 const mark=()=>{for(const s of document.querySelectorAll('details > summary')){for(const sp of s.children)if(sp.tagName==='SPAN'&&/^展開\s*[⌄⌃▼▾]?\s*$/.test(sp.textContent.trim())){sp.classList.add('fold-state-label');sp.setAttribute('aria-hidden','true');}if(!s.querySelector('.fold-state-label,.budget-toggle')&&!s.classList.contains('ai-card-summary')&&!s.closest('.bank-card')&&!s.querySelector('span,button,a,input'))s.classList.add('fold-simple');}};
 mark();let scheduled=false;new MutationObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;mark();});}).observe(document.body,{childList:true,subtree:true});
}



// v2.5.2: a stable portion basis, independent of rounded current values.
function portionGrams(text){
 const s=String(text||'').normalize('NFKC');
 const matches=[...s.matchAll(/(\d+(?:\.\d+)?)\s*(公斤|千克|kg\b|公克|克|g\b|盎司|oz\b)/gi)];
 if(!matches.length||matches.length>2||/\d\s*(?:[-~～至]|到)\s*\d/.test(s))return null;
 // Do not infer weight from a previously scaled textual expression or per-100g label.
 if(/^\s*\d+(?:\.\d+)?\s*[×x*]/i.test(s)||/每\s*\d/.test(s))return null;
 const weights=matches.map(([,n,u])=>({n:Number(n)*(/公斤|千克|kg/i.test(u)?1000:/盎司|oz/i.test(u)?28.349523125:1),oz:/盎司|oz/i.test(u)}));
 // A single weight, or equivalent oz/g descriptions such as 3 oz (about 85 g).
 if(weights.length===2&&(weights[0].oz===weights[1].oz||Math.abs(weights[0].n-weights[1].n)>Math.max(2,Math.max(weights[0].n,weights[1].n)*.05)))return null;
 const v=(weights.find(w=>!w.oz)||weights[0]).n;
 return v>0&&v<=100000?Math.round(v*100)/100:null;
}
function portionFactor(v){if(typeof v!=='number'||!Number.isFinite(v)||v<=0||v>100)throw Error('倍率須大於 0 且不超過 100');return v;}
function cleanPortionBasis(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!raw.values||typeof raw.values!=='object')throw Error('飲食份量基準格式錯誤');
 const values={};for(const k of HUB_KEYS){const v=raw.values[k];if(v==null){values[k]=null;continue;}if(typeof v!=='number')throw Error('份量基準數值無效');values[k]=asNum(v,0,k==='proteinG'?2000:20000);}
 const grams=raw.grams==null?null:raw.grams;if(grams!==null&&(typeof grams!=='number'||!Number.isFinite(grams)||grams<=0||grams>100000))throw Error('基準重量無效');
 return {portion:truncate(raw.portion,80),grams,values,factor:portionFactor(raw.factor)};
}
function makePortionBasis(record){return cleanPortionBasis({portion:record.portion||'',grams:portionGrams(record.portion),values:Object.fromEntries(HUB_KEYS.map(k=>[k,record[k]??null])),factor:1});}
function portionResult(b,f){portionFactor(f);const out={};for(const k of HUB_KEYS){const v=b.values[k];out[k]=v==null?null:asNum(v*f,0,k==='proteinG'?2000:20000);}return out;}
function samePortionResult(record,b,f){try{const n=portionResult(b,f);return HUB_KEYS.every(k=>(record[k]??null)===n[k]);}catch(_){return false;}}
function scaledPortionLabel(b,f){if(f===1)return b.portion;const weight=b.grams==null?'':'（約 '+numFmt(b.grams*f)+' 克）';return truncate(`${numFmt(f)} 倍原份量${weight}`,80);}
function basisForNewMeal(record,item,copy){
 if(item){try{const b=makePortionBasis(item.base);b.factor=portionFactor(item.factor);const expected=item.factor===1?item.base.portion:`${numFmt(item.factor)} × ${item.base.portion||'原分析份量'}`;if(samePortionResult(record,b,b.factor)&&record.portion===expected)return b;}catch(_){}}
 if(copy){try{const b=cleanPortionBasis(copy);if(samePortionResult(record,b,b.factor))return b;}catch(_){}}
 return makePortionBasis(record);
}
function finishSavedPortion(ctx,record){
 // Manual corrections establish a fresh baseline; unchanged edit retains original.
 if(samePortionResult(record,ctx.basis,ctx.factor)&&record.portion===ctx.expectedPortion&&record.name===ctx.name)return {...ctx.basis,factor:ctx.factor};
 return makePortionBasis(record);
}
function sourceForScaledMeal(before,record,ctx){const s=cleanNutritionSource(before.nutritionSource);const prior=before.portionBasis?.factor||1;s.factor=s.factor/prior*ctx.factor;for(const k of HUB_KEYS)if(record[k]==null)s.fields[k]='unknown';else if((before[k]??null)!==record[k]&&!s.fields[k])s.fields[k]='scaled';return s;}
function setupSavedPortion(record){
 let b;try{b=record.portionBasis?cleanPortionBasis(record.portionBasis):makePortionBasis(record);if(!samePortionResult(record,b,b.factor))b=makePortionBasis(record);}catch(_){b=makePortionBasis(record);}
 const ctx={basis:b,factor:b.factor,expectedPortion:record.portion||'',name:record.name,applied:false};state.editor.savedPortion=ctx;
 const panel=document.createElement('section');panel.className='v2-editor-extra saved-portion';panel.innerHTML=`<h3>調整實際食用份量</h3><p class="tiny">計算基準：${esc(b.portion||'原紀錄份量')} · ${numFmt(b.values.calories)} kcal</p><p class="tiny" id="savedPortionStatus" aria-live="polite"></p><div class="v2-chips hub-scale saved-scale">${[.25,.5,.75,1,1.5,2].map(f=>`<button type="button" class="secondary-btn" data-saved-factor="${f}" aria-pressed="${f===b.factor}">${f} 倍</button>`).join('')}</div><details class="portion-advanced"><summary>自訂倍率／重量與基準說明</summary><div class="form-grid"><label>自訂倍率<input id="savedFactor" class="select-input" type="number" min="0.000001" max="100" step="any" inputmode="decimal" value="${b.factor}"></label><label>實際重量（克）<input id="savedGrams" class="select-input" type="number" min="0.000001" step="any" inputmode="decimal" value="${b.grams==null?'':Math.round(b.grams*b.factor*100)/100}" ${b.grams==null?'disabled':''}></label><button type="button" class="secondary-btn" id="savedFactorApply">套用倍率</button><button type="button" class="secondary-btn" id="savedGramsApply" ${b.grams==null?'disabled':''}>依重量換算</button></div><button type="button" class="text-button" id="savedReset">恢復基準份量</button><p class="tiny">每次由基準重新計算；直接修改份量或營養數字後儲存，將以修改結果作為新基準。記帳金額不變。</p></details><p class="hub-warning" id="savedPortionError" role="status"></p>`;
 $('f-portion').closest('.field').after(panel);
 const status=()=>{$('savedPortionStatus').textContent='目前 '+numFmt(ctx.factor)+' 倍'+(b.grams==null?' · 無明確基準克數，請用倍率':'');};status();
 const apply=f=>{try{const n=portionResult(b,f);if((!samePortionResult(formNutrition(),b,ctx.factor)||$('f-portion').value!==ctx.expectedPortion)&&!confirm('重新換算會覆蓋目前手動修改的份量與營養數字，繼續？'))return;ctx.factor=f;ctx.applied=true;ctx.expectedPortion=scaledPortionLabel(b,f);for(const k of HUB_KEYS)$('f-'+k).value=n[k]==null?'':String(n[k]);$('f-portion').value=ctx.expectedPortion;$('savedFactor').value=f;if(b.grams!=null)$('savedGrams').value=Math.round(b.grams*f*100)/100;panel.querySelectorAll('[data-saved-factor]').forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.savedFactor)===f)));$('savedPortionError').textContent='';status();}catch(e){$('savedPortionError').textContent=e.message;}};
 panel.querySelectorAll('[data-saved-factor]').forEach(el=>el.onclick=()=>apply(Number(el.dataset.savedFactor)));$('savedFactorApply').onclick=()=>apply(Number($('savedFactor').value));$('savedGramsApply').onclick=()=>{if(b.grams)apply(Number($('savedGrams').value)/b.grams);};$('savedReset').onclick=()=>apply(1);
}

// v2.5.3: local ranking and editor interaction helpers.
function recentUsage(rows,key,days=90,today=localDay()){
 const usage=new Map(),start=days==null?'0000-00-00':addDays(today,1-days);
 for(const r of rows){if(!validDate(r.date)||r.date<start||r.date>today)continue;const k=key(r);if(!k)continue;const u=usage.get(k)||{count:0,last:''};u.count++;if(r.date>u.last)u.last=r.date;usage.set(k,u);}return usage;
}
function compareUsage(usage,a,b){const x=usage.get(a)||{count:0,last:''},y=usage.get(b)||{count:0,last:''};return y.count-x.count||y.last.localeCompare(x.last);}
function txTitleKey(r){return favoriteNameKey(r.title)+'|'+r.type;}
function historicalCategory(title,type,rows,allowed){const k=favoriteNameKey(title);if(!k)return '';const matches=rows.filter(r=>r.type===type&&favoriteNameKey(r.title)===k&&allowed.includes(r.category));const u=recentUsage(matches,r=>r.category,null);return [...u.keys()].sort((a,b)=>compareUsage(u,a,b))[0]||'';}
function weeklyCoverage(start,tx,meals,weights,confirmed=[]){const days=Array.from({length:7},(_,i)=>addDays(start,i)),none=new Set(effectiveNoSpend(confirmed,tx));return '<div class="coverage"><p class="tiny">有紀錄／確認無收支的日期（不代表完整登錄）</p>'+[['收支',tx],['飲食',meals],['體重',weights]].map(([label,rows])=>{const seen=new Set(rows.map(r=>r.date)),status=d=>seen.has(d)?'有紀錄':label==='收支'&&none.has(d)?'確認無收支':'尚未記錄',count=days.filter(d=>status(d)!=='尚未記錄').length;return `<div class="coverage-row"><span>${label}</span><div class="coverage-days" aria-label="${esc(days.map(d=>d+' '+status(d)).join('；'))}">${days.map(d=>`<span class="coverage-day ${seen.has(d)?'has-record':status(d)==='確認無收支'?'no-spend-day':''}" title="${esc(d)} ${status(d)}">${Number(d.slice(-2))}${status(d)==='確認無收支'?'✓':''}</span>`).join('')}</div><strong>${count}/7</strong></div>`;}).join('')+'<div class="coverage-legend tiny"><span>■ 有紀錄</span><span class="no-spend-legend">✓ 確認無收支</span><span>□ 尚未記錄</span></div></div>';}

function cleanBackupCheck(v){if(!v||typeof v.checkedAt!=='string'||!Number.isFinite(Date.parse(v.checkedAt)))return null;return {checkedAt:truncate(v.checkedAt,40),kind:v.kind==='fingerprint'?'fingerprint':'format',exportedAt:typeof v.exportedAt==='string'&&Number.isFinite(Date.parse(v.exportedAt))?truncate(v.exportedAt,40):'',file:truncate(v.file,160)};}
function backupVerifiedText(s){const c=cleanBackupCheck(s.lastBackupCheck);if(!c)return '備份檔檢查：尚無紀錄（匯出不等於檔案已保存）';return '上次檢查通過：'+new Date(c.checkedAt).toLocaleString('zh-TW')+'（'+(c.kind==='fingerprint'?'摘要吻合':'格式檢查')+'） · 檔案匯出時間：'+(c.exportedAt?new Date(c.exportedAt).toLocaleString('zh-TW'):'未知')+'（不代表永久保存）';}
let editorOrigin=null,pendingReturn=null;
function captureEditorOrigin(){if(!editorOrigin&&!$('editor').open){pendingReturn=null;editorOrigin={page:state.page,y:window.scrollY,mainY:$('main').scrollTop};}}
function restoreEditorOrigin(){if(editorOrigin){pendingReturn=editorOrigin;editorOrigin=null;applyEditorReturn();}}
function applyEditorReturn(){const p=pendingReturn;if(!p||p.page!==state.page||$('editor').open)return;requestAnimationFrame(()=>{if(pendingReturn!==p||$('editor').open||state.page!==p.page)return;window.scrollTo({top:p.y,behavior:'instant'});$('main').scrollTop=p.mainY;});}
function editorSnapshot(){return JSON.stringify([...$('entryForm').querySelectorAll('input,select,textarea')].filter(x=>x.type!=='file'&&x.type!=='button'&&x.type!=='submit').map(x=>[x.name||x.id,x.type==='checkbox'||x.type==='radio'?x.checked:x.value]));}
function markEditorBaseline(){const edit=state.editor;if(!edit)return;queueMicrotask(()=>{if(state.editor===edit)edit.initialSnapshot=editorSnapshot();});}
function allowDiscardEditor(){const e=state.editor;if(editorSaving)return false;if(!e||e.initialSnapshot==null||e.initialSnapshot===editorSnapshot())return true;return confirm(hubActive?'本次修改尚未正式儲存，關閉後保留 AI 草稿，確定？':'尚未儲存變更，確定放棄並離開？');}
function requestCloseEditor(){if(allowDiscardEditor())closeEditor();}
function setupSmartRefinement(){
 const dialog=$('editor'),floating=$('personalFloatSave'),normal=$('saveEntry');let queued=false;
 const update=()=>{queued=false;const d=dialog.getBoundingClientRect(),r=normal.getBoundingClientRect(),vv=window.visualViewport;const active=document.activeElement;const editing=dialog.contains(active)&&active.matches('input:not([type=checkbox]):not([type=radio]),textarea,select');const keyboard=vv&&window.innerHeight-vv.height>120;const top=Math.max(d.top,vv?.offsetTop||0),bottom=Math.min(d.bottom,(vv?.offsetTop||0)+(vv?.height||window.innerHeight));const visible=r.height>0&&r.top>=top&&r.bottom<=bottom;const hide=!dialog.open||$('entryForm').hidden||visible||editing||keyboard;floating.classList.toggle('float-inactive',!!hide);floating.tabIndex=hide?-1:0;floating.setAttribute('aria-hidden',String(!!hide));};
 const schedule=()=>{if(!queued){queued=true;requestAnimationFrame(update);}};dialog.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);dialog.addEventListener('focusin',schedule);dialog.addEventListener('focusout',schedule);dialog.addEventListener('toggle',schedule,true);new MutationObserver(schedule).observe(dialog,{childList:true,subtree:true,attributes:true,attributeFilter:['open','hidden']});if(typeof ResizeObserver!=='undefined'){const ro=new ResizeObserver(schedule);ro.observe(dialog);ro.observe(normal);ro.observe($('modalFields'));}schedule();
 // Cancel stale return restoration as soon as a new gesture or navigation occurs.
 for(const ev of ['pointerdown','wheel','touchstart','keydown'])document.addEventListener(ev,()=>{if(!$('editor').open)pendingReturn=null;},{passive:true,capture:true});
}
/* v2.5.5 SIMPLE LIVING candidate — insert inside original app IIFE before boot().
 * Retain existing state, persistence, and calculation paths. No new external requests except explicit /status. */
const slNorm=v=>String(v??'').normalize('NFKC').toLocaleLowerCase('zh-TW').trim().replace(/\s+/g,' ');
const slTerms=v=>slNorm(v).split(' ').filter(Boolean);
const slMatch=(query,hay)=>slTerms(query).every(t=>slNorm(hay).includes(t));
const slEl=(tag,cls='',txt='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e;};
const slButton=(label,fn,cls='secondary-btn')=>{const b=slEl('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;};
const slDate=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('zh-TW'):'尚無紀錄';
let slGlobalLimit=40,slFoodLimit=30,slReady=false;
const slSummary=(d,title)=>{let s=d.querySelector(':scope > summary');if(!s){s=slEl('summary');d.prepend(s);}s.replaceChildren(slEl('span','sl-fold-title',title),slEl('span','sl-fold-value'));return s;};
const slValue=(d,v)=>{const n=d?.querySelector(':scope > summary > .sl-fold-value');if(n&&n.textContent!==v)n.textContent=v;};
const slGroup=(title)=>{const g=slEl('div','sl-settings-group');g.append(slEl('p','sl-group-label',title));return g;};
const slDetails=(id,title,...nodes)=>{const d=slEl('details','sl-detail');d.id=id;slSummary(d,title);for(const n of nodes)if(n)d.append(n);return d;};
const slHeaderSearch=(head,label,fn)=>{const b=slButton('搜尋',fn,'sl-search-btn');b.setAttribute('aria-label',label);b.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>';const add=head.querySelector('.round-add');if(add){const actions=slEl('div','sl-head-actions');add.before(actions);actions.append(b,add);}else head.append(b);return b;};
function slOpenSearch(d,input){d.open=true;requestAnimationFrame(()=>{d.scrollIntoView({block:'nearest',behavior:'instant'});try{input.focus({preventScroll:true});}catch(_){input.focus();}});}
function slToggleSummary(d,title){d.classList.add('sl-detail');slSummary(d,title);return d;}
function slArticleFold(article,id,title){const d=slDetails(id,title);const children=[...article.children];const header=children.find(x=>x.matches('h2,.row-split'));for(const n of children)d.append(n);if(header){const h=header.matches('h2')?header:header.querySelector('h2');if(h&&!h.id)h.remove();if(header!==h&&!header.children.length&&!header.textContent.trim())header.remove();}article.classList.add('sl-article');article.append(d);return d;}
function slWrapSettings(){
 const page=$('page-settings'),head=page.querySelector('.page-head'),backup=$('lastBackup').closest('article');
 head.querySelector('h1').textContent='設定';head.querySelector('.eyebrow')?.remove();head.querySelector('p')?.remove();
 backup.classList.add('sl-backup');backup.querySelector('h2').textContent='資料備份';
 // Keep original anchors, controls and file inputs; remove only duplicate prose.
 const paras=[...backup.querySelectorAll(':scope > p')].filter(p=>p.id!=='lastBackup'&&p.id!=='backupCheckResult');for(const p of paras)p.remove();
 $('lastBackup').hidden=false;$('checkBackupBtn').textContent='檢查備份檔（不還原）';
 const exportNote=slEl('p','tiny','匯出後請至「檔案」確認保存；檢查不會還原。');backup.append(exportNote);
 const confirmRow=slEl('div','sl-confirm-save');confirmRow.append(slEl('p','tiny',''));confirmRow.firstChild.id='slSavedAt';confirmRow.append(slButton('我已確認保存最近匯出的檔案',slConfirmSaved,'text-button'));confirmRow.lastChild.id='slConfirmSaved';$('backupCheckResult').after(confirmRow);
 const common=slGroup('常用設定'),record=slGroup('紀錄偏好'),system=slGroup('系統與資料');
 const appearance=$('personalSettings'),home=$('personalHomePrefs'),food=$('personalAI'),privacy=$('personalPrivacy').closest('label'),body=$('personalInjection').closest('label');
 privacy.classList.add('sl-privacy');common.append(privacy);
 slToggleSummary(appearance,'外觀與顯示');slToggleSummary(home,'首頁顯示與排序');slToggleSummary(food,'飲食偏好');const bodyD=slDetails('slBodyPrefs','身體紀錄偏好',body);
 common.append(appearance,home);record.append(food,bodyD);
 const quota=$('personalQuota'),gemini=$('geminiSettings'),quotaText=$('personalQuotaText');
 slToggleSummary(quota,'費用估算與說明');slToggleSummary(gemini,'進階連線設定');
 const ai=slDetails('slGeminiGroup','Gemini AI');const meters=slEl('div','sl-quota');meters.id='slQuotaMeters';const time=slEl('p','tiny');time.id='slQuotaTime';
 ai.append(meters,time,slButton('更新使用量（不消耗分析額度）',slRefreshQuota),quota,gemini);ai.querySelector('button').id='slRefreshQuota';
 // Existing code can route to geminiSettings directly; parent is opened by wrapper below.
 const restore=backup.querySelector('details[data-fold-key="26"]');slToggleSummary(restore,'還原完整 JSON');
 const csv=page.querySelector('details[data-fold-key="27"]'),storage=$('storageProtectionCard'),storageHelp=page.querySelector('details[data-fold-key="24"]');
 slToggleSummary(csv,'CSV 匯出與匯入');slToggleSummary(storage,'本機儲存保護');for(const n of [...storageHelp.children])if(n.tagName!=='SUMMARY')storage.append(n);storageHelp.remove();
 const advanced=slDetails('slDataGroup','進階資料管理',restore,csv,storage);const interval=slEl('div','sl-backup-interval');interval.id='slBackupIntervalHost';advanced.prepend(interval);
 const release=$('personalRelease'),help=page.querySelector('details[data-fold-key="28"]');slToggleSummary(help,'iPhone 使用與換機教學');slToggleSummary(release,'歷史更新紀錄');
 const about=slDetails('slAbout','關於 KIROKU',slEl('p','tiny','v2.5.7 NUTRITION BASE · 個人營養檔案、今日儀表板與本機建議'),release,help,$('backupRuntimeVersion'));
 system.append(ai,advanced,about);const footer=page.querySelector('.footer-note');footer.before(common,record,system);footer.textContent='KIROKU · v2.5.7 · 沒有廣告，也沒有追蹤程式';
 // No reinitialization of saved personal preferences; new setting rows initially closed.
 for(const d of page.querySelectorAll('details'))d.open=false;
}
function slReadSave(){try{const s=JSON.parse(localStorage.getItem('kiroku-confirmed-backup-v1')||'null');return s&&typeof s.exportedAt==='string'&&Number.isFinite(Date.parse(s.exportedAt))&&Number.isFinite(Date.parse(s.confirmedAt))?s:null;}catch(_){return null;}}
function slConfirmSaved(){const exportedAt=currentSettings().lastBackupAt;if(!exportedAt||!Number.isFinite(Date.parse(exportedAt)))return toast('尚未匯出完整備份');if(!confirm('已在 iPhone「檔案」確認最近一次匯出的完整 JSON 存在？'))return;try{localStorage.setItem('kiroku-confirmed-backup-v1',JSON.stringify({exportedAt,confirmedAt:recentTime()}));slBackupSummary();toast('已記錄保存確認');}catch(e){toast('無法保存確認狀態：'+e.message);}}
function slBackupSummary(){const at=currentSettings().lastBackupAt,s=slReadSave();const e=$('slSavedAt');if(!e)return;e.textContent=s?'最近確認保存：'+slDate(s.confirmedAt)+'（對應匯出 '+slDate(s.exportedAt)+'）'+(s.exportedAt===at?'':'；最近匯出尚未確認'):'最近確認保存：尚無紀錄';$('slConfirmSaved').disabled=!at||s?.exportedAt===at;}
const slOriginalBackupReminder=renderBackupReminder;
renderBackupReminder=function(){slOriginalBackupReminder();const card=$('backupReminderCard');if(!card||!slReady)return;const interval=card.querySelector('#backupIntervalFold');const host=$('slBackupIntervalHost');if(interval&&host){ // Keep input in delegated event scope via direct listener after moving.
 const prior=host.querySelector('#backupIntervalFold');if(prior)interval.open=prior.open;host.replaceChildren(interval);interval.querySelector('#backupInterval').addEventListener('change',e=>{saveSettings({backupReminderDays:validBackupDays(e.target.value)}).then(()=>toast('已更新備份提醒頻率')).catch(err=>{toast('提醒設定失敗：'+err.message);renderBackupReminder();});});
 }const btn=$('backupNowBtn');if(btn)btn.textContent='匯出完整 JSON 備份';
 const st=backupStatus(),details=$('backupSummaryFold'),status=card.querySelector(':scope > .row-split'),hint=card.querySelector(':scope > p.hint');
 if(status)status.firstElementChild.textContent='備份提醒';
 if(hint){const n=st.newCount?` · 新增 ${st.newCount} 筆`:'';hint.textContent=st.level==='never'?'資料僅存在本機，請先匯出。':st.level==='snoozed'?`稍後提醒至 ${currentSettings().backupSnoozedUntil}`:st.level==='overdue'?`已 ${st.since} 天未匯出${n}`:st.level==='soon'?`距提醒期限 ${st.days-st.since} 天${n}`:`尚未到提醒期限${n}`;}
 if(details){slToggleSummary(details,'備份明細');slValue(details,currentSettings().lastBackupSummary?`${currentSettings().lastBackupSummary.total} 筆`:'尚無摘要');card.append(details);}
 const verified=$('backupVerifiedStatus'),check=cleanBackupCheck(currentSettings().lastBackupCheck);
 if(verified)verified.textContent=check?`最近檢查：${slDate(check.checkedAt)}（${check.kind==='fingerprint'?'摘要吻合':'格式通過'}） · 檔案匯出 ${check.exportedAt?slDate(check.exportedAt):'未知'}`:'最近檢查：尚無紀錄';
 if(details&&!currentSettings().lastBackupSummary&&st.level==='never'){const change=$('backupChanges');if(change)details.append(change);}
 slBackupSummary();};
async function slRefreshQuota(){if(geminiBusy)return;const b=$('slRefreshQuota');b.disabled=true;try{const r=await geminiRequest('/status');geminiSetStatus('中繼已連通（未呼叫 Gemini） · '+geminiQuota(r));}catch(e){toast('用量更新失敗：'+e.message);}finally{b.disabled=false;}}
const slOriginalQuota=renderQuota;
renderQuota=function(){slOriginalQuota();const e=$('slQuotaMeters');if(!e)return;e.replaceChildren();if(!lastQuota){e.append(slEl('p','hint','尚未取得用量。'));$('slQuotaTime').textContent='';slValue($('slGeminiGroup'),'尚未取得用量');return;}for(const [label,used,max] of [['今日',lastQuota.dailyUsed,lastQuota.dailyLimit],['本月',lastQuota.monthlyUsed,lastQuota.monthlyLimit]]){const row=slEl('div','sl-meter');row.append(slEl('span','tiny',label));row.append(slEl('strong','',Number.isFinite(used)&&Number.isFinite(max)?`${used} / ${max}`:'—'));if(Number.isFinite(used)&&Number.isFinite(max)&&max>0){const p=slEl('progress');p.max=max;p.value=Math.max(0,Math.min(max,used));p.setAttribute('aria-label',label+' Gemini 額度');row.append(p);}e.append(row);}$('slQuotaTime').textContent='最近更新：'+slDate(lastQuota.at)+'（非即時狀態）';slValue($('slGeminiGroup'),`今日 ${lastQuota.dailyUsed}/${lastQuota.dailyLimit}`);};
const slOriginalGeminiStatus=geminiSetStatus;
geminiSetStatus=function(s){slOriginalGeminiStatus(s);if(s==='本機連線設定已清除'){lastQuota=null;$('personalQuotaText').textContent='尚未取得本次使用量；可在 Gemini 設定測試中繼。';renderQuota();}};
function slGlobalSearch(){const d=$('personalSearch'),q=$('personalQuery'),home=$('page-home'),head=home.querySelector('.welcome');head.classList.add('sl-home-heading');head.after(d);slToggleSummary(d,'搜尋生活紀錄');slHeaderSearch(head,'搜尋生活紀錄',()=>slOpenSearch(d,q));const actions=slEl('div','sl-search-actions');actions.append(slButton('清除搜尋',()=>{q.value='';slGlobalLimit=40;renderGlobalSearch();q.focus();},'text-button'));const more=slButton('顯示更多',()=>{slGlobalLimit+=40;renderGlobalSearch();});more.id='slGlobalMore';actions.append(more);d.append(actions);q.addEventListener('input',()=>{slGlobalLimit=40;});}
renderGlobalSearch=function(){const q=$('personalQuery').value,el=$('personalResults');const more=$('slGlobalMore');if(!slNorm(q)){el.textContent='輸入關鍵字即可搜尋本機紀錄。';if(more)more.hidden=true;slValue($('personalSearch'),'');return;}const rows=[...state.transactions.map(r=>({r,type:'tx',name:r.title,more:[r.category,r.note,r.date,r.method]})),...state.meals.map(r=>({r,type:'meal',name:r.name,more:[r.portion,r.slot,r.date]})),...state.favorites.map(r=>({r,type:'favorite',name:r.name,more:[r.portion,r.slot]})),...state.recipes.map(r=>({r,type:'recipe',name:r.name,more:r.ingredients.map(i=>i.name)}))].filter(x=>slMatch(q,[x.name,...x.more].join(' '))).sort((a,b)=>String(b.r.date||b.r.lastCooked||b.r.createdAt||'').localeCompare(String(a.r.date||a.r.lastCooked||a.r.createdAt||'')));el.replaceChildren(slEl('p','hint',`${rows.length} 筆 · 顯示 ${Math.min(rows.length,slGlobalLimit)} 筆`));for(const x of rows.slice(0,slGlobalLimit)){const b=slEl('button','compact-daily-row');b.type='button';b.dataset.edit=`${x.type}:${x.r.id}`;b.append(slEl('span','',x.name),slEl('small','',({tx:'收支',meal:'飲食',favorite:'常用',recipe:'食譜'})[x.type]+' '+(x.r.date||'')));el.append(b);}if(more)more.hidden=rows.length<=slGlobalLimit;slValue($('personalSearch'),`${rows.length} 筆`);};
function slFoodSearch(){const page=$('page-food'),head=page.querySelector('.page-head');const input=slEl('input','select-input');input.type='search';input.id='slFoodQuery';input.placeholder='食物、份量、餐別或日期';input.setAttribute('aria-label','搜尋所有歷史餐點');const list=slEl('div');list.id='slFoodResults';const more=slButton('顯示更多',()=>{slFoodLimit+=30;slRenderFoodSearch();});more.id='slFoodMore';const clear=slButton('清除搜尋',()=>{input.value='';slFoodLimit=30;slRenderFoodSearch();input.focus();},'text-button');const d=slDetails('slFoodSearch','歷史餐點搜尋',input,slEl('p','tiny','搜尋全部日期；複製會使用目前選擇的飲食日期。'),list,more,clear);d.classList.add('card','sl-panel');head.after(d);slHeaderSearch(head,'搜尋歷史餐點',()=>{slRenderFoodSearch();slOpenSearch(d,input);});input.addEventListener('input',()=>{slFoodLimit=30;slRenderFoodSearch();});}
function slRenderFoodSearch(){const list=$('slFoodResults');if(!list)return;const q=$('slFoodQuery').value,rows=state.meals.filter(m=>slMatch(q,[m.name,m.portion,m.slot,m.date].join(' '))).sort(byDateDesc);list.replaceChildren(slEl('p','tiny',`${slNorm(q)?'找到':'歷史餐點'} ${rows.length} 筆 · 顯示 ${Math.min(rows.length,slFoodLimit)} 筆`));for(const m of rows.slice(0,slFoodLimit)){const row=slEl('div','sl-food-result');const info=slEl('div');info.append(slEl('strong','',m.name),slEl('small','',`${m.date} · ${m.slot} · ${m.portion||'份量未填'} · ${numFmt(m.calories)} kcal`));const edit=slEl('button','text-button','查看／編輯');edit.type='button';edit.dataset.edit=`meal:${m.id}`;const copy=slEl('button','text-button','複製');copy.type='button';copy.dataset.v2CopyMeal=m.id;const buttons=slEl('div','sl-result-actions');buttons.append(edit,copy);row.append(info,buttons);list.append(row);}$('slFoodMore').hidden=rows.length<=slFoodLimit;slValue($('slFoodSearch'),slNorm(q)?`${rows.length} 筆`:'全部日期');}
function slMoneySearch(){const head=$('page-money').querySelector('.page-head'),d=$('searchQuery').closest('details');d.id='slMoneySearch';slToggleSummary(d,'收支搜尋');head.after(d);slHeaderSearch(head,'搜尋收支',()=>slOpenSearch(d,$('searchQuery')));d.append(slButton('清除搜尋與篩選',()=>{$('searchQuery').value='';$('searchScope').value='month';$('searchKind').value='';$('searchCard').value='';searchLimit=30;renderTxSearch();$('searchQuery').focus();},'text-button'));}
const slOriginalTxSearch=renderTxSearch;
renderTxSearch=function(){slOriginalTxSearch();slValue($('slMoneySearch'),$('searchCount').textContent);};
function slMoneyPanels(){const page=$('page-money');slArticleFold(page.querySelector('.credit-card-section'),'slCards','信用卡消費');slArticleFold($('categoryArea').closest('article'),'slCategories','支出分類');slArticleFold($('recurringSection'),'slRecurring','每月固定收支');slArticleFold($('dailyExpenseChart').closest('article'),'slDaily','每日支出');for(const [id,title] of [['installmentSection','信用卡分期付款'],['personalDining','餐飲支出與飲食統計'],['moneyCalendarSection','收支月曆'],['annualSection','年度消費報告'],['budgetSection','每月預算']])slToggleSummary($(id),title);slToggleSummary($('monthlyCompare').closest('details'),'每月支出比較');}
function slMoneySummary(){const tx=monthsTx(state.month),out=tx.filter(t=>t.type==='expense'),cards=tx.filter(isCardExpense);const due=state.recurring.filter(r=>r.enabled&&recurringApplies(r,state.month));const pending=due.filter(r=>['pending','missing'].includes(occurrenceState(r,state.month).status)&&scheduledDate(r,state.month)<=localDay());const dueBills=state.billChecks.filter(b=>Number.isSafeInteger(b.paidCents)&&b.paidCents<b.actualCents);slValue($('slCards'),`${fmtMoney(sumCents(cards))} · ${dueBills.length?dueBills.length+' 筆待繳':'已記錄刷卡'}`);slValue($('slRecurring'),pending.length?`${pending.length} 筆到期待確認`:`${due.length} 項本月適用`);slValue($('slCategories'),`${new Set(out.map(t=>t.category)).size} 類 · ${fmtMoney(sumCents(out))}`);slValue($('slDaily'),`${new Set(out.map(t=>t.date)).size} 天有支出`);slValue($('installmentSection'),`${state.installments.length} 組`);const budgets=state.budgets.filter(b=>b.month===state.month),over=budgets.filter(b=>sumCents(b.category==='全部'?out:out.filter(t=>t.category===b.category))>b.amountCents).length;slValue($('budgetSection'),`${budgets.length} 項${over?' · '+over+' 項已超出':''}`);slValue($('moneyCalendarSection'),state.month);slValue($('annualSection'),$('annualYear').value+' 年');slValue($('monthlyCompare').closest('details'),'近 6 月');slValue($('personalDining'),`${state.meals.filter(m=>m.date.startsWith(state.month)).length} 筆飲食`);}
const slOriginalMoney=renderMoney;
renderMoney=function(){slOriginalMoney();if(slReady)slMoneySummary();};
const slOriginalFood=renderFood;
renderFood=function(){slOriginalFood();if(slReady){slRenderFoodSearch();slValue($('recipeSection'),`${state.recipes.length} 份食譜`);}};
const slOriginalWeekly=renderWeekly;
renderWeekly=function(){slOriginalWeekly();const d=$('weeklyReview');if(!slReady)return;const end=addDays(localDay(),-7*weeklyOffset),start=addDays(end,-6),days=Array.from({length:7},(_,i)=>addDays(start,i));const tx=new Set(state.transactions.map(t=>t.date)),none=new Set(effectiveNoSpend(noSpendDates(),state.transactions)),meals=new Set(state.meals.map(t=>t.date)),weights=new Set(state.weights.map(t=>t.date));const actual=days.filter(x=>tx.has(x)).length,confirmed=days.filter(x=>!tx.has(x)&&none.has(x)).length;slValue(d,`收支 ${actual+confirmed}/7（無收支 ${confirmed}） · 飲食 ${days.filter(x=>meals.has(x)).length}/7 · 體重 ${days.filter(x=>weights.has(x)).length}/7`);};
const slOriginalHomePrefs=renderHomePrefs;
renderHomePrefs=function(){slOriginalHomePrefs();const due=$('personalDue');if(due){const n=state.billChecks.filter(b=>Number.isSafeInteger(b.paidCents)&&b.paidCents<b.actualCents).length;due.closest('article').classList.toggle('sl-empty-due',n===0);}};
function slAI(){const ai=$('hub-ai'),legacy=$('aiFoodCard');legacy.classList.add('sl-ai-legacy');slToggleSummary(legacy,'ChatGPT 手動分析');ai.append(legacy);const basis=$('hubBasis'),split=$('hubSplit'),label=ai.querySelector('label[for="hubBasis"]');const advanced=slDetails('slAIOptions','進階分析選項',label,basis,split.closest('label'));$('hubRun').before(advanced);const update=()=>slValue(advanced,`${basis.selectedOptions[0]?.textContent?.split('（')[0]||'自動'} · ${split.checked?'拆分多道':'合併估算'}`);basis.addEventListener('change',update);split.addEventListener('change',update);update();}
const slOriginalHubTab=setHubTab;
setHubTab=function(t){slOriginalHubTab(t);const d=$('slAIOptions');if(d)slValue(d,`${$('hubBasis').selectedOptions[0]?.textContent?.split('（')[0]||'自動'} · ${$('hubSplit').checked?'拆分多道':'合併估算'}`);};
function slWeight(){const list=$('weightList'),head=list.previousElementSibling,nav=list.nextElementSibling;const range=$('rangeSection');range.before(head,list,nav);}
const slOriginalRecipes=renderRecipes;
const slRecipeOpen=new Set();
renderRecipes=function(){const lib=$('recipeLibrary');if(lib)for(const row of lib.querySelectorAll('.recipe-card')){const key=row.querySelector('[data-edit]')?.dataset.edit;const d=row.querySelector('.recipe-info');if(key&&d){if(d.open)slRecipeOpen.add(key);else slRecipeOpen.delete(key);}}slOriginalRecipes();for(const row of lib?.querySelectorAll('.recipe-card')||[]){const d=row.querySelector('.recipe-info');const links=row.querySelector('.recipe-source-links');const key=row.querySelector('[data-edit]')?.dataset.edit;if(d){if(links)d.append(links);slToggleSummary(d,'食材、作法、備註與來源');d.open=slRecipeOpen.has(key);}}for(const root of [lib,$('recipeArea')]){if(!root)continue;for(const row of root.querySelectorAll('.recipe-card')){const id=row.querySelector('[data-v2-recipe]')?.dataset.v2Recipe,r=state.recipes.find(x=>x.id===id);if(!r)continue;const info=row.firstElementChild,n=recipeNutrition(r),d=info.querySelector('.recipe-info');const old=[...info.querySelectorAll(':scope > small')];if(d){for(const node of old)d.insertBefore(node,d.children[1]||null);}else if(old.length){const detail=slDetails('','營養與料理資訊',...old);detail.removeAttribute('id');info.append(detail);}const summary=slEl('small','',`每份 ${numFmt(n.per.calories)} kcal · 共 ${numFmt(r.yieldCount)} 份`);info.querySelector('strong')?.after(summary);}}};
const slOriginalPersonal=renderPersonal;
renderPersonal=function(){slOriginalPersonal();if(!slReady)return;const p=personal();slValue($('personalSettings'),(PERSONAL_THEMES.find(t=>t[0]===p.theme)?.[1]||'草莓牛奶')+' · '+({small:'小字',normal:'標準',large:'大字'})[p.font]+' · '+(p.density==='compact'?'精簡':'舒適'));slValue($('personalHomePrefs'),`${p.order.length-p.hidden.length} 個板塊`);slValue($('personalAI'),`${$('personalBasis').selectedOptions[0]?.textContent||''} · ${p.split?'拆分':'合併'}`);slValue($('slBodyPrefs'),p.injectionMarks?'顯示施打日期':'不顯示施打日期');slValue($('slAbout'),'v2.5.7');};
// Preserve original serialized writes. On failure restore controls from current stored state; no success toast before commit.
changePersonal=function(patch){prefQueue=prefQueue.catch(()=>{}).then(async()=>{const y=window.scrollY,my=$('main').scrollTop;try{await saveSettings({personal:cleanPersonal({...personal(),...patch})});toast('設定已儲存');}catch(e){renderPersonal();toast('設定更新未完成：'+e.message);}if(state.page==='settings'){window.scrollTo({top:y,behavior:'instant'});$('main').scrollTop=my;}});return prefQueue;};
const slOriginalNav=navTo;
navTo=function(id){const entering=id==='settings'&&state.page!=='settings';slOriginalNav(id);if(entering)for(const d of $('page-settings').querySelectorAll('details'))d.open=false;};
function slSetup(){
 // Validate required anchors up front; avoid accidentally applying to another version.
 for(const id of ['page-settings','personalSettings','personalHomePrefs','personalAI','personalInjection','personalPrivacy','lastBackup','checkBackupBtn','personalQuota','geminiSettings','storageProtectionCard','personalRelease','backupRuntimeVersion','personalSearch','personalQuery','page-money','page-food','searchQuery','categoryArea','recurringSection','dailyExpenseChart','weeklyReview','hub-ai','hubBasis','hubSplit','aiFoodCard','weightList','rangeSection'])if(!$(id))throw Error('v2.5.5 缺少必要元件：'+id);
 slWrapSettings();slGlobalSearch();slMoneySearch();slFoodSearch();slMoneyPanels();slToggleSummary($('weeklyReview'),'近七天生活洞察');slAI();slWeight();
 // Open parent when original Gemini flow opens the existing settings panel.
 $('geminiSettings').addEventListener('toggle',()=>{if($('geminiSettings').open)$('slGeminiGroup').open=true;});
 // Optional date fields only; required actual dates remain mandatory.
 const fields=$('modalFields');const optionalDates=()=>{for(const i of fields.querySelectorAll('input[type=date]:not([required]),input[type=month]:not([required])')){if(i.dataset.slClear)continue;i.dataset.slClear='1';i.after(slButton('清除日期',()=>{i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));},'text-button sl-date-clear'));}};new MutationObserver(optionalDates).observe(fields,{childList:true,subtree:true});
 slReady=true;renderQuota();
}

/* v2.5.6 QUICK DAILY. Only defaults and presentation; all writes retain existing validators. */
let qdMealSlot=null;
function qdTimeSlot(now=new Date()){const m=now.getHours()*60+now.getMinutes();return m>=300&&m<630?'早餐':m>=630&&m<870?'午餐':m>=870&&m<1020?'點心':m>=1020&&m<1290?'晚餐':'點心';}
function qdNewSlot(){if(!$('editor').open||!qdMealSlot)qdMealSlot=qdTimeSlot();return qdMealSlot;}
function qdUpdateMealLink(){const d=$('qdMealLink'),cb=$('entryForm').elements.namedItem('linkExpense');if(!d||!cb)return;const on=cb.checked;const a=getF($('entryForm'),'linkAmount');let desc='';if(on){try{desc=' · '+fmtMoney(moneyParse(a));}catch(_){desc=' · 金額待填';}}$('qdMealLinkTitle').textContent=on?'將同時新增支出'+desc:'同時新增記帳支出（選填）';$('mealLinkFields').hidden=!on;$('mealLinkCard').hidden=getF($('entryForm'),'linkMethod')!=='信用卡';}
function qdSetupMealLink(){const d=$('qdMealLink'),cb=$('entryForm').elements.namedItem('linkExpense');if(!d||!cb)return;d.querySelector('summary').addEventListener('click',e=>{e.preventDefault();if(editorSaving)return;if(d.open){d.open=false;return;}if(!cb.checked){if(getF($('entryForm'),'existingExpense')){showEditorError('已選擇連結既有支出，請先取消連結再新增支出。');return;}cb.checked=true;}d.open=true;qdUpdateMealLink();});$('qdCancelLink').onclick=()=>{if(editorSaving)return;cb.checked=false;d.open=false;qdUpdateMealLink();};$('f-linkAmount').addEventListener('input',qdUpdateMealLink);qdUpdateMealLink();}
const QD_ICON_PATHS={income:'<path d="M19 5 5 19M5 9v10h10"/>',expense:'<path d="M5 19 19 5M9 5h10v10"/>',food:'<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M16 3c-2 3-2 7-2 10h5M19 3v18"/>',drink:'<path d="M5 8h14l-2 13H7L5 8ZM12 8l2-5 5-1"/>',shop:'<path d="M5 8h14l1 13H4L5 8ZM9 8V6a3 3 0 0 1 6 0v2"/>',transport:'<rect x="4" y="4" width="16" height="14" rx="3"/><path d="M4 11h16M7 18v3m10-3v3M8 15h.01M16 15h.01"/>',doll:'<circle cx="12" cy="8" r="4"/><path d="M8 12 5 16m11-4 3 4M9 12l-1 8h8l-1-8M10 5l-2-2m6 2 2-2"/>',wallet:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M17 10h4v5h-4a2.5 2.5 0 0 1 0-5ZM5 5l12-3"/>'};
function qdIcon(key){return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${QD_ICON_PATHS[key]||QD_ICON_PATHS.wallet}</svg>`;}
function qdLedgerTotals(income,expense){const el=$('todayLedgerTotals'),vals=[fmtMoney(income),fmtMoney(expense)];el.classList.toggle('qd-long-total',vals.some(v=>v.length>13));el.innerHTML=vals.map((v,i)=>`<div class="qd-ledger-${i?'out':'in'}"><span>${qdIcon(i?'expense':'income')}${i?'支出':'收入'}</span><strong>${esc(v)}</strong></div>`).join('');}
function qdLedgerRow(r){const out=r.type==='expense',v=(out?'−':'+')+fmtMoney(r.amountCents).replace(/^NT\$ /,''),cat=r.category||'',card=isCardExpense(r)?cardFor(r.cardId):null,meta=[cat,r.method||'',isCardExpense(r)?(card?cardLabel(card):'未指定卡片'):'',r.recurringId?'固定收支':'',r.installmentId?'分期':'',r.mealId?'飲食連結':''].filter(Boolean).join(' · '),icon=!out?'income':/棉花娃|收藏/.test(cat)?'doll':/飲料/.test(cat)?'drink':/餐飲/.test(cat)?'food':/購物|服飾|生活用品/.test(cat)?'shop':/交通|旅行/.test(cat)?'transport':'wallet';return `<button type="button" class="compact-daily-row qd-ledger-row ${out?'qd-out':'qd-in'}${v.length>11?' qd-long-row':''}" data-edit="tx:${esc(r.id)}" aria-label="編輯 ${esc(r.title)}"><span class="qd-ledger-icon">${qdIcon(icon)}</span><span class="qd-ledger-body"><span class="compact-daily-title">${esc(r.title)}</span>${meta?`<small>${esc(meta)}</small>`:''}</span><span class="compact-daily-value">${esc(v)}</span><span class="qd-chevron" aria-hidden="true">›</span></button>`;}
// Recipe-specific image manager. The relay currently uses a single `image` payload.
// Combine local pages only for multi-select; never fan out AI requests or send without consent.
async function qdDecodeImage(file){if(!file||!file.type.startsWith('image/')||file.size>25*1024*1024)throw Error('請選擇 25 MB 以內的圖片');const url=URL.createObjectURL(file),img=new Image();try{img.src=url;let timer;try{await Promise.race([img.decode(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('圖片讀取逾時')),15000);})]);}finally{clearTimeout(timer);}if(!img.naturalWidth||!img.naturalHeight)throw Error('圖片無法讀取');return img;}finally{URL.revokeObjectURL(url);}}
async function qdRecipeImage(files){if(!files.length)return '';if(files.length===1)return geminiImage(files[0]);const imgs=await Promise.all(files.map(qdDecodeImage));const horizontal=imgs.filter(i=>i.naturalHeight>=i.naturalWidth).length>=Math.ceil(imgs.length/2);const sizes=imgs.map(i=>{const f=Math.min(1,1600/Math.max(i.naturalWidth,i.naturalHeight));return [Math.max(1,Math.round(i.naturalWidth*f)),Math.max(1,Math.round(i.naturalHeight*f))];});const gap=16,header=36;const w=horizontal?sizes.reduce((n,s)=>n+s[0]+gap,gap):Math.max(...sizes.map(s=>s[0]))+2*gap;const h=horizontal?Math.max(...sizes.map(s=>s[1]))+header+2*gap:sizes.reduce((n,s)=>n+s[1]+header+gap,gap);const max=3200;const scale=Math.min(1,max/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w*scale));c.height=Math.max(1,Math.ceil(h*scale));const g=c.getContext('2d');g.scale(scale,scale);g.fillStyle='#fff';g.fillRect(0,0,w,h);g.font='bold 23px sans-serif';g.textBaseline='top';let x=gap,y=gap;for(let i=0;i<imgs.length;i++){g.fillStyle='#222';g.fillText('Page '+(i+1)+' / '+imgs.length,x,y+4);g.drawImage(imgs[i],x,y+header,sizes[i][0],sizes[i][1]);if(horizontal)x+=sizes[i][0]+gap;else y+=sizes[i][1]+header+gap;}for(const q of [.88,.78,.65,.5]){const out=c.toDataURL('image/jpeg',q).split(',')[1];if(out&&out.length<=4400000)return out;}throw Error('合併照片仍過大，請減少照片或裁切截圖');}
function qdRecipePanel(){const photo=$('gemini-recipe-photo'),text=$('gemini-recipe-text'),run=$('gemini-recipe-run'),fill=$('gemini-recipe-fill'),out=$('gemini-recipe-out'),sources=$('gemini-recipe-sources');let photos=[],draft=null,busy=false;photo.multiple=true;photo.classList.add('qd-file-input');const panel=slEl('div','qd-recipe-photos'),actions=slEl('div','qd-photo-actions'),list=slEl('div','qd-photo-list'),count=slEl('p','tiny'),hint=slEl('p','tiny');hint.textContent='最多 3 張。多張會先在本機合併成同一張圖，按分析並確認後才送出。';const add=slButton('選擇／追加照片',()=>photo.click()),clear=slButton('全部清除',()=>{if(busy)return;for(const p of photos)URL.revokeObjectURL(p.url);photos=[];reset();render();},'text-button');add.id='qdRecipeAdd';clear.id='qdRecipeClear';list.id='qdRecipePhotos';count.id='qdRecipeCount';actions.append(add,clear);panel.append(actions,count,list,hint);photo.after(panel);const reset=()=>{draft=null;fill.disabled=true;out.textContent='';sources.replaceChildren();};function render(){count.textContent=`已選擇 ${photos.length} / 3 張`;list.replaceChildren();for(const [i,p] of photos.entries()){const row=slEl('div','qd-photo');const img=slEl('img');img.src=p.url;img.alt='照片 '+(i+1);const label=slEl('small','',`${i+1}. ${p.file.name}`);const del=slButton('×',()=>{if(busy)return;URL.revokeObjectURL(p.url);photos=photos.filter(x=>x!==p);reset();render();},'qd-photo-remove');del.setAttribute('aria-label','移除照片 '+(i+1));del.disabled=busy;row.append(img,label,del);list.append(row);}add.disabled=busy||photos.length>=3;clear.disabled=busy||!photos.length;photo.disabled=busy||photos.length>=3;text.disabled=busy;run.disabled=busy;}
 photo.addEventListener('change',()=>{if(busy){photo.value='';return;}const selected=[...photo.files];photo.value='';if(!selected.length)return;let n=0,errors=[];for(const f of selected){if(!f.type.startsWith('image/')||f.size>25*1024*1024){errors.push(f.name+'：需為 25 MB 以內圖片');continue;}if(photos.some(p=>p.file.name===f.name&&p.file.size===f.size&&p.file.lastModified===f.lastModified)){errors.push(f.name+'：已選擇');continue;}if(photos.length>=3){errors.push('最多 3 張，其他照片未加入');break;}photos.push({file:f,url:URL.createObjectURL(f)});n++;}if(n)reset();render();if(errors.length)out.textContent=errors.join('；');});text.addEventListener('input',reset);render();
 run.addEventListener('click',async()=>{if(busy||geminiBusy)return;if(!geminiConfig.url){out.textContent='請先設定 Gemini 連線。';navTo('settings');$('slGeminiGroup').open=true;$('geminiSettings').open=true;return;}if(navigator.onLine===false){out.textContent='離線時請使用手動記錄。';return;}if(!photos.length&&!text.value.trim()){out.textContent='請先選擇照片或輸入內容。';return;}if(!confirm(`將本次 ${photos.length} 張照片${photos.length>1?'（本機合併成一張）':''}及補充文字送往 Cloudflare 與 Gemini；不會傳送其他紀錄。繼續？`))return;reset();busy=true;geminiBusy=true;render();out.textContent='分析中…';try{const files=photos.map(p=>p.file),image=await qdRecipeImage(files);const note='\n合併圖依 Page 順序為同一份食譜，請整合食材與步驟，重複資訊勿重複計算。';const rawText=text.value.trim();const prompt=files.length>1&&rawText.length+note.length<=1800?rawText+note:rawText;const r=await geminiRequest('/analyze',{kind:'recipe',text:prompt,image,model:'flash',search:false});geminiSetStatus(geminiQuota(r.quota));geminiSources(sources,r);draft=geminiDraft('recipe',r.result);out.textContent=`${draft.name} · ${draft.yieldCount} 份 · ${draft.ingredients.length} 項食材\n${draft.notes||''}\n${geminiQuota(r.quota)}`;fill.disabled=false;}catch(e){out.textContent='分析未完成：'+e.message+'。照片及文字已保留，可調整後重試。';}finally{busy=false;geminiBusy=false;render();}});
 fill.addEventListener('click',()=>{if(busy||!draft||$('editor').open)return;try{openExtraEditor('recipe',null,draft);$('modalTitle').textContent='確認 Gemini 食譜';fill.disabled=true;draft=null;out.textContent+='\n已開啟確認表單，尚未儲存。';}catch(e){toast(e.message);}});}

/* v2.5.7 NUTRITION BASE: local reference targets, date-specific coverage and explicit completion. */
const NL_KEYS=[['calories','熱量','kcal'],['proteinG','蛋白質','g'],['carbG','碳水化合物','g'],['fatG','脂肪','g'],['fiberG','膳食纖維','g'],['sugarG','總糖','g']];
const NL_MODES={balance:'均衡飲食',maintain:'維持體重',weight:'體重管理'};
const NL_ACTIVITY={'1.2':'久坐（1.2）','1.375':'輕量活動（1.375）','1.55':'中等活動（1.55）','1.725':'較高活動（1.725）','1.9':'非常高活動（1.9）'};
function nlObject(v){if(!v||typeof v!=='object'||Array.isArray(v))throw Error('營養設定格式錯誤');return v;}
function nlNumber(v,min,max){if(v==null||v==='')return null;if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error(`營養數值需在 ${min}～${max} 之間`);return Math.round(v*100)/100;}
function nlText(v,max){if(v==null)return '';if(typeof v!=='string'||v.length>max)throw Error('營養檔案文字格式錯誤');return v.trim();}
function nlProfile(v){v=nlObject(v);const age=nlNumber(v.age,19,120);if(age!=null&&!Number.isInteger(age))throw Error('年齡請填整數');if(v.sex!=null&&!['female','male',''].includes(v.sex))throw Error('公式參數無效');if(v.activity!=null&&v.activity!==''&&!Object.hasOwn(NL_ACTIVITY,String(v.activity)))throw Error('活動係數無效');if(v.context!=null&&!['','general','individual'].includes(v.context))throw Error('健康適用情況無效');if(v.mode!=null&&!Object.hasOwn(NL_MODES,v.mode))throw Error('營養管理模式無效');return {age,heightCm:nlNumber(v.heightCm,100,230),sex:v.sex||'',activity:v.activity==null||v.activity===''?null:Number(v.activity),context:v.context||'',mode:v.mode||'balance',exercise:nlText(v.exercise,300),preferences:nlText(v.preferences,300),allergies:nlText(v.allergies,300)};}
function nlEstimate(p,weight){if(!p||p.context!=='general'||!Number.isFinite(p.age)||p.age<19||p.age>78||!Number.isFinite(p.heightCm)||!['female','male'].includes(p.sex)||!Number.isFinite(weight)||weight<1||weight>500)return null;const bmi=weight/(p.heightCm/100)**2;if(bmi<18.5)return null;const ree=10*weight+6.25*p.heightCm-5*p.age+(p.sex==='male'?5:-161);if(ree<=0)return null;return {ree:Math.round(ree),tdee:p.activity?Math.round(ree*p.activity):null};}
function nlTargets(v){v=nlObject(v);const fields={};for(const [k] of NL_KEYS){const x=v[k];if(x==null)continue;nlObject(x);const low=nlNumber(x.low,k==='calories'?1200:0,k==='calories'?10000:1000),high=nlNumber(x.high,k==='calories'?1200:0,k==='calories'?10000:1000);if(low===null&&high===null)continue;if(low!==null&&high!==null&&low>high)throw Error('營養參考下限不可大於上限');if(k==='sugarG'&&low!==null)throw Error('總糖不設定最低攝取目標');fields[k]={low,high};}return fields;}
function nlClean(v){v=nlObject(v);if(v.version!==1)throw Error('營養檔案版本不相容');const profile=nlProfile(v.profile||{});if(!Array.isArray(v.revisions)||v.revisions.length>50000)throw Error('營養目標歷史格式錯誤');const revisions=v.revisions.map(x=>{nlObject(x);if(!validDate(x.day)||!Object.hasOwn(NL_MODES,x.mode)||!['manual','template'].includes(x.source))throw Error('營養目標生效日或來源錯誤');return {day:x.day,mode:x.mode,source:x.source,targets:nlTargets(x.targets),...(x.weightKg==null?{}:{weightKg:nlNumber(x.weightKg,1,500)}),...(x.weightDate==null?{}:{weightDate:validDate(x.weightDate)?x.weightDate:(()=>{throw Error('體重日期無效')})()})};});if(revisions.some((x,i)=>i&&x.day<revisions[i-1].day))throw Error('營養目標歷史日期順序錯誤');if(!Array.isArray(v.completed)||v.completed.length>50000)throw Error('飲食完成確認格式錯誤');const seen=new Set();const completed=v.completed.map(x=>{nlObject(x);if(!validDate(x.day)||seen.has(x.day)||typeof x.signature!=='string'||!/^\w{8}:\w{8}$/.test(x.signature))throw Error('飲食完成確認格式錯誤');seen.add(x.day);return {day:x.day,signature:x.signature};}).sort((a,b)=>a.day.localeCompare(b.day));return {version:1,profile,revisions,completed};}
const nlBlank=()=>({version:1,profile:nlProfile({}),revisions:[],completed:[]});
function nlState(){return currentSettings().nutritionLab==null?nlBlank():nlClean(currentSettings().nutritionLab);}
function nlRevision(nl,date){return nl.revisions.filter(r=>r.day<=date).at(-1)||null;}
function nlSignature(meals){return backupFingerprint(backupFingerprintRows('meals',meals));}
function nlComplete(nl,date,meals){const r=nl.completed.find(x=>x.day===date);return !r?'open':meals.length&&r.signature===nlSignature(meals)?'complete':'changed';}
function nlTotals(meals){return NL_KEYS.map(([key,label,unit])=>{const known=meals.filter(m=>Number.isFinite(m[key]));const sources={label:0,official:0,estimate:0,manual:0,scaled:0,unspecified:0};for(const m of known){const k=m.nutritionSource?.fields?.[key];sources[Object.hasOwn(sources,k)?k:'unspecified']++;}return {key,label,unit,count:meals.length,known:known.length,total:known.length?known.reduce((s,m)=>s+m[key],0):null,sources};});}
function nlStatus(row,target,complete){if(row.total===null)return '資料不足';if(!target)return '未設定參考值';if(target.high!==null&&row.total>target.high)return target.low===null?'已記錄值高於自訂參考上限':'已記錄值高於參考範圍';if(row.known<row.count)return '部分資料，暫不判斷';if(target.low!==null&&row.total<target.low)return complete?'低於參考值（非缺乏診斷）':'目前低於參考值';return complete?'符合參考值':'目前符合參考值';}
function nlTemplate(est){if(!est?.tdee||est.tdee<1400||est.tdee>9000)return null;const e=est.tdee;return {calories:{low:Math.round(e*.95/10)*10,high:Math.round(e*1.05/10)*10},proteinG:{low:Math.round(e*.10/4),high:Math.round(e*.35/4)},carbG:{low:Math.round(e*.45/4),high:Math.round(e*.65/4)},fatG:{low:Math.round(e*.20/9),high:Math.round(e*.35/9)},fiberG:{low:25,high:null}};}
// Only add the new setting to validation and fingerprints when present: older exports retain exact old fingerprints.
const nlOriginalValidate=validateRecord;
validateRecord=function(store,r,fromCSV=false){const out=nlOriginalValidate(store,r,fromCSV);if(store==='settings'&&Object.hasOwn(r,'nutritionLab'))out.nutritionLab=nlClean(r.nutritionLab);return out;};
const nlOriginalFingerprintRows=backupFingerprintRows;
backupFingerprintRows=function(store,rows){const out=nlOriginalFingerprintRows(store,rows);return store==='settings'?out.map((r,i)=>Object.hasOwn(rows[i],'nutritionLab')?{...r,nutritionLab:nlClean(rows[i].nutritionLab)}:r):out;};
let nlBusy=false,nlDraftDirty=false,nlTemplateUsed=false,nlDraftBase='',nlTemplateWeight=null;
const nlInput=(id,label,min,max,step=1)=>`<label for="${id}">${label}<input id="${id}" type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" placeholder="未設定"></label>`;
const nlSelect=(id,label,options)=>`<label for="${id}">${label}<select id="${id}">${options.map(([k,v])=>`<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select></label>`;
function nlSetup(){const panel=slDetails('nlProfile','個人營養檔案');panel.innerHTML=`<summary><span class="sl-fold-title">個人營養檔案</span><span class="sl-fold-value"></span></summary><div class="nl-profile-body"><p class="hint">僅保存在此裝置與完整 JSON。一般成人參考，不替代營養師。設定可留空；沒有確認目標時不做個人達標判斷。</p><div class="nl-fields">${nlInput('nlAge','年齡（歲）',19,120)}${nlInput('nlHeight','身高（cm）',100,230,.1)}${nlSelect('nlSex','公式使用的性別參數',[['','未設定'],['female','女性係數'],['male','男性係數']])}${nlSelect('nlActivity','活動量（估算係數）',[['','未設定'],...Object.entries(NL_ACTIVITY)])}${nlSelect('nlMode','管理模式',Object.entries(NL_MODES))}${nlSelect('nlContext','公式適用情況',[['','尚未確認'],['general','一般健康成人'],['individual','有特殊需求／需專業評估']])}</div><p class="tiny">未成年、孕哺期、疾病、飲食疾患或其他特殊需求，請選擇專業評估；不提供自動熱量限制。</p><div class="nl-fields"><label>運動習慣（選填）<textarea id="nlExercise" maxlength="300" rows="2"></textarea></label><label>偏好／忌口（選填）<textarea id="nlPreferences" maxlength="300" rows="2"></textarea></label><label>過敏食物（選填）<textarea id="nlAllergies" maxlength="300" rows="2"></textarea></label></div><div id="nlEstimate" class="nl-estimate" aria-live="polite"></div><p class="tiny">Mifflin–St Jeor（1990）估算靜息能量 REE（常作 BMR 近似值），非實測 BMR；10×kg＋6.25×cm−5×歲＋性別係數（男＋5、女−161）。原研究19–78歲；TDEE＝REE×自選活動係數，活動係數為粗估假設，誤差因人而異。體重更新不自動修改目標。</p><button type="button" id="nlTemplate" class="secondary-btn">試填維持能量參考（不儲存）</button><p class="tiny">試填以估計維持能量±5%作介面參考、成人 AMDR 蛋白質10–35%、碳水45–65%、脂肪20–35%能量換算，纖維25g（WHO）。不是精確處方或減脂熱量；各範圍不代表可同時取各上限。總糖不是添加糖／游離糖。</p><h3>每日營養參考設定</h3><p class="tiny">可自行輸入建議範圍，僅填左側為目標下限，僅填右側為自訂參考上限（非醫學耐受上限）。兩格留空即停用該項。熱量不接受低於1200的值，這不是任何人的安全最低攝取量；更低或特殊需求應由專業人員評估。</p><div class="nl-target-edit">${NL_KEYS.map(([k,label,unit])=>`<div><strong>${label}（${unit}）</strong><div class="nl-fields">${k==='sugarG'?'':nlInput('nl-'+k+'-low','下限／目標',k==='calories'?1200:0,k==='calories'?10000:1000,.1)}${nlInput('nl-'+k+'-high','參考上限',k==='calories'?1200:0,k==='calories'?10000:1000,.1)}</div></div>`).join('')}</div><p class="tiny" id="nlEffective"></p><div class="nl-actions"><button type="button" id="nlSave" class="primary-btn">儲存營養檔案及目標</button><button type="button" id="nlReset" class="secondary-btn">取消未儲存修改</button></div><p id="nlProfileStatus" class="hint" role="status"></p><details id="nlHistory"><summary>歷史目標生效紀錄</summary><div id="nlHistoryList"></div></details><p class="tiny">參考：<a href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noopener noreferrer">Mifflin–St Jeor</a> · <a href="https://www.nationalacademies.org/read/27957/chapter/5" target="_blank" rel="noopener noreferrer">National Academies AMDR</a> · <a href="https://www.who.int/news-room/fact-sheets/detail/healthy-diet" target="_blank" rel="noopener noreferrer">WHO 健康飲食</a> · <a href="https://www.hpa.gov.tw/Pages/List.aspx?nodeid=4613" target="_blank" rel="noopener noreferrer">國健署 DRIs</a>。</p></div>`;$('personalAI').after(panel);
 const metrics=$('foodCalories').closest('.food-metrics');metrics.classList.add('nl-legacy');metrics.hidden=true;metrics.setAttribute('aria-hidden','true');const dash=slEl('article','card nl-dashboard');dash.id='nlDashboard';dash.innerHTML='<div class="row-split"><h2 id="nlDayTitle">今日營養</h2><button type="button" class="text-button" id="nlOpenProfile">營養目標設定 →</button></div><div id="nlDashContent"></div><div class="nl-complete"><p id="nlCompleteStatus" class="hint"></p><button type="button" id="nlComplete" class="secondary-btn">確認當日飲食完成</button></div><details id="nlAdvice"><summary>飲食建議（本機）</summary><div id="nlAdviceContent"></div></details>';metrics.after(dash);$('macroSummary').closest('details').querySelector('summary').firstChild.textContent='營養數據明細 ';$('nlOpenProfile').onclick=()=>{navTo('settings');panel.open=true;requestAnimationFrame(()=>panel.scrollIntoView({block:'start'}));};panel.addEventListener('input',()=>{nlDraftDirty=true;nlTemplateUsed=false;nlTemplateWeight=null;nlRenderEstimate();});$('nlReset').onclick=()=>{nlDraftDirty=false;nlFillProfile(true);$('nlProfileStatus').textContent='已取消未儲存修改';};$('nlTemplate').onclick=()=>{try{const p=nlReadProfile(),w=nlWeight(),est=nlEstimate(p,w?.kg),t=nlTemplate(est);if(!t)throw Error('資料不足或不適合自動試填，請以專業評估設定');if(!confirm('只試填維持能量參考，不會自動設定減脂缺口或儲存。將取代本次未儲存的目標欄位，繼續？'))return;nlFillTargets(t);nlDraftDirty=true;nlTemplateUsed=true;nlTemplateWeight=w;nlRenderEstimate();$('nlProfileStatus').textContent='已試填，請核對後再儲存。';}catch(e){$('nlProfileStatus').textContent=e.message;}};$('nlSave').onclick=nlSave;$('nlComplete').onclick=nlToggleComplete;
}
function nlWeight(){return [...state.weights].filter(w=>w.date<=localDay()&&validDate(w.date)&&Number.isFinite(w.kg)&&w.kg>0).sort(byDateDesc)[0]||null;}
const nlVal=id=>{const el=$(id);if(el.validity?.badInput)throw Error('請輸入有效數字');return el.value===''?null:Number(el.value);};
function nlReadProfile(){return nlProfile({age:nlVal('nlAge'),heightCm:nlVal('nlHeight'),sex:$('nlSex').value,activity:nlVal('nlActivity'),mode:$('nlMode').value,context:$('nlContext').value,exercise:$('nlExercise').value,preferences:$('nlPreferences').value,allergies:$('nlAllergies').value});}
function nlReadTargets(){return nlTargets(Object.fromEntries(NL_KEYS.map(([k])=>[k,{low:k==='sugarG'?null:nlVal('nl-'+k+'-low'),high:nlVal('nl-'+k+'-high')}])));}
function nlFillTargets(t){for(const [k] of NL_KEYS){if(k!=='sugarG')$('nl-'+k+'-low').value=t[k]?.low??'';$('nl-'+k+'-high').value=t[k]?.high??'';}}
function nlFillProfile(force=false){if(!$('nlProfile'))return;const n=nlState(),r=nlRevision(n,localDay()),key=backupCanonical({profile:n.profile,revision:r});if(force||!nlDraftDirty&&key!==nlDraftBase){const p=n.profile;for(const [id,k] of [['nlAge','age'],['nlHeight','heightCm'],['nlSex','sex'],['nlActivity','activity'],['nlMode','mode'],['nlContext','context'],['nlExercise','exercise'],['nlPreferences','preferences'],['nlAllergies','allergies']])$(id).value=p[k]??'';nlFillTargets(r?.targets||{});nlDraftDirty=false;nlTemplateUsed=false;nlTemplateWeight=null;nlDraftBase=key;}slValue($('nlProfile'),Object.keys(r?.targets||{}).length?NL_MODES[n.profile.mode]+' · 已設定':'尚未設定目標');$('nlEffective').textContent=r?`目前目標生效：${r.day}；本次儲存以今天起生效，較早日期不變。`:'尚未設定目標；儲存後自今天起生效，不補填歷史目標。';$('nlHistoryList').innerHTML=n.revisions.length?[...n.revisions].reverse().map(x=>`<div class="nl-history-row"><strong>${esc(x.day)} · ${esc(NL_MODES[x.mode])}</strong><small>${x.source==='template'?'維持參考試填':'手動設定'}${x.weightKg!=null?' · 體重基準 '+numFmt(x.weightKg)+' kg（'+esc(x.weightDate||'日期未提供')+'）':''}</small><small>${NL_KEYS.filter(([k])=>x.targets[k]).map(([k,l,u])=>esc(l+' '+nlReference(x.targets[k],u))).join('；')||'未設定參考值'}</small></div>`).join(''):'尚無歷史目標。';nlRenderEstimate();}
function nlRenderEstimate(){if(!$('nlEstimate'))return;const w=nlWeight(),goal=currentSettings().targetKg;let p,est;try{p=nlReadProfile();est=nlEstimate(p,w?.kg);}catch(e){$('nlEstimate').textContent=e.message;$('nlTemplate').disabled=true;return;}$('nlEstimate').innerHTML=`<p>最近體重：${w?numFmt(w.kg)+' kg（'+esc(w.date)+'）':'尚無紀錄'} · 既有目標：${Number.isFinite(goal)?numFmt(goal)+' kg':'尚未設定'}</p><p>靜息能量（BMR 近似）：<strong>${est?numFmt(est.ree)+' kcal／日':'資料不足或公式不適用'}</strong></p><p>每日總消耗（TDEE）：<strong>${est?.tdee?numFmt(est.tdee)+' kcal／日':'尚無估算'}</strong></p><button type="button" class="text-button" data-add="target">修改既有體重目標 →</button>`;$('nlTemplate').disabled=nlBusy||!nlTemplate(est);}
async function nlWrite(fn){if(nlBusy)return;nlBusy=true;$('nlSave').disabled=true;$('nlComplete').disabled=true;try{await (prefQueue=prefQueue.catch(()=>{}).then(async()=>{const next=fn(nlState());await saveSettings({nutritionLab:nlClean(next)});}));}finally{nlBusy=false;$('nlSave').disabled=false;nlRenderDashboard();nlRenderEstimate();}}
async function nlSave(){if(nlBusy)return;try{const p=nlReadProfile(),targets=nlReadTargets(),today=localDay(),w=nlTemplateUsed?nlTemplateWeight:nlWeight(),source=nlTemplateUsed?'template':'manual';await nlWrite(n=>{if(n.revisions.some(r=>r.day>today))throw Error('存在未來生效的目標，請先確認裝置日期');const previous=nlRevision(n,today);if(!previous||backupCanonical(previous.targets)!==backupCanonical(targets)||previous.mode!==p.mode){n.revisions.push({day:today,mode:p.mode,source,targets,...(w?{weightKg:w.kg,weightDate:w.date}:{})});}n.profile=p;return n;});nlDraftDirty=false;nlFillProfile(true);$('nlProfileStatus').textContent='營養檔案已儲存；歷史較早日期不變。';toast('營養檔案已儲存');}catch(e){$('nlProfileStatus').textContent='未完成儲存：'+e.message;}}
function nlReference(t,unit){if(!t)return '未設定';return t.low!==null&&t.high!==null?`${numFmt(t.low)}–${numFmt(t.high)} ${unit}`:t.low!==null?`至少 ${numFmt(t.low)} ${unit}`:`至多 ${numFmt(t.high)} ${unit}`;}
function nlAdvice(rows,targets,complete,profile){const by=Object.fromEntries(rows.map(r=>[r.key,r]));if(profile.context==='individual')return ['特殊營養需求請依專業評估；本機只呈現紀錄與已設定的參考值。'];if(!rows[0].count)return ['先記錄實際吃過的食物，再查看飲食觀察。'];const out=[];for(const [k,msg] of [['proteinG','可考慮搭配豆類、魚、蛋或其他適合的蛋白質來源。'],['fiberG','可考慮增加蔬菜、水果、全穀或豆類。']]){const r=by[k],t=targets[k];if(r.known===r.count&&t?.low!=null&&r.total<t.low)out.push((complete?'當日已記錄':'目前已記錄')+r.label+'低於參考值；'+msg);}if(rows.some(r=>r.known<r.count))out.push('部分營養欄位未填，不能據此判定不足。');if(!Object.keys(targets).length)out.push('尚未設定營養參考值，可先建立個人營養檔案。');if(by.calories.total!=null&&targets.calories?.high!=null&&by.calories.total>targets.calories.high)out.push('已記錄熱量高於參考範圍；維持規律用餐，不需跳餐或以運動補償。');if(complete&&targets.calories?.low!=null&&by.calories.known===by.calories.count&&by.calories.total<targets.calories.low)out.push('當日已記錄熱量低於參考範圍；若經常如此或有不適，可尋求營養師評估。');if(!out.length)out.push('保持規律、多樣且均衡的飲食；單日紀錄不能判斷長期營養狀況。');if(profile.allergies||profile.preferences)out.push('食物例子需依個人忌口與過敏調整，不是已驗證安全的餐單。');return out;}
function nlRenderDashboard(){if(!$('nlDashboard'))return;const date=state.day,meals=dayMeals(date),n=nlState(),rev=nlRevision(n,date),targets=rev?.targets||{},rows=nlTotals(meals),completion=nlComplete(n,date,meals),complete=completion==='complete';$('nlDayTitle').textContent=date===localDay()?'今日營養':'當日營養';$('nlDashContent').innerHTML=`<p class="tiny nl-date">${esc(date)} · ${meals.length} 筆飲食 · ${rev?'參考目標 '+esc(rev.day)+' 生效':'當日尚無參考目標'}</p><div class="nl-nutrient-grid">${rows.map(r=>{const t=targets[r.key],basis=t?.high??t?.low,ratio=basis>0&&r.total!==null?Math.min(100,Math.max(0,r.total/basis*100)):null;return `<div class="nl-nutrient ${r.key==='calories'?'nl-energy':r.key==='sugarG'?'nl-sugar':''}"><span class="nl-label">${r.label}</span><strong>${r.total===null?'—':numFmt(r.total)} <small>${r.unit}</small></strong><span class="nl-ref">${esc(nlReference(t,r.unit))}</span>${ratio===null?'':`<div class="nl-track" role="img" aria-label="已記錄量相對${t.high!==null?'參考上界':'目標下限'}的比例"><span style="width:${ratio}%"></span></div>`}<small>${r.known}/${r.count} 筆有數值 · ${esc(nlStatus(r,t,complete))}</small></div>`;}).join('')}</div><p class="tiny">合計僅含已知數值，可能包含估算；來源沿用每筆紀錄。長條為相對參考值比例，非越高越好。總糖不是添加糖。${complete?'已確認記錄完成仍不代表各營養欄位皆完整。':'尚未確認全天記錄完整，不推定熱量缺口。'}</p>`;$('nlCompleteStatus').textContent=complete?'✓ 已確認本日飲食記錄完成':completion==='changed'?'紀錄已變動，請重新確認完整性':date>localDay()?'未來日期不能確認':!meals.length?'尚無飲食紀錄':'尚未確認完整（選填）';$('nlComplete').textContent=complete?'撤銷完成確認':completion==='changed'?'重新確認記錄完成':'確認本日飲食記錄完成';$('nlComplete').disabled=nlBusy||date>localDay()||(!meals.length&&completion==='open');if(!meals.length&&completion==='changed'){$('nlComplete').textContent='撤銷舊確認';}$('nlAdviceContent').innerHTML=nlAdvice(rows,targets,complete,n.profile).map(t=>`<p class="hint">${esc(t)}</p>`).join('')+'<p class="tiny">本機規則，不是診斷或實際餐單；未呼叫 AI。</p>';const sourceLabels={label:'標示',official:'官方資料',estimate:'估算',manual:'手動輸入',scaled:'換算',unspecified:'來源未標記'};const old=$('nlSourceDetail');if(old)old.remove();const detail=slEl('div','nl-source-detail');detail.id='nlSourceDetail';detail.innerHTML='<h3>六項營養資料來源</h3>'+rows.map(r=>`<div class="nl-source-row"><strong>${r.label}</strong><small>${Object.entries(r.sources).filter(([,v])=>v).map(([k,v])=>sourceLabels[k]+' '+v+' 筆').join(' · ')||'尚無已知值'}${r.count>r.known?' · 未填 '+(r.count-r.known)+' 筆':''}</small></div>`).join('')+'<p class="tiny">保留既有來源分類；標示、官方資料或手動輸入不代表實際測量攝取量，未標記不推定來源。</p>';$('macroSummary').append(detail);}
async function nlToggleComplete(){if(nlBusy)return;const date=state.day,meals=dayMeals(date);if(date>localDay())return;const n=nlState(),status=nlComplete(n,date,meals),remove=status==='complete'||!meals.length;if(remove&&status==='open')return;try{await nlWrite(next=>{const current=dayMeals(date);if(!remove&&!current.length)throw Error('尚無飲食紀錄');next.completed=next.completed.filter(x=>x.day!==date);if(!remove)next.completed.push({day:date,signature:nlSignature(current)});return next;});toast(remove?'已撤銷完成確認':'已確認飲食記錄完成');}catch(e){toast('確認未儲存：'+e.message);}}
const nlOriginalFood=renderFood;renderFood=function(){nlOriginalFood();nlRenderDashboard();};
const nlOriginalPersonal=renderPersonal;renderPersonal=function(){nlOriginalPersonal();nlFillProfile();};

slSetup();
nlSetup();
boot();
// Expose pure calculation helpers for local smoke tests only. No private records exposed.
window.SlowdayMath={qdTimeSlot,dailyLedger,isCardExpense,editorMethod,cardSpending,cardLabel,localDay,addDays,validDate,validMonth,monthShift,scheduledDate,recurringApplies,recurringTransaction,moneyParse,fmtMoney,parseCSV,fitdaysDate,fitdaysFromJSON,fitdaysFromCSV,readFitdaysPaste,parseAIMeal,bodySeries,bodyMetric,fitdaysPct,scaledNutrition,recipeNutrition,validateRecipe,validatePlan,installmentSchedule,annualReport,rangeSummary,nutritionSummary,validateRecord,parseAIRecipe,findCopyMeals,validateInjection,validateInjectionReminder,checkUniqueInjections,injectionSchedule,portionGrams,cleanPortionBasis,makePortionBasis,portionResult,samePortionResult,basisForNewMeal,finishSavedPortion,recentUsage,compareUsage,historicalCategory,weeklyCoverage,cleanBackupCheck,cleanRecipeLinks,cleanNoSpendDates,effectiveNoSpend};
})();
