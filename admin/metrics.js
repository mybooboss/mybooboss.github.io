export const storageLimit=1e9, databaseLimit=5e8;

export function size(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes===0) return '0 MB';
  const [unit,factor]=bytes>=1e9?['GB',1e9]:bytes>=1e6?['MB',1e6]:bytes>=1e3?['KB',1e3]:['B',1];
  return (bytes/factor).toLocaleString('zh-TW',{maximumFractionDigits:2})+' '+unit;
}

export function percent(bytes,limit) {
  if (!bytes) return '0%';
  if (bytes/limit<0.001) return '低於 0.1%';
  return (Math.floor(bytes/limit*1000)/10)+'%';
}

export function checkUsage(live,test,now) {
  const alerts=[];
  const check=(name,bytes,total)=>{
    const level=[85,75,60].find(x=>bytes*100>=total*x);
    if(level) alerts.push(name+'已達 '+level+'%'+(level===85?'，請儘快檢查剩餘空間。':level===75?'，請評估擴充時間。':'，請留意用量變化。'));
  };
  if(test) check('共用檔案空間',live.storage+test.storage+live.pendingBytes+test.pendingBytes,storageLimit);
  else alerts.push('測試環境暫時無法讀取，共用用量尚未算齊。');
  for(const x of [live,test]) {
    if(!x) continue;
    const env=x.live?'正式':'測試';
    if(!x.private) alerts.push(env+'環境的照片權限需要檢查。');
    if(!x.enabled||!x.monitor||now-Date.parse(x.monitor)>30*60000)
      alerts.push(env+'環境的照片監控未更新，請確認服務狀態。');
    if(x.failed) alerts.push(env+'環境的照片處理異常，請檢查待搬移檔案。');
    check(env+'環境的照片預算',x.storage+x.pendingBytes,x.ceiling);
    check(env+'資料庫',x.db,databaseLimit);
    check(env+'暫存空間',x.pendingBytes,x.queueLimit);
  }
  return alerts;
}

export function decision(live,test) {
  if(!live||!test)return '用量尚未完整，請重新整理';
  const ratios=[(live.storage+test.storage+live.pendingBytes+test.pendingBytes)/storageLimit];
  for(const x of [live,test])ratios.push(x.db/databaseLimit,(x.storage+x.pendingBytes)/x.ceiling);
  const highest=Math.max(...ratios);
  if(highest>=0.85)return '建議現在擴充容量';
  if(highest>=0.75)return '可以開始安排升級';
  if(highest>=0.60)return '開始留意每週用量';
  return '目前容量充足，可先用免費方案';
}

// Combine both environments before applying Cloudflare's included usage ONCE.
// Daily peaks and request counters are app-side estimates, not invoices.
const dayMs=86400000;
function cycle(anchor,now) {
  const first=Date.parse(anchor+'T00:00:00Z');
  if(!Number.isFinite(first)||first>now)return null;
  const day=new Date(first).getUTCDate();
  const d=new Date(now),y=d.getUTCFullYear(),m=d.getUTCMonth();
  const at=month=>Date.UTC(y,month,Math.min(day,new Date(Date.UTC(y,month+1,0)).getUTCDate()));
  const month=now<at(m)?m-1:m;
  return [at(month),at(month+1)];
}
export function costR2(bytes,writes,reads,rate){
  const storage=Math.max(0,Math.ceil(bytes/1e9)-10)*rate;
  const a=Math.max(0,Math.ceil(writes/1e6)-1)*4.5;
  const b=Math.max(0,Math.ceil(reads/1e6)-10)*.36;
  return {storage,a,b,total:storage+a+b};
}
// Photo writers reserve space before sending bytes. Pending copies and
// outstanding reservations cannot be allocated to another household.
export function r2Remaining(x){
  const r=x?.r2;
  if(!r||![r.cap,r.bytes,r.reserved,x.pendingBytes].every(v=>Number.isSafeInteger(v)&&v>=0)||r.cap===0)return null;
  return Math.max(0,r.cap-r.bytes-r.reserved-x.pendingBytes);
}
export function r2Report(live,test,now=Date.now()){
  if(!live?.r2&&!test?.r2)return null;
  const sources=[live?.r2,test?.r2];
  const incomplete={unknown:true,alerts:['R2 兩個環境的統計尚未齊全，費用暫不估算。']};
  if([live,test].some(x=>r2Remaining(x)===null)||sources.some(r=>!r||!Array.isArray(r.daily)||!Number.isFinite(r.bytes)
    ||!Number.isFinite(r.reserved)||!(r.cap>0)||!(r.rate>0))
    ||live.r2.anchor!==test.r2.anchor||live.r2.rate!==test.r2.rate)return incomplete;
  const range=cycle(live.r2.anchor,now);
  if(!range)return incomplete;
  const [start,end]=range;
  const alerts=[];
  const iso=ms=>new Date(ms).toISOString().slice(0,10);
  const today=iso(now);
  let bytes=0,reserved=0,peak=0,writes=0,reads=0,missing=false;
  for(const x of [live,test]){
    const r=x.r2, label=x.live?'正式':'測試';
    bytes+=r.bytes;
    reserved+=r.reserved+x.pendingBytes;
    if(!r.active)alerts.push(label+'環境的 R2 尚未切換。');
    const inventory=r.inventory;
    if(inventory){
      const scan=Date.parse(inventory.at);
      if(!Number.isFinite(scan)||now-scan>3*3600000||!Number.isSafeInteger(inventory.files)||!Number.isSafeInteger(inventory.bytes)){
        missing=true;alerts.push(label+'照片空間尚未完成最新清點。');
      }else if(inventory.agrees!==true){
        missing=true;alerts.push(label+'照片清點結果與紀錄不符，請等下一次清點後再核對。');
      }
    }
    const stamp=Date.parse(r.checked);
    if(!Number.isFinite(stamp)||now-stamp>1800000)missing=true;
    const ratio=(r.bytes+r.reserved+x.pendingBytes)/r.cap;
    const free=r2Remaining(x);
    if(free===0)alerts.push(label+'照片已達保護上限，新照片可能無法上傳。請確認剩餘空間與費用。');
    else if(ratio>=.85)alerts.push(label+'照片已接近保護上限，請優先檢查。');
    else if(ratio>=.75)alerts.push(label+'照片已達保護額度的 75%，請安排擴充。');
    else if(ratio>=.6)alerts.push(label+'照片已使用 '+percent(r.bytes+r.reserved+x.pendingBytes,r.cap)+' 的保護額度。');
    if(x.live&&free>0&&free<3e9){
      alerts.push('正式站剩餘空間不足一份完整的 Pro 額度，請評估擴充。');
    }
    const days=new Map(r.daily.map(row=>[row[0],row]));
    for(let ms=start;ms<=now;ms+=dayMs){
      const day=iso(ms),row=days.get(day);
      if(!row||row.length!==4||row.slice(1).some(v=>!Number.isFinite(v)||v<0)){
        missing=true;continue;
      }
      peak+=day===today?Math.max(row[1],r.bytes):row[1];
      writes+=row[2];reads+=row[3];
    }
  }
  const periods=(end-start)/dayMs,elapsed=Math.floor((now-start)/dayMs)+1;
  // Cloudflare keeps the pre-2027 Standard rate through March 14.
  // For a cycle that spans the switch use the higher rate for planning.
  const switchAt=Date.UTC(2027,2,15);
  const rate=end>switchAt?Math.max(live.r2.rate,.0185):live.r2.rate;
  const predicted=costR2((peak+bytes*(periods-elapsed))/periods,
    writes*periods/elapsed,reads*periods/elapsed,rate);
  const current=costR2(peak/periods,writes,reads,now<switchAt?live.r2.rate:rate);
  const level=[10,9,8,6].find(gb=>bytes+reserved>=gb*1e9);
  if(level)alerts.push('R2 已用與待寫入合計達 '+level+' GB，'+(level===10?'可能產生儲存費。':'請留意剩餘免費空間。'));
  if(writes>=8e5||reads>=8e6)alerts.push('R2 操作次數已達免費額度的 80% 或以上。');
  if(missing)alerts.push('R2 統計有缺漏或逾時，請到 Cloudflare 核對費用。');
  else {
    const threshold=[10,5,1].find(usd=>predicted.total>=usd);
    if(threshold)alerts.push('本期 R2 費用估計達 US$'+threshold+' 或以上，請核對帳單。');
    else if(predicted.total>0)alerts.push('本期 R2 預估超出免費額度，可能自動計費。');
  }
  return {alerts,missing,bytes,reserved,writes,reads,current,predicted,rate,
    changingRate:start<switchAt&&rate>live.r2.rate,
    start:iso(start),end:iso(end-dayMs)};
}
