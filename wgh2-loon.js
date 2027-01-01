// 工会抽奖「大事记抽奖」Loon 脚本, 双模式: rewrite抓CK, cron每天12:01自动抽奖
// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"安徽大事记抽奖",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

var BASE="https://wgh-gonghui.shangbanzugroup.com/front/v1", LOTTERY_ID=114;
function log(s){console.log("[工会抽奖] "+s);}
function notify(t,b){log(t+" "+b);$notification.post("工会抽奖",t,b);}
function req(method,path,body,st){
  return new Promise(function(resolve){
    var opt={url:BASE+path,headers:{"content-type":"application/json","Authorization":st.auth,"User-Agent":st.ua||"","Referer":st.referer||""}};
    if(body!==undefined) opt.body=JSON.stringify(body);
    $httpClient[method](opt,function(err,resp,data){
      var json=null;try{json=JSON.parse(data);}catch(e){}
      resolve({status:resp?resp.status:0,json:json});
    });
  });
}
(async function(){
  if(typeof $request!=="undefined"&&$request){
    var hh=$request.headers||{}, auth=hh.Authorization||hh.authorization;
    if(auth&&auth.length>50){
      var old={};try{old=JSON.parse($persistentStore.read("wgh_data")||"{}");}catch(e){}
      var data={auth:auth,ua:hh["User-Agent"]||hh["user-agent"]||"",referer:hh.Referer||hh.referer||"",at:Date.now(),notifiedAt:old.notifiedAt||0};
      if(Date.now()-(old.notifiedAt||0)>3600000){data.notifiedAt=Date.now();
        $notification.post("工会抽奖","CK 已更新","每天12:01自动抽奖");}
      $persistentStore.write(JSON.stringify(data),"wgh_data");
    }
    $done({});return;
  }
  var st=null;try{st=JSON.parse($persistentStore.read("wgh_data")||"null");}catch(e){}
  if(!st||!st.auth){notify("没抓到 CK","先打开工会抽奖活动页一次");$done();return;}
  var info=await req("get","/lottery/"+LOTTERY_ID,undefined,st);
  var d=info.json&&info.json.data;
  if(!d){notify("查询失败","HTTP "+info.status+" "+JSON.stringify(info.json).slice(0,120));$done();return;}
  var stats=d.frontDrawStats||{};
  log(d.title+" 可抽 "+(stats.remainingDailyDrawCount)+" 今日可中 "+(stats.remainingDailyAwardCount));
  (d.lotteryPrizes||[]).forEach(function(p){log(p.title+" 库存 "+p.stock);});
  if(stats.remainingTotalDrawCount===0){
    notify("活动总次数已用完","整个活动每人1次，已用完；继续每天12:01检查，规则改回再抽");$done();return;
  }
  if(!d.can_attend||stats.remainingDailyAwardCount===0&&stats.remainingDailyDrawCount===0){
    notify("今日已抽过","明天12点刷新后再抽");$done();return;
  }
  var r=await req("post","/lottery/draw",{lotteryId:LOTTERY_ID},st);
  var rd=r.json&&r.json.data;
  if(rd&&rd.msg) notify("抽奖结果",rd.msg);
  else notify("抽奖返回","HTTP "+r.status+" "+JSON.stringify(r.json).slice(0,150));
  $done();
})();
