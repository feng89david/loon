// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"北京环球签到",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

// 北京环球签到 Loon 版，双模式：重写抓 CK，定时每天08:05自动签到
// 活动 2027-01-01 至 2027-01-30，签到攒抽奖码
// 接口带 HMAC 签名（x-date+digest），密钥在小程序内；抓 CK 时存下整套签名头，
// body 固定 {userId}、digest 不变，实测服务器不校验 x-date 新鲜度，可重放。
// 若某天报签名/登录失效，打开小程序签到页一次自动刷新 CK。
var HOST="https://bmp.app.universalbeijingresort.com/2027_ubr_yunyingqiu/ubr2027/activity";
var KEY="ubr_data";
function log(s){console.log("[北京环球签到] "+s);}
function notify(t,b){log(t+" "+b);$notification.post("北京环球签到",t,b);}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}

if (typeof $request!=="undefined" && $request && $request.headers){
  // 抓 CK 模式
  try{
    var h={};for(var k in $request.headers)h[k.toLowerCase()]=$request.headers[k];
    if(h["arrowauthorization"]&&h["userid"]&&h["authorization"]&&h["digest"]&&h["x-date"]){
      var old={};try{old=JSON.parse($persistentStore.read(KEY)||"{}");}catch(e){}
      var d={userId:h["userid"],arrow:h["arrowauthorization"],auth:h["authorization"],
        xdate:h["x-date"],digest:h["digest"],ua:h["user-agent"]||old.ua||"",
        referer:h["referer"]||old.referer||"",ts:Date.now()};
      var changed=JSON.stringify([d.userId,d.arrow,d.auth])!==JSON.stringify([old.userId,old.arrow,old.auth]);
      $persistentStore.write(JSON.stringify(d),KEY);
      if(changed&&(!old.notifiedAt||Date.now()-old.notifiedAt>3600000)){
        d.notifiedAt=Date.now();$persistentStore.write(JSON.stringify(d),KEY);
        notify("CK 已抓到","北京环球签到 CK 已更新");
      }
    }
  }catch(e){log("抓CK异常 "+e);}
  $done({});
}else{
  // 定时任务模式
  (async function(){
    var st=null;try{st=JSON.parse($persistentStore.read(KEY)||"null");}catch(e){}
    if(!st||!st.userId||!st.arrow||!st.auth){
      notify("没抓到CK","打开北京环球小程序签到页一次抓 CK");
      $done();return;
    }
    function post(path){
      return new Promise(function(resolve){
        var opt={url:HOST+path,headers:{
          "Accept":"application/json","content-type":"application/json",
          "X-date":st.xdate,"Digest":st.digest,"ArrowAuthorization":st.arrow,
          "userId":st.userId,"Authorization":st.auth,
          "User-Agent":st.ua,"Referer":st.referer},
          body:JSON.stringify({userId:st.userId})};
        $httpClient.post(opt,function(err,resp,data){
          var j=null;try{j=JSON.parse(data);}catch(e){}
          resolve({err:err,status:resp&&resp.status,j:j,raw:String(data||"").slice(0,200)});
        });
      });
    }
    var lines=[];
    var det=await post("/detail");
    if(!det.j||det.j.code!==200){
      notify("查询失败",(det.j&&det.j.message)||det.raw||det.err||"打开小程序签到页刷新 CK");
      $done();return;
    }
    var info=det.j.data||{};
    if(info.signedToday){
      lines.push("今日已签到");
    }else{
      await sleep(5000+Math.floor(Math.random()*1000));
      var si=await post("/signIn");
      if(si.j&&si.j.code===200){
        var sd=si.j.data||{};
        lines.push("签到成功");
        if(sd.newCodes&&sd.newCodes.length)lines.push("新抽奖码 +"+sd.newCodes.length);
        await sleep(5000+Math.floor(Math.random()*1000));
        det=await post("/detail");
        if(det.j&&det.j.code===200)info=det.j.data||info;
      }else if(si.j&&/已签到/.test(si.j.message||"")){
        lines.push("今日已签到");
      }else{
        lines.push("签到失败 "+((si.j&&si.j.message)||si.raw||si.err||""));
      }
    }
    lines.push("累计签到 "+(info.monthSignDays!=null?info.monthSignDays:"?")+" 天");
    lines.push("抽奖码 "+(info.codeCount!=null?info.codeCount:"?")+" 个");
    if(info.nextCodeInDays!=null)lines.push("再签 "+info.nextCodeInDays+" 天拿下一个码");
    notify(lines[0],lines.join("，"));
    $done();
  })().catch(function(e){notify("异常",String(e));$done();});
}
