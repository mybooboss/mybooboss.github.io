import {decision, checkUsage, databaseLimit, percent, size, storageLimit} from './metrics.js';

// Public browser identifiers only. The database verifies the account, active
// session and sign-in method before releasing any data. No persistent sessions.
const liveHost='https://odyfanriihfepdgzclla.supabase.co';
const testHost='https://lvzposjsrqsbkmcupkvr.supabase.co';
const keys=['sb_publishable_WeTqBXK6V0ojuBEz_60BnA_OZLuZo98','sb_publishable_B9ODUoEb8bQTgChZBQqeXw_U7CRWNxI'];
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  return n;
};
let token='', state=null, liveTab=true, activeAt=0, stamp=0, loading=false;
const fmt=x=>Number(x).toLocaleString('zh-TW');
const time=t=>new Date(t).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false});
async function request(path,body,jwt='',test=false){
  const headers={'Content-Type':'application/json',apikey:keys[Number(test)]};
  if(jwt)headers.Authorization='Bearer '+jwt;
  const res=await fetch((test?testHost:liveHost)+path,{
    method:'POST',headers,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
  });
  if(!res.ok)throw new Error(String(res.status));
  if(res.status!==204)return res.json();
}
function logout(message=''){
  const old=token;
  token='';state=null;liveTab=true;stamp=0;
  if(old)request('/auth/v1/logout?scope=local',{},old).catch(()=>{});
  for(const id of ['summary','details','alerts','when'])$(id).replaceChildren();
  $('report').hidden=$('logout').hidden=$('again').hidden=$('codeBox').hidden=true;
  $('access').hidden=$('code').required=$('email').readOnly=false;
  $('recommendation').textContent='何時需要付費？';
  $('sent').hidden=false;
  $('login').reset();$('submit').textContent='寄送驗證碼';$('hint').textContent=message;
}
function bar(parent,name,used,total){
  const row=el('div',null,'line');
  row.append(el('strong',name),el('span',percent(used,total)));
  const track=el('progress');track.max=total;track.value=used;track.setAttribute('aria-label',name);
  parent.append(row,track,el('p',size(used)+' / '+size(total)));
}
function panel(title,rows,full=false){
  const card=el('section',null,full?'panel full':'panel'),dl=el('dl');
  card.append(el('h2',title),dl);
  for(const [label,value] of rows){
    const row=el('div');row.append(el('dt',label),el('dd',typeof value==='number'?fmt(value):value));dl.append(row);
  }
  return card;
}
function draw(){
  const {live,test}=state;
  $('recommendation').textContent=decision(live,test);
  const warnings=checkUsage(live,test,Date.now());
  $('alerts').replaceChildren(...warnings.map(x=>el('p',x)));
  $('when').textContent='更新於 '+time(live.at);
  const sum=$('summary');
  sum.replaceChildren(el('h2','共用檔案空間 · 免費方案'));
  if(test){
    const bytes=live.storage+test.storage;
    const line=el('div',null,'line');
    line.append(el('strong',size(bytes)),el('small','共 1 GB'));
    const track=el('progress');track.max=storageLimit;track.value=bytes;track.setAttribute('aria-label','共用檔案空間');
    sum.append(line,track,el('p','已用 '+percent(bytes,storageLimit)+'　·　共 '+fmt(live.photos+test.photos)+' 張家庭照片'),
      el('p','正式 '+size(live.storage)+'　/　測試 '+size(test.storage)));
  } else sum.append(el('p','等待兩個環境的資料'));
  $('live').setAttribute('aria-pressed',String(liveTab));
  $('test').setAttribute('aria-pressed',String(!liveTab));
  const x=liveTab?live:test, details=$('details');
  details.replaceChildren();
  if(!x){details.append(el('p','測試環境暫時無法讀取，請重新整理。'));return;}
  const disks=el('section',null,'panel full');
  bar(disks,'照片空間',x.storage,x.ceiling);
  disks.append(el('p','預留 100 MB 緩衝，正式與測試共用 1 GB。'));
  bar(disks,'資料庫',x.db,databaseLimit);
  const history=el('details');
  history.append(el('summary','近 7 天每日最高用量'));
  if(x.history.length){
    for(const [day,files,db] of x.history)history.append(el('p',day.slice(5).replace('-','/')+'　檔案 '+size(files)+'　資料庫 '+size(db)));
  }else history.append(el('p','尚無紀錄'));
  disks.append(history);
  details.append(disks,
    panel('帳號與家庭',[['已驗證帳號',x.users],['近 30 天登入帳號',x.signedIn30],['Free 家庭',x.households-x.pro],['Pro 家庭',x.pro],['家庭成員席次',x.people],['共同照護的老闆',x.pets]]),
    panel('共享紀錄',[['餵食',x.feeding],['日常照護',x.care],['健康紀錄',x.health],['排程',x.schedule],['待辦總數',x.tasks],['完成回報',x.reports]]),
    panel('家庭照片',[['照片總數',x.photos],['照片大小',size(x.bytes)],['待搬移',x.pending],['暫存用量',size(x.pendingBytes)],['照片權限',x.private?'私有':'請檢查']]),
    panel('服務狀態',[['已登記通知裝置',x.devices],['待發通知',x.pendingPush],['照片自動搬移',x.enabled?'已開啟':'已暫停'],['連續異常次數',x.failed],['最近檢查',x.monitor?time(x.monitor):'尚未檢查']]));
}
async function refresh(){
  if(loading||!token)return;
  const current=token;
  loading=$('reload').disabled=true;
  try{
    const result=await request('/rest/v1/rpc/boo_admin_usage',{},current);
    if(!result?.live?.live||!result.ticket)throw Error('403');
    if(token!==current)return;
    let test=null;
    try{test=await request('/rest/v1/rpc/boo_admin_test_usage',{p_ticket:result.ticket},'',true);}catch{}
    if(token!==current)return;
    state={live:result.live,test:test?.live===false?test:null};
    stamp=Date.now();draw();
    $('access').hidden=true;$('report').hidden=$('logout').hidden=false;
  }catch(e){
    if(token!==current)return;
    if(['401','403'].includes(e.message))logout('沒有查看權限或登入已逾時。');
    else if(!state)logout('目前讀不到用量，請稍後重試。');
    else $('alerts').replaceChildren(el('p','更新失敗，目前顯示上次的資料。'));
  }finally{loading=$('reload').disabled=false;}
}
async function submit(resend,alreadySent=false){
  const email=$('email').value.trim().toLowerCase();
  $('sent').disabled=$('again').disabled=$('submit').disabled=true;
  $('hint').textContent='請稍候…';
  try{
    if($('codeBox').hidden||resend){
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email))),b=>b.toString(16).padStart(2,'0')).join('');
      if(digest!=='2f3c58388feacf009fe243d3a26fe53506ba04717aeed4f27b4042aaa70bdd5a'){$('hint').textContent='請使用指定的管理員信箱。';return;}
      if(!alreadySent)await request('/auth/v1/otp',{email,create_user:false});
      $('sent').hidden=true;
      $('codeBox').hidden=$('again').hidden=false;
      $('email').readOnly=$('code').required=true;
      $('code').value='';$('submit').textContent='查看用量';
      $('hint').textContent='請輸入最新一封信的驗證碼。';$('code').focus();
    }else{
      const session=await request('/auth/v1/verify',{email,token:$('code').value.trim(),type:'email'});
      $('code').value='';
      if(!session?.access_token)throw Error('login');
      token=session.access_token;activeAt=Date.now();
      await refresh();
    }
  }catch(e){
    $('hint').textContent=e.message==='429'?'請稍候一分鐘再試。':$('codeBox').hidden||resend?'目前無法寄信，請稍後重試。':'驗證失敗，請確認驗證碼或重新寄送。';
  }finally{$('sent').disabled=$('again').disabled=$('submit').disabled=false;}
}
$('provider').href='https://supabase.com/dashboard/org/yjgaarwkiccrvudxanej/usage';
$('login').addEventListener('submit',e=>{e.preventDefault();submit(false);});
$('again').onclick=()=>submit(true);
$('sent').onclick=()=>{if($('email').reportValidity())submit(false,true);};
$('reload').onclick=refresh;
$('logout').onclick=()=>logout('已登出。');
for(const env of ['live','test'])$(env).onclick=()=>{if(state){liveTab=env==='live';draw();}};
function tick(){
  if(!token)return;
  if(Date.now()-activeAt>=900000)logout('已自動登出。');
  else if(!document.hidden&&Date.now()-stamp>=300000)refresh();
}
for(const event of ['pointerdown','keydown','touchstart','wheel'])window.addEventListener(event,()=>{tick();activeAt=Date.now();},{passive:true});
setInterval(tick,30000);
document.addEventListener('visibilitychange',tick);
window.addEventListener('pagehide',()=>{if(token)logout();});
if(window.self!==window.top)document.body.replaceChildren();
