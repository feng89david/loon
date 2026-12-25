// WeGame 活动领Q币+抽奖 Loon版
// 抓CK: 打开活动页自动抓; 定时: 领Q币+抽奖
const KEY="wegame_data";
const ACT="mc202612226fivqs3blp4g";
const BASE="https://www.wegame.com.cn/api/act/index.php/online/"+ACT+"/index/";
function notify(t,s,b){$notification.post(t,s||"",b||"");}
function uuid(){return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0,v=c=='x'?r:(r&0x3|0x8);return v.toString(16);});}
if(typeof $request!=="undefined"&&$request&&/wegame\.com\.cn\/api\/act\//.test($request.url||"")){
  const h=$request.headers||{};const cookie=h.Cookie||h.cookie||"";
  if(cookie){const old=JSON.parse($persistentStore.read(KEY)||"{}");
    if(old.cookie!==cookie){$persistentStore.write(JSON.stringify({cookie,ua:h["User-Agent"]||h["user-agent"]||"",at:Date.now()}),KEY);
      if(!old.notifiedAt||Date.now()-old.notifiedAt>3600000){notify("WeGame CK抓取成功","","已保存");const d=JSON.parse($persistentStore.read(KEY));d.notifiedAt=Date.now();$persistentStore.write(JSON.stringify(d),KEY);}}}
  $done({});
}else{
  const d=JSON.parse($persistentStore.read(KEY)||"null");
  if(!d||!d.cookie){notify("WeGame","没有CK","先打开活动页抓一次");$done();}
  else{
    const headers={Cookie:d.cookie,"User-Agent":d.ua||"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",Referer:"https://www.wegame.com.cn/"};
    const get=(path)=>new Promise(res=>{$httpClient.get({url:BASE+path+"?uuid="+uuid()+"&appid=20000&version=2&t="+Math.floor(Date.now()/1000),headers},(e,r,b)=>res({e,r,b}));});
    (async()=>{
      let msgs=[];
      let r=await get("ajax_get_present/"+ACT+"-qb-1688");
      try{const j=JSON.parse(r.b);msgs.push(j.status=="1"?("Q币: "+(j.data.detail.name||"已领")):("Q币: "+j.data));}catch(e){msgs.push("Q币请求失败");}
      r=await get("updateLotteryData");
      let num=0;try{num=parseInt(JSON.parse(r.b).data.lotteryNum)||0;}catch(e){}
      msgs.push("抽奖次数: "+num);
      for(let i=0;i<num&&i<10;i++){
        r=await get("ajax_get_present/"+ACT+"-lottery");
        try{const j=JSON.parse(r.b);msgs.push(j.status=="1"?("抽奖: "+(j.data.detail.name||"")+(j.data.detail.cdkey?" 码:"+j.data.detail.cdkey:"")):("抽奖: "+j.data));}catch(e){msgs.push("抽奖请求失败");}
      }
      notify("WeGame活动","",msgs.join("\n"));console.log(msgs.join("\n"));$done();
    })();
  }
}
