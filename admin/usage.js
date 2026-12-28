import {r2Remaining, r2Report, decision, checkUsage, databaseLimit, percent, size, storageLimit} from './metrics.js?v=r2-4';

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
async function request(path,body,jwt='',test=false,method='POST'){
  const headers={'Content-Type':'application/json',apikey:keys[Number(test)]};
  if(jwt)headers.Authorization='Bearer '+jwt;
  const res=await fetch((test?testHost:liveHost)+path,{
    method,headers,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
  });
  if(!res.ok)throw new Error(String(res.status));
  if(res.status!==204)return res.json();
}
const account=$('account').value;
let mode='login', busy=false, verification='', generation=0;
const revoke=jwt=>{
  if(jwt)request('/auth/v1/logout?scope=local',{},jwt).catch(()=>{});
};

function reveal(visible){
  $('password').type=visible?'text':'password';
  $('reveal').setAttribute('aria-pressed',String(visible));
  $('reveal').setAttribute('aria-label',visible?'隱藏密碼':'顯示密碼');
}
function setBusy(on){
  busy=on;
  for(const id of ['submit','sendCode','setup','forgot','back','reveal']) $(id).disabled=on;
  $('password').readOnly=$('code').readOnly=on;
  $('login').setAttribute('aria-busy',String(on));
}
function screen(next,message=''){
  generation++;
  revoke(verification);
  verification='';
  mode=next;
  const signIn=mode==='login';
  $('login').reset();
  $('password').value=$('code').value='';
  reveal(false);
  $('intro').textContent=signIn?'管理員登入':mode==='signup'?'首次設定密碼，請使用管理員信箱收到的驗證碼。':'請先寄送驗證碼，再設定新密碼。';
  $('codeBox').hidden=$('code').disabled=$('back').hidden=$('passwordHelp').hidden=signIn;
  $('options').hidden=!signIn;
  $('passwordLabel').textContent=signIn?'密碼':'新密碼';
  $('password').autocomplete=signIn?'current-password':'new-password';
  $('password').minLength=signIn?1:12;
  $('submit').textContent=signIn?'登入':'設定密碼並登入';
  $('sendCode').textContent='寄送驗證碼';
  $('hint').textContent=message;
  setBusy(false);
}
function logout(message=''){
  const old=token;
  token='';state=null;liveTab=true;stamp=0;loading=false;
  revoke(old);
  for(const id of ['summary','details','alerts','when','cloud'])$(id).replaceChildren();
  $('report').hidden=$('logout').hidden=true;
  $('access').hidden=false;
  $('recommendation').textContent='何時需要付費？';
  screen('login',message);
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
  const r2=r2Report(live,test);
  const cloud=$('cloud');
  cloud.replaceChildren();
  if(r2){
    warnings.unshift(...r2.alerts);
    if(r2.alerts.length)$('recommendation').textContent='請查看上方的用量提醒';
    if(!r2.unknown){
      const amount=v=>r2.missing?'待核對':v===0?'US$0':v<.01?'低於 US$0.01':'US$'+v.toFixed(2);
      const card=panel('家庭照片 · Cloudflare R2',[
        ['統計期間',r2.start+' ～ '+r2.end],
        ['正式用量',size(live.r2.bytes)],['測試用量',size(test.r2.bytes)],
        ['等待寫入與預留',size(r2.reserved)],
        ['正式剩餘空間',r2.missing?'待核對':size(r2Remaining(live))],
        ['測試剩餘空間',r2.missing?'待核對':size(r2Remaining(test))],
        ['預估儲存費',amount(r2.predicted.storage)],
        ['預估操作費',amount(r2.predicted.a+r2.predicted.b)],
      ]);
      const fee=el('strong',amount(r2.predicted.total),'bill');
      card.querySelector('h2').after(el('p','本期預估費用'),fee);
      bar(card,'照片儲存',r2.bytes,1e10);
      for(const [label,n,max] of [['寫入操作',r2.writes,1e6],['讀取操作',r2.reads,1e7]]){
        const row=el('div',null,'line');
        row.append(el('strong',label),el('span',fmt(n)+' / '+fmt(max)));
        const track=el('progress');track.max=max;track.value=n;track.setAttribute('aria-label',label);
        card.append(row,track);
      }
      card.append(el('p','兩個環境共用一次免費額度。依每日高峰和目前容量，假設剩餘天數空間不變、操作量維持日均。只估算本 App 已記錄的 R2 用量，未含稅、其他服務及帳戶其他檔案。'));
      if(r2.changingRate)card.append(el('p','這期跨越 2027 年 3 月 15 日的費率調整，超額儲存費按較高的新費率預估。'));
      cloud.append(card);
    }
  }else{
    const card=panel('家庭照片 · Cloudflare R2',[['連接狀態','尚未收到用量資料']]);
    card.append(el('p','接通後會在這裡顯示照片用量、預估費用與提醒。'));
    cloud.append(card);
  }
  $('alerts').replaceChildren(...warnings.map(x=>el('p',x)));
  $('when').textContent='更新於 '+time(live.at);
  const sum=$('summary');
  sum.replaceChildren(el('h2','Supabase · 共用檔案空間'));
  if(test){
    const bytes=live.storage+test.storage;
    const line=el('div',null,'line');
    line.append(el('strong',size(bytes)),el('small','共 1 GB'));
    const track=el('progress');track.max=storageLimit;track.value=bytes;track.setAttribute('aria-label','共用檔案空間');
    sum.append(line,track,el('p','已用 '+percent(bytes,storageLimit)+'　·　共 '+fmt(live.photos+test.photos)+' 張家庭照片（含 R2）'),
      el('p','正式 '+size(live.storage)+'　/　測試 '+size(test.storage)));
  } else sum.append(el('p','等待兩個環境的資料'));
  $('live').setAttribute('aria-pressed',String(liveTab));
  $('test').setAttribute('aria-pressed',String(!liveTab));
  const x=liveTab?live:test, details=$('details');
  details.replaceChildren();
  if(!x){details.append(el('p','測試環境暫時無法讀取，請重新整理。'));return;}
  const disks=el('section',null,'panel full');
  if(x.r2){
    bar(disks,'R2 照片 · 保護上限',x.r2.bytes,x.r2.cap);
    disks.append(el('p','目前紀錄有 '+fmt(x.r2.files)+' 張，含 '+fmt(x.r2.mirrors)+' 張保留原檔。待清理 '+fmt(x.r2.cleanup)+' 張。'));
    const scan=x.r2.inventory;
    if(scan?.at&&Number.isSafeInteger(scan.files)&&Number.isSafeInteger(scan.bytes)){
      disks.append(el('p','R2 清點於 '+time(scan.at)+'，共 '+fmt(scan.files)+' 張，'+size(scan.bytes)+'。'+
        (scan.agrees?'與當時紀錄相符。':'請核對差異。')));
    }
  }
  bar(disks,'Supabase 檔案',x.storage,x.ceiling);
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
    panel('家庭照片',[['照片總數',x.photos],['照片大小',size(x.bytes)],['待搬移',x.pending],['暫存用量',size(x.pendingBytes)],['Supabase 照片權限',x.private?'私有':'請檢查']]),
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
  }finally{if(!token||token===current)loading=$('reload').disabled=false;}
}
async function sendCode(){
  if(busy||mode==='login'||verification)return;
  const attempt=generation;
  setBusy(true);
  $('hint').textContent='正在寄送…';
  try{
    if(mode==='signup')await request('/auth/v1/resend',{email:account,type:'signup'});
    else await request('/auth/v1/recover',{email:account});
    if(attempt!==generation)return;
    $('code').value='';
    $('sendCode').textContent='重新寄送';
    $('hint').textContent=mode==='signup'?'請查看管理員信箱。若已驗證過，請改用忘記密碼。':'請輸入管理員信箱最新一封信的驗證碼。';
  }catch(e){
    if(attempt===generation)$('hint').textContent=e.message==='429'?'請稍候一分鐘再試。':'目前無法寄信，請稍後重試。';
  }finally{if(attempt===generation)setBusy(false);}
}
async function submit(){
  if(busy||token)return;
  const attempt=generation;
  const password=$('password').value;
  if(!password)return;
  if(mode!=='login'&&Array.from(password).length<12){
    $('hint').textContent='新密碼請至少使用 12 個字元。';return;
  }
  setBusy(true);
  reveal(false);
  $('hint').textContent='請稍候…';
  let stage='login';
  try{
    if(mode!=='login'){
      if(!verification){
        stage='verify';
        const result=await request('/auth/v1/verify',{email:account,token:$('code').value.trim(),type:mode});
        if(attempt!==generation){revoke(result?.access_token);return;}
        if(!result?.access_token)throw Error('verify');
        verification=result.access_token;
        activeAt=Date.now();
        $('code').value='';
        $('codeBox').hidden=$('code').disabled=true;
        $('intro').textContent='信箱已驗證，請設定新密碼。';
      }
      stage='update';
      await request('/auth/v1/user',{password},verification,false,'PUT');
      if(attempt!==generation)return;
      const prior=verification;
      verification='';
      revoke(prior);
      stage='updated';
    }
    // Only a password-authenticated session is eligible to retrieve totals.
    const session=await request('/auth/v1/token?grant_type=password',{email:account,password});
    if(attempt!==generation){revoke(session?.access_token);return;}
    if(!session?.access_token)throw Error('login');
    $('password').value='';
    token=session.access_token;activeAt=Date.now();
    await refresh();
  }catch(e){
    if(attempt!==generation)return;
    if(stage==='updated'){screen('login','密碼已設定，請使用新密碼登入。');return;}
    if(stage==='update'&&['401','403'].includes(e.message)){
      screen('recovery','驗證已逾時，請重新寄送驗證碼。');return;
    }
    if(e.message==='429')$('hint').textContent='請稍候一分鐘再試。';
    else if(stage==='update')$('hint').textContent='密碼未更新，請換一組新密碼或稍後再試。';
    else if(stage==='verify')$('hint').textContent='請確認驗證碼，或重新寄送一組。';
    else if(['400','401','422'].includes(e.message))$('hint').textContent='無法登入，請確認密碼。第一次使用請先設定密碼。';
    else $('hint').textContent='目前無法連線，請稍後重試。';
  }finally{if(attempt===generation)setBusy(false);}
}
$('provider').href='https://supabase.com/dashboard/org/yjgaarwkiccrvudxanej/usage';
$('login').addEventListener('submit',e=>{e.preventDefault();submit();});
$('setup').onclick=()=>screen('signup');
$('forgot').onclick=()=>screen('recovery');
$('sendCode').onclick=sendCode;
$('back').onclick=()=>screen('login');
$('reveal').onclick=()=>reveal($('password').type==='password');
$('reload').onclick=refresh;
$('logout').onclick=()=>logout('已登出。');
for(const env of ['live','test'])$(env).onclick=()=>{if(state){liveTab=env==='live';draw();}};
function tick(){
  if(!token&&!verification)return;
  if(Date.now()-activeAt>=900000)logout('已自動登出。');
  else if(!document.hidden&&Date.now()-stamp>=300000)refresh();
}
for(const event of ['pointerdown','keydown','touchstart','wheel'])window.addEventListener(event,()=>{tick();activeAt=Date.now();},{passive:true});
setInterval(tick,30000);
document.addEventListener('visibilitychange',tick);
window.addEventListener('pagehide',()=>logout());
if(window.self!==window.top)document.body.replaceChildren();
else {
  const first=location.hash==='#setup';
  if(first)history.replaceState(null,'',location.pathname+location.search);
  screen(first?'signup':'login');
}
