/* 慢慢日常 — offline-first personal PWA. No analytics, network API or external libraries. */
(function(){
'use strict';
const $=(id)=>document.getElementById(id);
const CATEGORIES={expense:['餐飲','飲料','購物','服飾配件','美妝保養','醫美','交通','旅行住宿','日常','生活用品','3C家電','娛樂','收藏嗜好','運動健身','醫療','寵物','住房','水電瓦斯','通訊網路','訂閱會員','保險','貸款','教育學習','送禮人情','稅金規費','手續費','其他支出'],income:['薪資','獎金','兼職','投資','退款','其他收入']};
const PAYMENT_METHODS=['現金','信用卡','轉帳','其他'];
const SLOTS=['早餐','午餐','晚餐','點心','其他'];
const DATASETS={transactions:'記帳',meals:'飲食',weights:'體重',favorites:'常用食物',budgets:'預算',recurring:'固定收支規則',recurringHistory:'固定月份狀態',cards:'信用卡',billChecks:'信用卡帳單核對'};
const CSV_COLS={transactions:['id','date','type','category','title','amountTWD','method','note','createdAt','recurringId','recurringMonth','cardId'],meals:['id','date','slot','name','portion','calories','proteinG','createdAt'],weights:['id','date','kg','bodyFatPct','bmi','leanBodyMassKg','muscleKg','waterPct','createdAt'],favorites:['id','name','portion','calories','proteinG','createdAt'],budgets:['id','month','category','amountTWD'],recurring:['id','title','type','category','amountTWD','day','startMonth','endMonth','method','note','mode','enabled','createdAt','cardId'],recurringHistory:['id','recurringId','month','status','txId','createdAt'],cards:['id','bank','name','last4','enabled','createdAt','closeDay','dueDay'],billChecks:['id','cardId','month','startDate','endDate','dueDate','actualCents','note','createdAt']};
const STORE_NAMES=window.SlowDB.STORES;
const state={transactions:[],meals:[],weights:[],favorites:[],budgets:[],settings:[],recurring:[],recurringHistory:[],cards:[],billChecks:[],page:'home',month:'',day:'',editor:null};
let activeBodyMetric='weight',activeBodyPeriod=30;
let selectedLedgerDay='',ledgerChartMonth='',searchLimit=30;
let selectedCategory='',categoryMonth='',categoryKind='expense',categoryBusy=false;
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
const fmtMoney=(cents)=>`NT$ ${(Math.round(cents)/100).toLocaleString('zh-TW',{minimumFractionDigits:cents%100?2:0,maximumFractionDigits:2})}`;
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
async function refresh(){for(const s of STORE_NAMES)state[s]=await SlowDB.all(s);renderAll();}
function currentSettings(){return state.settings.find(x=>x.id==='main')||{id:'main',targetKg:null,lastBackupAt:null};}
async function saveSettings(patch){await SlowDB.put('settings',{...currentSettings(),...patch,id:'main'});await refresh();}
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
 const ordered=[...p.pinned.filter(x=>visible.includes(x)),...visible.filter(x=>!p.pinned.includes(x))];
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
function cardField(record,direction){const show=direction==='expense'&&editorMethod(record,'現金')==='信用卡';const selected=record&&isCardExpense(record)?(record.cardId||''):defaultCardId();return `<div class="field full card-select-field" id="cardSelectField" ${show?'':'hidden'}><label for="f-cardId">使用哪張信用卡？</label><select id="f-cardId" name="cardId">${cardOptions(selected)}</select><p class="hint">按刷卡日期計入該月消費；信用卡繳款不要再重複記支出。</p></div>`;}
function refreshCardField(){const form=$('entryForm'),type=state.editor?.type;if(!['tx','recurring'].includes(type))return;const dir=getF(form,'type'),method=getF(form,'method'),field=$('cardSelectField');if(field)field.hidden=!(dir==='expense'&&method==='信用卡');}
function validCardId(id){return !id||state.cards.some(c=>c.id===id);}
async function ensureDefaultCards(){
 const settings=(await SlowDB.all('settings')).find(s=>s.id==='main')||{id:'main',targetKg:null,lastBackupAt:null};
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
 return `<div class="bill-panel"><div class="row-split"><strong>${esc(month)} 結帳期</strong><span class="bill-status">${closed?'已到結帳日':'尚未結帳'}</span></div><p class="hint bill-dates">${esc(cycle.startDate)} ～ ${esc(cycle.endDate)}${cycle.dueDate?`<br>預估繳款日 ${esc(cycle.dueDate)}`:''}</p><div class="bill-amounts"><div><span>${closed?'本期消費預估':'目前累計消費'}</span><strong>${fmtMoney(estimate)}</strong></div><div><span>最近結帳後消費（今日）</span><strong>${unbilled(card,today)==null?'—':fmtMoney(unbilled(card,today))}</strong></div>${actual!=null?`<div><span>銀行實際帳單</span><strong>${fmtMoney(actual)}</strong></div><div><span>差額（實際 − 預估）</span><strong class="${diff===0?'bill-match':'bill-diff'}">${diff>0?'+':''}${fmtMoney(diff)}</strong></div>`:''}</div>${actual!=null?`<p class="hint">${diff===0?'金額相符':'仍有差額，請比對入帳日期、退款、分期或前期餘額。'}${record.note?'<br>'+esc(record.note):''}</p>`:''}<div class="row-split"><button type="button" class="text-button" data-bill-card="${esc(card.id)}" data-bill-month="${esc(month)}">${record?'修改帳單金額':'輸入實際帳單核對'} →</button>${record?`<button type="button" class="text-button" data-bill-delete="${esc(record.id)}">清除核對</button>`:''}</div><details class="bill-tx-details"><summary>本期預估明細（${tx.length} 筆）</summary>${tx.length?[...tx].sort(byDateDesc).map(t=>`<div class="bank-tx"><span>${esc(t.date)} · ${esc(t.title)}</span><button type="button" class="text-button" data-edit="tx:${esc(t.id)}">${fmtMoney(t.amountCents)} →</button></div>`).join(''):'<p class="hint">本期沒有已記錄消費。</p>'}</details></div>`;
}
function monthlyCompare(month){return Array.from({length:6},(_,i)=>{const m=monthShift(month,i-5),tx=monthsTx(m);return {month:m,expense:sumCents(tx.filter(t=>t.type==='expense')),income:sumCents(tx.filter(t=>t.type==='income'))};});}
function renderMonthlyCompare(){const rows=monthlyCompare(state.month),max=Math.max(1,...rows.map(r=>r.expense));$('monthlyCompare').innerHTML=rows.map(r=>`<div class="compare-row"><span>${esc(r.month)}</span><div class="category-meter"><div style="width:${100*r.expense/max}%"></div></div><strong>${fmtMoney(r.expense)}</strong></div>`).join('');const a=rows[4].expense,b=rows[5].expense,d=b-a;$('monthlyCompareHint').textContent=`${state.month} 比上月${d===0?'相同':d>0?'增加 '+fmtMoney(d):'減少 '+fmtMoney(-d)}${state.month===localMonth()?'（本月尚未結束）':''}；只計已記帳支出。`;}
function searchTransactions(query,scope,kind,cardId){const terms=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);return state.transactions.filter(t=>{if(scope==='month'&&!t.date.startsWith(state.month+'-'))return false;if(kind&&t.type!==kind)return false;if(cardId==='unassigned'&&(!isCardExpense(t)||cardFor(t.cardId)))return false;if(cardId&&cardId!=='unassigned'&&(!isCardExpense(t)||t.cardId!==cardId))return false;const hay=[t.title,t.note,t.category,t.date,t.method,t.amountCents/100,cardFor(t.cardId)?cardLabel(cardFor(t.cardId)):''].join(' ').toLocaleLowerCase();return terms.every(v=>hay.includes(v));}).sort(byDateDesc);}
function renderTxSearch(){const el=$('searchCard'),selected=el.value;el.innerHTML='<option value="">全部卡片／付款方式</option>'+state.cards.map(c=>`<option value="${esc(c.id)}">${esc(cardLabel(c))}</option>`).join('')+'<option value="unassigned">未指定信用卡</option>';if([...el.options].some(o=>o.value===selected))el.value=selected;const found=searchTransactions($('searchQuery').value,$('searchScope').value,$('searchKind').value,el.value);$('searchResults').innerHTML=found.length?found.slice(0,searchLimit).map(t=>itemHTML(t,'tx')).join(''):empty('沒有符合條件的收支。');$('searchCount').textContent=`找到 ${found.length} 筆 · 顯示 ${Math.min(searchLimit,found.length)} 筆`;$('searchMore').hidden=found.length<=searchLimit;}
function renderCards(){
 const el=$('creditCardArea'),month=state.month;const opened=new Set([...el.querySelectorAll('details[open][data-card-panel]')].map(x=>x.dataset.cardPanel));
 const cards=[...state.cards].sort((a,b)=>Number(b.enabled)-Number(a.enabled)||CARD_BANKS.indexOf(a.bank)-CARD_BANKS.indexOf(b.bank)||cardLabel(a).localeCompare(cardLabel(b),'zh-TW'));
 const allCardTx=monthsTx(month).filter(isCardExpense);
 const unassigned=allCardTx.filter(t=>!t.cardId||!cardFor(t.cardId));
 const assigned=allCardTx.filter(t=>t.cardId&&cardFor(t.cardId));
 let html=`<div class="card-total"><div><span>本月信用卡消費</span><strong>${fmtMoney(sumCents(allCardTx))}</strong></div><span>已分類 ${assigned.length} 筆・未指定 ${unassigned.length} 筆</span></div>`;
 html+=cards.map(c=>{
  const tx=cardSpending(month,c.id),total=sumCents(tx),cycle=billRecord(c.id,month)||billCycle(c,month);const estimated=cycle?sumCents(billTransactions(c.id,cycle)):null;
  return `<details class="bank-card" data-card-panel="${esc(c.id)}" ${opened.has(c.id)?'open':''}><summary><div><strong>${esc(cardLabel(c))}</strong><small>${tx.length} 筆${c.enabled?'':' · 已停用'}${estimated==null?'':`<br>本期預估 ${fmtMoney(estimated)}`}</small></div><span class="bank-card-total">${fmtMoney(total)} <span aria-hidden="true">⌄</span></span></summary><div class="bank-card-detail">${billPanel(c,month)}<details class="bill-tx-details"><summary>本月刷卡明細（${tx.length} 筆）</summary>${tx.length?[...tx].sort(byDateDesc).map(t=>`<div class="bank-tx"><span>${esc(t.date)} · ${esc(t.title)}</span><strong>${fmtMoney(t.amountCents)}</strong></div>`).join(''):'<p class="hint">這個月還沒有這張卡的消費。</p>'}</details><button type="button" class="text-button" data-edit="card:${esc(c.id)}">編輯卡片／帳單週期</button></div></details>`;
 }).join('');
 if(unassigned.length){html+=`<details class="bank-card bank-unassigned"><summary><div><strong>尚未指定信用卡</strong><small>${unassigned.length} 筆・可編輯舊紀錄補選</small></div><span class="bank-card-total">${fmtMoney(sumCents(unassigned))} ⌄</span></summary><div class="bank-card-detail">${unassigned.map(t=>`<div class="bank-tx"><span>${esc(t.date)} · ${esc(t.title)}</span><button type="button" class="text-button" data-edit="tx:${esc(t.id)}">指定卡片 →</button></div>`).join('')}</div></details>`;}
 $('creditCardArea').innerHTML=html||empty('新增信用卡後，便能查看各卡消費。');
}

function dayMeals(day){return state.meals.filter(m=>m.date===day);}
function numFmt(n){return Number(n||0).toLocaleString('zh-TW',{maximumFractionDigits:2});}
function latestWeight(){return [...state.weights].sort(byDateDesc)[0]||null;}
function getWeightSummary(){const sorted=[...state.weights].sort(byDateDesc),latest=sorted[0];if(!latest)return null;const prev=sorted[1];const end=localDay(),start=addDays(end,-6);const recent=state.weights.filter(w=>w.date>=start&&w.date<=end);const avg=recent.length?recent.reduce((s,w)=>s+w.kg,0)/recent.length:null;return {latest,prev,avg,days:recent.length};}
function renderAll(){renderHome();renderMoney();renderFood();renderWeight();renderSettings();}
function renderHome(){
 const today=localDay();const t=new Date();$('todayLabel').textContent=`${t.getFullYear()} 年 ${t.getMonth()+1} 月 ${t.getDate()} 日　${['週日','週一','週二','週三','週四','週五','週六'][t.getDay()]}`;
 const tx=monthsTx(localMonth());const expense=sumCents(tx.filter(x=>x.type==='expense'));const income=sumCents(tx.filter(x=>x.type==='income'));
 $('homeExpense').textContent=fmtMoney(expense);$('homeBalance').textContent=`本月收入 ${fmtMoney(income)}`;$('homeTodayExpense').textContent=fmtMoney(sumCents(state.transactions.filter(t=>t.date===today&&t.type==='expense')));
 const waiting=state.recurring.filter(r=>r.enabled&&recurringApplies(r,localMonth())&&r.mode==='confirm'&&scheduledDate(r,localMonth())<=today&&['pending','missing'].includes(occurrenceState(r,localMonth()).status)).length;
 $('homeRecurringAlert').hidden=!waiting;$('homeRecurringAlert').textContent=waiting?`✧ 有 ${waiting} 筆固定收支待確認 →`:'';
 const meals=dayMeals(today);$('homeCalories').textContent=numFmt(meals.reduce((s,m)=>s+m.calories,0));$('homeProtein').textContent=`蛋白質 ${numFmt(meals.reduce((s,m)=>s+m.proteinG,0))} g`;
 const w=getWeightSummary();$('homeWeightSummary').innerHTML=w?`<div><div class="big">${numFmt(w.latest.kg)} <small>kg</small></div><p>最近紀錄：${esc(w.latest.date)}</p></div><div><p>近 7 天平均</p><h2>${w.avg===null?'—':numFmt(w.avg)+' kg'}</h2><p>已紀錄 ${w.days} 天</p></div>`:`<p>今天開始留下第一筆體重紀錄吧 ♡</p><button type="button" class="text-button" data-add="weight">新增體重 ＋</button>`;
 $('homeMealList').innerHTML=meals.length?meals.sort((a,b)=>SLOTS.indexOf(a.slot)-SLOTS.indexOf(b.slot)).slice(0,4).map(m=>itemHTML(m,'meal')).join(''):empty('今天還沒有飲食紀錄，從一餐開始就好。');
}
function itemHTML(r,type){
 if(type==='tx'){return `<div class="item-card"><div class="item-icon ${r.type}">${r.type==='expense'?'−':'＋'}</div><div class="item-body"><div class="item-title">${esc(r.title)}</div><div class="item-sub">${esc(r.date)} · ${esc(r.category)}${r.method?' · '+esc(r.method):''}${isCardExpense(r)&&r.cardId&&cardFor(r.cardId)?' · '+esc(cardLabel(cardFor(r.cardId))):''}${r.recurringId?' · ✧ 固定':''}</div></div><div class="item-value ${r.type==='expense'?'negative':''}">${r.type==='expense'?'−':'＋'}${fmtMoney(r.amountCents)}</div><button class="edit-btn" data-edit="tx:${esc(r.id)}" aria-label="編輯記帳">⋯</button></div>`;}
 if(type==='meal'){return `<div class="item-card"><div class="item-icon">♨</div><div class="item-body"><div class="item-title">${esc(r.name)}</div><div class="item-sub">${esc(r.portion||'未填份量')} · ${esc(r.slot)} · 蛋白質 ${numFmt(r.proteinG)}g</div></div><div class="item-value">${numFmt(r.calories)} <span class="tiny">kcal</span></div><button class="edit-btn" data-edit="meal:${esc(r.id)}" aria-label="編輯飲食">⋯</button></div>`;}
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
 const month=state.month,container=$('recurringArea');
 if(!state.recurring.length){container.innerHTML=empty('尚未建立固定收支，試試每月薪資、房租、訂閱或保險。');return;}
 const rules=[...state.recurring].sort((a,b)=>Number(b.enabled)-Number(a.enabled)||a.day-b.day||a.title.localeCompare(b.title,'zh-TW'));
 const due=rules.filter(r=>r.enabled&&recurringApplies(r,month));
 const plannedIncome=sumCents(due.filter(r=>r.type==='income').map(r=>({amountCents:r.amountCents})));
 const plannedExpense=sumCents(due.filter(r=>r.type==='expense').map(r=>({amountCents:r.amountCents})));
 const outstanding=due.filter(r=>occurrenceState(r,month).status==='pending'||occurrenceState(r,month).status==='missing');
 let html=`<div class="recap-line"><span>本月預定收入 <strong>${fmtMoney(plannedIncome)}</strong></span><span>預定扣款 <strong>${fmtMoney(plannedExpense)}</strong></span></div><p class="hint">預定金額不計入上方實際收支；只有「已入帳」才納入月結餘與預算。尚未到期也可提前確認。</p>`;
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
  html+=`<div class="recurring-item"><div class="recurring-main"><div><strong>${esc(r.title)}</strong><div class="rec-meta">每月 ${r.day} 日${applicable?` · 本月 ${dd(date)}`:''} · ${esc(r.category)} · ${badge}${!r.enabled?' · 暫停中':''}</div></div><strong class="rec-amount ${r.type==='expense'?'negative':''}">${r.type==='expense'?'−':'＋'}${fmtMoney(r.amountCents)}</strong></div><div class="rec-footer"><span class="rec-status ${occ.status==='posted'?'settled':''}">${status}</span><div class="rec-actions">${action}<button type="button" class="text-button" data-edit="recurring:${esc(r.id)}">修改規則</button></div></div></div>`;
 }
 html+=`<p class="tiny">當月尚待處理 ${outstanding.length} 項。修改規則不會回頭更改已入帳的歷史紀錄；停止規則會保留既有記帳。</p>`;
 container.innerHTML=html;
}
function renderMoney(){
 if($('moneyMonth').value!==state.month)$('moneyMonth').value=state.month;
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
 renderRecurring();renderCards();renderMonthlyCompare();renderTxSearch();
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
 const today=localDay(),todayTx=state.transactions.filter(t=>t.date===today),todayIncome=sumCents(todayTx.filter(t=>t.type==='income')),todayExpense=sumCents(todayTx.filter(t=>t.type==='expense'));
 $('todayLedgerDate').textContent=today;
 $('todayLedgerTotals').innerHTML=`<div><span>收入</span><strong>${fmtMoney(todayIncome)}</strong></div><div><span>支出</span><strong>${fmtMoney(todayExpense)}</strong></div>`;
 $('txCount').textContent=`${todayTx.length} 筆`;
 $('txList').innerHTML=todayTx.length?[...todayTx].sort(byDateDesc).map(r=>itemHTML(r,'tx')).join(''):empty('今天還沒有收支紀錄。');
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
function renderFood(){
 if($('foodDay').value!==state.day)$('foodDay').value=state.day;
 const meals=dayMeals(state.day);$('foodCalories').textContent=numFmt(meals.reduce((n,m)=>n+m.calories,0));$('foodProtein').textContent=numFmt(meals.reduce((n,m)=>n+m.proteinG,0));$('foodCount').textContent=meals.length;
 $('favoriteList').innerHTML=state.favorites.length?[...state.favorites].sort((a,b)=>a.name.localeCompare(b.name,'zh-Hant')).map(x=>`<div class="fav-pill"><span class="fav-name">${esc(x.name)}</span><small>${numFmt(x.calories)} kcal</small><button class="fav-add" data-quickfav="${esc(x.id)}" aria-label="加入 ${esc(x.name)} 到飲食紀錄">＋</button><button class="fav-edit" data-edit="favorite:${esc(x.id)}" aria-label="編輯常用食物">⋯</button></div>`).join(''):empty('還沒有常用食物，可以先把常吃的早餐存起來。');
 let out='';for(const slot of SLOTS){const group=meals.filter(m=>m.slot===slot);if(group.length)out+=`<div class="meal-group"><h3>${esc(slot)}</h3>${group.sort(byDateDesc).map(m=>itemHTML(m,'meal')).join('')}</div>`;}
 $('mealList').innerHTML=out||empty('這天還沒有任何飲食紀錄。');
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
 const guide=[0,1,2].map(i=>{const y=28+i*57,v=max-(max-min)*i/2;return `<line x1="39" x2="313" y1="${y}" y2="${y}" stroke="#e8e7dc" stroke-dasharray="4 5"/><text x="33" y="${y+4}" font-size="10" fill="#817e71" text-anchor="end">${numFmt(v)}</text>`;}).join('');
 return `<svg viewBox="0 0 330 173" role="img" aria-label="${esc(metric.label)}最近 ${period} 天趨勢，共 ${rows.length} 筆"><g>${guide}</g>${rows.length>1?`<path d="${line}" fill="none" stroke="#819879" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`:''}${rows.map(x=>`<circle cx="${X(x.date).toFixed(2)}" cy="${Y(x.value).toFixed(2)}" r="4" fill="#819879" stroke="#fffefa" stroke-width="1.3"><title>${esc(x.date)}：${numFmt(x.value)} ${esc(metric.unit)}</title></circle>`).join('')}<text x="39" y="164" font-size="10" fill="#8b877d">${dd(start)}</text><text x="313" y="164" font-size="10" fill="#8b877d" text-anchor="end">${dd(end)}</text></svg>`;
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
 $('bodyChart').innerHTML=bodyLineChart(rows,metric,activeBodyPeriod);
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
 renderBodyComposition();$('weightList').innerHTML=state.weights.length?[...state.weights].sort(byDateDesc).map(w=>itemHTML(w,'weight')).join(''):empty('還沒有體重資料。');
}
function renderSettings(){
 const settings=currentSettings();$('lastBackup').textContent=settings.lastBackupAt?`上次從本裝置匯出備份：${new Date(settings.lastBackupAt).toLocaleString('zh-TW')}`:'尚未建立完整備份';
 const installed=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
 $('installStatus').textContent=installed?'✓ 目前正在主畫面 App 模式使用':'目前為瀏覽器模式；建議在 Safari 選擇「加入主畫面」';
}
function navTo(id){if(!['home','money','food','weight','settings'].includes(id))return;state.page=id;document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${id}`));document.querySelectorAll('.tab').forEach(t=>{const active=t.dataset.nav===id;t.classList.toggle('active',active);if(active)t.setAttribute('aria-current','page');else t.removeAttribute('aria-current');});if(id==='money'){ledgerChartMonth='';renderMoney();}window.scrollTo({top:0,behavior:'instant'});}
function openEditor(type,id=null,extra={}){
 if(type==='bill'){openBillEditor(extra.cardId,extra.month);return;}
 const store=({tx:'transactions',meal:'meals',weight:'weights',favorite:'favorites',budget:'budgets',target:'settings',recurring:'recurring',card:'cards'})[type];if(!store)return;
 const storedRecord=id?state[store].find(x=>x.id===id):null;
 if(id&&!storedRecord){toast('找不到這筆紀錄');return;}
 const record=type==='meal'&&!id&&extra.aiDraft?{...extra.aiDraft,date:state.day,slot:'午餐'}:storedRecord;
 state.editor={type,id};const editing=!!id;
 const titles={tx:'收支',meal:'飲食',weight:'體重',favorite:'常用食物',budget:'每月預算',target:'體重目標',recurring:'每月固定收支',card:'信用卡'};
 $('modalTitle').textContent=(editing?'編輯':'新增')+titles[type];
 $('deleteEntry').hidden=!editing||type==='target';$('saveEntry').textContent='儲存紀錄';
 let html='';
 if(type==='tx'){
  const direction=record?.type||extra.defaultType||'expense';
  html=`<div class="type-chooser"><label><input type="radio" name="type" value="expense" ${direction==='expense'?'checked':''}>支出</label><label><input type="radio" name="type" value="income" ${direction==='income'?'checked':''}>收入</label></div><div class="form-grid">${field('日期','date','date',record?.date||localDay(),'required',true)}${field('項目名稱','title','text',record?.title||'','required maxlength="80" placeholder="例如：午餐"',true)}${field('金額（NT$）','amount','number',record?String(record.amountCents/100):'','required step="0.01" min="0.01" inputmode="decimal"')}${selectField('分類','category',categoryOptions(direction,record?.category),record?.category||categoryOptions(direction)[0])}${selectField('付款方式','method',PAYMENT_METHODS,editorMethod(record,'現金'),true)}${cardField(record,direction)}${noteField('備註（選填）','note',record?.note||'')}</div>`;
 }else if(type==='meal'||type==='favorite'){
  html=`<div class="form-grid">${type==='meal'?field('日期','date','date',record?.date||state.day,'required',true)+selectField('餐別','slot',SLOTS,record?.slot||'午餐',true):''}${field('食物名稱','name','text',record?.name||'','required maxlength="80" placeholder="例如：拿鐵咖啡"',true)}${field('份量','portion','text',record?.portion||'','maxlength="80" placeholder="例如：中杯 1 杯"',true)}${field('熱量（kcal）','calories','number',record?.calories??'','required min="0" max="20000" step="0.01" inputmode="decimal"')}${field('蛋白質（g）','proteinG','number',record?.proteinG??'','required min="0" max="2000" step="0.01" inputmode="decimal"')}</div>`;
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
  html=`<div class="form-grid">${field('目標體重（kg）','kg','number',kg??'','required min="1" max="500" step="0.01" inputmode="decimal"',true)}</div><p class="hint">這只是自己設定的目標，App 不會自動計算減重速度或限制熱量。</p>`;
 }
 $('modalFields').innerHTML=html;clearEditorError();$('editor').showModal();
}
function openBillEditor(cardId,month){const c=cardFor(cardId),old=billRecord(cardId,month),cycle=old||(c&&billCycle(c,month));if(!cycle){toast('請先設定結帳日');return;}state.editor={type:'bill',id:old?.id||null,cardId,month};$('modalTitle').textContent=cardLabel(c)+' 帳單核對';$('saveEntry').textContent='儲存核對';$('deleteEntry').hidden=true;$('modalFields').innerHTML=`<p class="hint">${esc(month)} 結帳期。若銀行實際週期不同，可修改起訖日期；這不會新增支出。</p><div class="form-grid">${field('本期開始日','startDate','date',cycle.startDate,'required')}${field('本期結帳日','endDate','date',cycle.endDate,'required')}${field('帳單繳款截止日（選填）','dueDate','date',cycle.dueDate||'','',true)}${field('實際帳單金額（NT$）','actual','number',old?String(old.actualCents/100):'','required min="0" step="0.01" inputmode="decimal"',true)}${noteField('核對備註（選填）','note',old?.note||'')}</div>`;clearEditorError();$('editor').showModal();}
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
function closeEditor(){if($('editor').open)$('editor').close();state.editor=null;clearEditorError();}
function getF(form,key){return form.elements.namedItem(key)?.value??'';}
function checked(form,key){return form.elements.namedItem(key)?.checked||false;}
async function saveEditor(e){
 e.preventDefault();const edit=state.editor;if(!edit)return;clearEditorError();const {type,id}=edit;const form=$('entryForm');const oldId=id;const now=recentTime();
 try{
  let store,record;
  if(type==='tx'){
   store='transactions';const direction=getF(form,'type');if(!['expense','income'].includes(direction))throw Error('收入與支出類型無效');
   record={id:oldId||idNew(),date:getF(form,'date'),type:direction,category:getF(form,'category'),title:truncate(getF(form,'title'),80),amountCents:moneyParse(getF(form,'amount')),method:getF(form,'method'),cardId:direction==='expense'&&getF(form,'method')==='信用卡'?getF(form,'cardId'):'',note:truncate(getF(form,'note')),createdAt:now,...(oldId?((state.transactions.find(x=>x.id===oldId)?.recurringId)?{recurringId:state.transactions.find(x=>x.id===oldId).recurringId,recurringMonth:state.transactions.find(x=>x.id===oldId).recurringMonth}:{}) : {})};
   if(!validDate(record.date)||!record.title||!categoryOptions(direction,state[store].find(x=>x.id===oldId&&x.type===direction)?.category).includes(record.category))throw Error('請確認日期、名稱及分類');
   if(!validCardId(record.cardId))throw Error('選擇的信用卡不存在');
   if(record.type==='expense'&&record.method==='信用卡'&&!record.cardId&&!oldId)throw Error('請先選擇這筆消費使用的信用卡');
  }else if(type==='meal'||type==='favorite'){
   store=type==='meal'?'meals':'favorites';record={id:oldId||idNew(),name:truncate(getF(form,'name'),80),portion:truncate(getF(form,'portion'),80),calories:asNum(getF(form,'calories'),0,20000),proteinG:asNum(getF(form,'proteinG'),0,2000),createdAt:now};
   if(!record.name)throw Error('請輸入食物名稱');
   if(type==='meal'){record.date=getF(form,'date');record.slot=getF(form,'slot');if(!validDate(record.date)||!SLOTS.includes(record.slot))throw Error('請選擇有效日期與餐別');}
  }else if(type==='weight'){
   store='weights';record={id:oldId||idNew(),date:getF(form,'date'),kg:asNum(getF(form,'kg'),1,500),createdAt:now};for(const [name,max] of Object.entries({bodyFatPct:100,bmi:100,leanBodyMassKg:500,muscleKg:300,waterPct:100})){const v=getF(form,name);if(v!=='')record[name]=asNum(v,0,max);}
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
   store='billChecks';const {cardId,month}=state.editor;const card=cardFor(cardId),old=billRecord(cardId,month),cycle=old||billCycle(card,month);if(!cycle)throw Error('請先設定結帳日');const startDate=getF(form,'startDate'),endDate=getF(form,'endDate'),dueDate=getF(form,'dueDate');if(!validDate(startDate)||!validDate(endDate)||startDate>endDate||!endDate.startsWith(month+'-')||(dueDate&&(!validDate(dueDate)||dueDate<=endDate)))throw Error('請確認帳單期間及繳款日期');record={id:billId(cardId,month),cardId,month,startDate,endDate,dueDate,actualCents:moneyParse(getF(form,'actual'),true),note:truncate(getF(form,'note')),createdAt:old?.createdAt||now};
  }else if(type==='target'){
   await saveSettings({targetKg:asNum(getF(form,'kg'),1,500)});closeEditor();toast('已更新目標體重');return;
  }else return;
  await SlowDB.put(store,record);
  if(type==='budget'&&oldId&&oldId!==record.id)await SlowDB.del('budgets',oldId);
  if(type==='meal'&&!oldId&&checked(form,'saveFavorite')){await SlowDB.put('favorites',{id:idNew(),name:record.name,portion:record.portion,calories:record.calories,proteinG:record.proteinG,createdAt:now});}
  closeEditor();if(type==='recurring')await runAutoRecurring();await refresh();toast('已儲存 ✓');
 }catch(err){
  const existing=type==='weight'?state.weights.find(w=>w.date===getF(form,'date')&&w.id!==oldId):null;
  showEditorError(err.message||'儲存失敗，請再試一次',existing);
 }
}
async function deleteEditor(){const edit=state.editor;if(!edit?.id)return;const store={tx:'transactions',meal:'meals',weight:'weights',favorite:'favorites',budget:'budgets',recurring:'recurring',card:'cards'}[edit.type];if(!store)return;if(store==='cards'&&(state.transactions.some(t=>t.cardId===edit.id)||state.recurring.some(r=>r.cardId===edit.id)||state.billChecks.some(r=>r.cardId===edit.id))){toast('這張卡仍有交易或固定扣款，請改成停用，保留歷史統計');return;}if(!confirm('確定要刪除這筆紀錄嗎？刪除後無法復原。'))return;try{await SlowDB.del(store,edit.id);closeEditor();await refresh();toast('已刪除紀錄');}catch(err){toast('刪除失敗：'+err.message);}}
async function quickFavorite(id){const fav=state.favorites.find(x=>x.id===id);if(!fav)return;try{await SlowDB.put('meals',{id:idNew(),date:state.day,slot:'點心',name:fav.name,portion:fav.portion,calories:fav.calories,proteinG:fav.proteinG,createdAt:recentTime()});await refresh();toast(`已加入 ${fav.name}（${state.day}，點心）`);}catch(err){toast('新增失敗：'+err.message);}}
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
async function backupJson(){try{
 const payload={app:'slowday',version:1,exportedAt:recentTime(),data:{}};for(const s of STORE_NAMES)payload.data[s]=state[s];
 await downloadFile(`慢慢日常_完整備份_${localDay()}.json`,JSON.stringify(payload,null,2),'application/json;charset=utf-8');
 await saveSettings({lastBackupAt:recentTime()});toast('JSON 備份已建立，請確認已存入「檔案」');
 }catch(err){toast(err.name==='AbortError'?'已取消分享，未完成備份':'備份失敗：'+err.message);}}
async function exportCsv(){try{
 const type=$('csvType').value;if(!CSV_COLS[type])throw Error('資料種類不正確');
 const rows=state[type].map(r=>Object.fromEntries(CSV_COLS[type].map(k=>[k,k==='amountTWD'?String(r.amountCents/100):r[k]??''])));
 const csv='\ufeff'+CSV_COLS[type].join(',')+'\r\n'+rows.map(row=>CSV_COLS[type].map(key=>csvValue(row[key])).join(',')).join('\r\n')+'\r\n';
 await downloadFile(`慢慢日常_${DATASETS[type]}_${localDay()}.csv`,csv,'text/csv;charset=utf-8');toast(`已匯出 ${DATASETS[type]} CSV（${rows.length} 筆）`);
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
  return {...tm,...rec,date:r.date,type,category,title,amountCents,method:truncate(csvText(r.method),40),cardId:truncate(csvText(r.cardId),128),note:truncate(csvText(r.note),300)};
 }
 if(store==='meals'||store==='favorites'){
  const name=truncate(csvText(r.name),80);if(!name)throw Error('食物名稱不得為空');
  const ret={...tm,name,portion:truncate(csvText(r.portion),80),calories:asNum(r.calories,0,20000),proteinG:asNum(r.proteinG,0,2000)};
  if(store==='meals'){if(!validDate(r.date)||!SLOTS.includes(r.slot))throw Error('飲食日期或餐別無效');ret.date=r.date;ret.slot=r.slot;}return ret;
 }
 if(store==='weights'){
  if(!validDate(r.date))throw Error('體重日期格式不正確');const weight={...tm,date:r.date,kg:asNum(r.kg,1,500)};for(const [name,max] of Object.entries({bodyFatPct:100,bmi:100,leanBodyMassKg:500,muscleKg:300,waterPct:100})){if(r[name]!==undefined&&r[name]!==null&&r[name]!=='')weight[name]=asNum(r[name],0,max);}return weight;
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
 if(store==='billChecks'){const cardId=truncate(r.cardId,128),month=r.month,startDate=r.startDate,endDate=r.endDate,dueDate=r.dueDate||'',actualCents=Number(r.actualCents);if(!cardId||id!==billId(cardId,month)||!validMonth(month)||!validDate(startDate)||!validDate(endDate)||startDate>endDate||!endDate.startsWith(month+'-')||(dueDate&&(!validDate(dueDate)||dueDate<=endDate))||r.actualCents===''||r.actualCents==null||!Number.isSafeInteger(actualCents)||actualCents<0||actualCents>99999999999)throw Error('帳單核對格式錯誤');return {...tm,cardId,month,startDate,endDate,dueDate,actualCents,note:truncate(csvText(r.note),300)};}
 if(store==='settings'){
  if(id!=='main')throw Error('設定資料 ID 錯誤');const kg=r.targetKg===null||r.targetKg===''||r.targetKg===undefined?null:asNum(r.targetKg,1,500);
  const at=r.lastBackupAt===null||r.lastBackupAt===undefined?null:truncate(r.lastBackupAt,40);
  return {id:'main',targetKg:kg,lastBackupAt:at,cardSetupDone:r.cardSetupDone===true,categoryPrefs:cleanCategoryPrefs(r.categoryPrefs)};
 }
 throw Error('不支援的資料種類');
}
function checkUniqueWeights(items){const days=new Set();for(const w of items){if(days.has(w.date))throw Error(`體重日期 ${w.date} 出現重複，請保留每天一筆`);days.add(w.date);}}
async function importJsonFile(file){
 if(!file||file.size>10_000_000)throw Error('檔案過大或無法讀取（上限 10 MB）');
 const payload=JSON.parse(await file.text());if(payload.app!=='slowday'||payload.version!==1||!payload.data)throw Error('這不是慢慢日常 v1 的 JSON 備份');
 const clean={};for(const s of STORE_NAMES){if((payload.data[s]===undefined&&(s==='recurring'||s==='recurringHistory'||s==='cards'||s==='billChecks'))){clean[s]=[];continue;}if(!Array.isArray(payload.data[s])||payload.data[s].length>50000)throw Error(`${s} 備份格式不正確`);clean[s]=payload.data[s].map(r=>validateRecord(s,r));if(new Set(clean[s].map(r=>r.id)).size!==clean[s].length)throw Error(`${s} 發現重複 ID`);}
 checkUniqueWeights(clean.weights);
 const counts=STORE_NAMES.filter(s=>s!=='settings').map(s=>`${DATASETS[s]} ${clean[s].length} 筆`).join('、');
 if(!confirm(`將以備份檔完整取代這台裝置目前的所有紀錄，無法復原！\n\n檔案：${file.name}\n內容：${counts}\n\n確定還原嗎？建議先匯出目前資料。`))return;
 await SlowDB.replaceAll(clean);await ensureDefaultCards();await refresh();toast('已完整還原 JSON 備份 ✓');
}
async function importCsvFile(file){
 if(!file||file.size>10_000_000)throw Error('CSV 檔案過大（上限 10 MB）');
 const type=$('csvType').value,parsed=parseCSV(await file.text());
 const expected=type==='weights'?['id','date','kg','createdAt']:type==='transactions'?['id','date','type','category','title','amountTWD','method','note','createdAt']:type==='cards'?['id','bank','name','last4','enabled','createdAt']:CSV_COLS[type];if(!expected||expected.some(k=>!parsed.heads.includes(k)))throw Error(`CSV 欄位不符合「${DATASETS[type]}」，請先選擇正確類型`);
 if(parsed.rows.length>50000)throw Error('單次匯入最多 50,000 筆');
 const cleaned=parsed.rows.map((r,i)=>{try{return validateRecord(type,type==='cards'?{...state.cards.find(c=>c.id===r.id),...r}:r,true);}catch(err){throw Error(`第 ${i+2} 行：${err.message}`);}});
 if(new Set(cleaned.map(r=>r.id)).size!==cleaned.length)throw Error('CSV 有重複 ID');
 if(type==='weights')checkUniqueWeights([...state.weights.filter(x=>!cleaned.some(y=>y.id===x.id)),...cleaned]);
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
async function saveFitdaysRecords(records){
 if(!Array.isArray(records)||!records.length)throw Error('沒有可匯入的資料');
 if(records.length>20000)throw Error('一次最多 20,000 筆');
 // Same-day last row wins. Preserve existing IDs so no duplicate day is created.
 const rows=new Map();for(const x of records)rows.set(x.date,{...(rows.get(x.date)||{}),...x});
 const existing=new Map(state.weights.map(w=>[w.date,w]));
 const overwrite=[...rows.keys()].filter(d=>existing.has(d)).length;
 const question=`準備匯入 ${rows.size} 天 FITDAYS／Apple 健康紀錄。\n其中 ${overwrite} 天已有資料，會保留原 ID，更新體重與本次提供的身體數據（其他既有欄位保留）。\n\n請確認日期與數字是否正確；建議先在「設定」備份。確定匯入嗎？`;
 if(!confirm(question))return false;
 const items=[...rows.values()].map(x=>{const old=existing.get(x.date);return {...old,...x,id:old?.id||idNew(),createdAt:old?.createdAt||recentTime(),source:'fitdays-import'};});
 await SlowDB.bulkPut('weights',items);await refresh();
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
  "notes": "估算依據及不確定處，最多 90 字"
}
calories 必須是整份餐點的 kcal 單一數字，proteinG 必須是整份餐點的蛋白質克數單一數字；不能寫單位或區間。資訊不足到無法合理估算時，請先簡短詢問必要細節，不要捏造數字。`;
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
 return {name,portion,calories,proteinG,notes};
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
  el.textContent=`預覽：${meal.name}\n份量：${meal.portion||'尚未提供'}\n熱量：約 ${numFmt(meal.calories)} kcal｜蛋白質：約 ${numFmt(meal.proteinG)} g${meal.notes?'\n備註：'+meal.notes:''}`;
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

function setPasteHint(message,isError=false){
 const el=$('fitdaysPasteHint');el.textContent=message;el.classList.toggle('paste-hint-warning',isError);
}
function previewFitdaysPaste(){
 const el=$('fitdaysJsonPreview'),src=$('fitdaysSyncText').value;
 if(!src.trim()){el.className='sync-preview';el.textContent='尚未貼上資料。匯入前會在這裡顯示日期、體重與是否覆蓋舊紀錄。';return;}
 try{
  const records=readFitdaysPaste(src),byDate=new Map();for(const row of records)byDate.set(row.date,row);
  const rows=[...byDate.values()].sort((a,b)=>b.date.localeCompare(a.date));
  const overwrite=rows.filter(x=>state.weights.some(w=>w.date===x.date)).length;
  let summary=rows.length===1?`資料預覽：${rows[0].date}・${numFmt(rows[0].kg)} kg${rows[0].bodyFatPct!=null?'・體脂 '+numFmt(rows[0].bodyFatPct)+'%':''}${rows[0].bmi!=null?'・BMI '+numFmt(rows[0].bmi):''}${rows[0].leanBodyMassKg!=null?'・淨體重 '+numFmt(rows[0].leanBodyMassKg)+'kg':''}`:
    `資料預覽：${rows.length} 天（${rows[rows.length-1].date} ～ ${rows[0].date}）`;
  if(overwrite)summary+=`。已有 ${overwrite} 天紀錄，確認後將更新`;
  else summary+='。目前沒有相同日期紀錄';
  if(rows.length===1&&rows[0].date<addDays(localDay(),-7))summary+='。請注意：量測日期是較早的日期';
  el.className='sync-preview sync-preview-ok';el.textContent=summary;
 }catch(err){el.className='sync-preview sync-preview-warning';el.textContent='尚無法匯入：'+err.message;}
}
function focusHealthPaste(){
 const area=$('fitdaysSyncText');
 // Select old data so the user can replace it with a single native Paste action.
 area.focus();area.select();area.scrollIntoView({block:'center',behavior:'smooth'});
 setPasteHint('已選取文字欄位。請在欄位上點一下或長按，使用 iPhone 選單中的「貼上」；若已有舊資料，貼上時會取代它。');
}
async function pasteHealthClipboard(){
 const area=$('fitdaysSyncText');
 try{
  if(!navigator.clipboard?.readText)throw Error('clipboard unavailable');
  // Directly invoked by the user's click; Safari may show its own Paste authorization UI.
  const value=await navigator.clipboard.readText();
  if(!value.trim())throw Error('empty clipboard');
  area.value=value;previewFitdaysPaste();
  setPasteHint('已取得剪貼簿文字。請核對下方日期與公斤數，再決定是否匯入。');
 }catch(err){
  focusHealthPaste();
  setPasteHint('iPhone 限制直接讀取剪貼簿：已選取欄位。請點一下／長按欄位，選擇「貼上」，不要再次按快速貼上。',true);
 }
}
async function importFitdaysText(){
 try{
  const records=readFitdaysPaste($('fitdaysSyncText').value);
  const saved=await saveFitdaysRecords(records);
  if(saved){$('fitdaysSyncText').value='';previewFitdaysPaste();setPasteHint('已匯入成功，舊 JSON 已清空。下次請重新執行捷徑，貼上新的量測資料。');}
 }catch(err){alert('FITDAYS／Apple 健康匯入失敗：'+err.message);previewFitdaysPaste();}
}
async function importFitdaysCsvFile(file){
 if(!file)throw Error('請選取 CSV 檔案');if(file.size>10_000_000)throw Error('CSV 檔案不能超過 10 MB');
 if(!file.name.toLowerCase().endsWith('.csv'))throw Error('請先將 Excel／Numbers 檔案轉存為 CSV');
 const s=await file.text();if(s.slice(0,2)==='PK')throw Error('這是 Excel 檔案，不是真正的 CSV。請先用 Numbers 匯出 CSV');
 return saveFitdaysRecords(fitdaysFromCSV(s));
}
function setupEvents(){
 document.addEventListener('click',(e)=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.catOp){changeCategory(btn.dataset.catOp,btn.dataset.catName);return;}
  if(btn.dataset.categoryDetail){selectedCategory=selectedCategory===btn.dataset.categoryDetail?'':btn.dataset.categoryDetail;renderCategoryBreakdown(monthsTx(state.month));return;}
  if(btn.hasAttribute('data-close-category')){selectedCategory='';renderCategoryBreakdown(monthsTx(state.month));return;}
  if(btn.dataset.billCard){openBillEditor(btn.dataset.billCard,btn.dataset.billMonth);return;}
  if(btn.dataset.billDelete){if(confirm('清除這筆帳單核對？原本消費不受影響。'))SlowDB.del('billChecks',btn.dataset.billDelete).then(refresh).catch(err=>toast(err.message));return;}
  if(btn.dataset.nav){navTo(btn.dataset.nav);return;}
  if(btn.dataset.ledgerDay){const date=btn.dataset.ledgerDay;if(validDate(date)&&date.startsWith(state.month+'-')){selectedLedgerDay=selectedLedgerDay===date?'':date;renderLedgerDays(monthsTx(state.month));}return;}
  if(btn.hasAttribute('data-close-ledger')){selectedLedgerDay='';renderLedgerDays(monthsTx(state.month));return;}
  if(btn.dataset.recOp){const id=btn.dataset.recId,month=btn.dataset.recMonth,op=btn.dataset.recOp;recurringMark(id,month,op).catch(err=>toast(err.message));return;}
  if(btn.dataset.bodyMetric){activeBodyMetric=btn.dataset.bodyMetric;renderBodyComposition();return;}
  if(btn.dataset.bodyPeriod){activeBodyPeriod=Number(btn.dataset.bodyPeriod);renderBodyComposition();return;}
  if(btn.dataset.add){openEditor(btn.dataset.add,null,{defaultType:btn.dataset.defaultType});return;}
  if(btn.dataset.edit){const val=btn.dataset.edit;const pos=val.indexOf(':');openEditor(val.slice(0,pos),val.slice(pos+1));return;}
  if(btn.dataset.quickfav){quickFavorite(btn.dataset.quickfav);return;}
  if(btn.hasAttribute('data-close')){closeEditor();return;}
 });
 $('categoryKind').addEventListener('change',e=>{categoryKind=e.target.value;$('categoryManageStatus').textContent='';renderCategoryManager();});
 $('categoryAddForm').addEventListener('submit',e=>{e.preventDefault();changeCategory('add',$('newCategory').value);});
 $('entryForm').addEventListener('submit',saveEditor);
 $('editExistingWeight').addEventListener('click',()=>{
  const id=$('editExistingWeight').dataset.existingId;
  if(id&&state.weights.some(w=>w.id===id))openEditor('weight',id);
  else showEditorError('找不到當日紀錄，請先重新載入頁面。');
 });
 $('deleteEntry').addEventListener('click',deleteEditor);
 for(const id of ['searchQuery','searchScope','searchKind','searchCard'])$(id).addEventListener(id==='searchQuery'?'input':'change',()=>{searchLimit=30;renderTxSearch();});$('searchMore').addEventListener('click',()=>{searchLimit+=30;renderTxSearch();});
 $('moneyMonth').addEventListener('change',e=>{if(validMonth(e.target.value)){state.month=e.target.value;renderMoney();}else toast('月份格式不正確');});
 $('foodDay').addEventListener('change',e=>{if(validDate(e.target.value)){state.day=e.target.value;renderFood();updateAITarget();}else toast('日期格式不正確');});
 $('entryForm').addEventListener('change',e=>{if(e.target.name==='type'&&['tx','recurring'].includes(state.editor?.type)){
  const prev=$('f-category')?.value;const cats=categoryOptions(e.target.value);$('f-category').innerHTML=optionList(cats,cats.includes(prev)?prev:cats[0]);
 }if(['type','method'].includes(e.target.name))refreshCardField();});
 $('editor').addEventListener('click',e=>{if(e.target===$('editor'))closeEditor();});
 $('exportJson').addEventListener('click',backupJson);$('exportCsv').addEventListener('click',exportCsv);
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
 $('pasteHealthClipboard').addEventListener('click',pasteHealthClipboard);
 $('focusHealthPaste').addEventListener('click',focusHealthPaste);
 $('fitdaysSyncText').addEventListener('input',previewFitdaysPaste);
 $('clearHealthText').addEventListener('click',()=>{$('fitdaysSyncText').value='';previewFitdaysPaste();setPasteHint('已清除欄位中的文字，原本已儲存的體重紀錄不受影響。');});
 $('importFitdaysCsvBtn').addEventListener('click',()=>$('fitdaysCsvFile').click());
 $('fitdaysCsvFile').addEventListener('change',async(e)=>{try{await importFitdaysCsvFile(e.target.files[0]);}catch(err){alert('FITDAYS CSV 匯入失敗：'+err.message);}finally{e.target.value='';}});
 window.addEventListener('online',updateNetwork);window.addEventListener('offline',updateNetwork);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)runAutoRecurring().then(refresh).catch(err=>console.warn('固定收支同步失敗',err));});
}
function updateNetwork(){const online=navigator.onLine;$('netStatus').textContent=online?'● 本機紀錄':'● 離線可用';$('netStatus').classList.toggle('offline',!online);}
async function boot(){
 state.month=localMonth();state.day=localDay();$('moneyMonth').value=state.month;$('foodDay').value=state.day;
 setupEvents();updateNetwork();
 try{await SlowDB.open();await ensureDefaultCards();await runAutoRecurring();await refresh();}catch(err){alert('無法開啟本機資料庫：'+err.message+'。請使用一般 Safari 模式並確認裝置有可用空間。');}
 if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{toast('離線快取尚未啟用，請檢查網路連線');}));
 }
}
boot();
// Expose pure calculation helpers for local smoke tests only. No private records exposed.
window.SlowdayMath={dailyLedger,isCardExpense,editorMethod,cardSpending,cardLabel,localDay,addDays,validDate,validMonth,monthShift,scheduledDate,recurringApplies,recurringTransaction,moneyParse,fmtMoney,parseCSV,fitdaysDate,fitdaysFromJSON,fitdaysFromCSV,readFitdaysPaste,parseAIMeal,bodySeries,bodyMetric,fitdaysPct};
})();
