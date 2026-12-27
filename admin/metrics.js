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
