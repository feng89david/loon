// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"疗休养云观",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

// 疗休养·线上云观（云端疗休养 百院入云端）Loon 版，双模式：重写抓 CK，定时每天10:05自动做任务+抽奖
// 任务：看视频(每天6分,每视频2分,看20秒) + 分享(每天4分,每视频1分,延迟10秒到账) + 点赞 + 积分抽奖(1分/次,京东E卡,火爆自动重试)
// [mitm]
// hostname = m.qianggonghui.com
// [rewrite_local]
// ^https://m\.qianggonghui\.com/(mgh-activity-platform|gateway)/ url script-request-header https://raw.githubusercontent.com/feng89david/qx-scripts/main/qgh-qx.js
// [task_local]
// 5 10 * * * https://raw.githubusercontent.com/feng89david/qx-scripts/main/qgh-qx.js, tag=疗休养云观, enabled=true
var HOST="https://m.qianggonghui.com";
var APP_ID="GBS5r4kx2Jx4T5FPy007mNFMGg916827q";
var APP_SECRET="GBSm7IF322532W258gr82280H19eG29hNpGNP2f34AJ541zhT77Sd";
var ACTIVITY_ID="2129806892988456961";
var INTEGRAL_ID="2129791543731556354";
var TENANT="1909171245865299970";
var APPKEY="1991684607999672322";
var LOCATION={"province":"广东省","city":"江门市","regionCode":"440700"};
function log(s){console.log("[疗休养云观] "+s);}
function notify(t,b){log(t+" "+b);$notification.post("疗休养云观",t,b);}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function gap(){return sleep(5000+Math.floor(Math.random()*1000));}
function uuid(){return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,function(c){var r=Math.random()*16|0,v=c=="x"?r:(r&0x3|0x8);return v.toString(16);});}
function randHex(n){var s="";for(var i=0;i<n;i++)s+="0123456789abcdef"[Math.floor(Math.random()*16)];return s;}
// 纯 JS SHA256（圈 X 无 CryptoJS）
function sha256(ascii){
  function rr(v,a){return (v>>>a)|(v<<(32-a));}
  var maxWord=Math.pow(2,32),result="",words=[],asciiBitLength=ascii.length*8;
  var hash=sha256.h=sha256.h||[],k=sha256.k=sha256.k||[],primeCounter=k.length,isComposite={};
  for(var candidate=2;primeCounter<64;candidate++){
    if(!isComposite[candidate]){
      for(var i=0;i<313;i+=candidate)isComposite[i]=candidate;
      hash[primeCounter]=(Math.pow(candidate,0.5)*maxWord)|0;
      k[primeCounter++]=(Math.pow(candidate,1/3)*maxWord)|0;
    }
  }
  ascii+="\x80";
  while(ascii.length%64-56)ascii+="\x00";
  for(var i=0;i<ascii.length;i++){
    var j=ascii.charCodeAt(i);if(j>>8)return "";
    words[i>>2]|=j<<((3-i)%4)*8;
  }
  words[words.length]=(asciiBitLength/maxWord)|0;
  words[words.length]=asciiBitLength;
  for(var j=0;j<words.length;){
    var w=words.slice(j,j+=16),oldHash=hash;
    hash=hash.slice(0,8);
    for(var i=0;i<64;i++){
      var w15=w[i-15],w2=w[i-2],a=hash[0],e=hash[4];
      var temp1=hash[7]
        +(rr(e,6)^rr(e,11)^rr(e,25))
        +((e&hash[5])^((~e)&hash[6]))
        +k[i]
        +(w[i]=(i<16)?w[i]:(w[i-16]
          +(rr(w15,7)^rr(w15,18)^(w15>>>3))
          +w[i-7]
          +(rr(w2,17)^rr(w2,19)^(w2>>>10)))|0);
      var temp2=(rr(a,2)^rr(a,13)^rr(a,22))
        +((a&hash[1])^(a&hash[2])^(hash[1]&hash[2]));
      hash=[(temp1+temp2)|0].concat(hash);
      hash[4]=(hash[4]+temp1)|0;
    }
    for(var i=0;i<8;i++)hash[i]=(hash[i]+oldHash[i])|0;
  }
  for(var i=0;i<8;i++){
    for(var j=3;j+1;j--){
      var b=(hash[i]>>(j*8))&255;
      result+=((b<16)?"0":"")+b.toString(16);
    }
  }
  return result;
}
function signHeaders(st,path){
  var rid=uuid(),ts=String(Date.now());
  var p=path.split("?")[0].replace("/gateway","").replace("/ydd/activity-platform-client","");
  var sign=sha256(APP_ID+APP_SECRET+rid+ts+(st.token||"")+p);
  return {"s-app-id":APP_ID,"s-request-id":rid,"s-timestamp":ts,"s-sign":sign};
}
function req(method,path,body,st){
  return new Promise(function(resolve){
    var headers={
      "Accept":"application/json, text/plain, */*",
      "X-Requested-With":"XMLHttpRequest",
      "tenant":TENANT,"tenantId":TENANT,"tenantid":TENANT,
      "appkey":APPKEY,"activityId":ACTIVITY_ID,
      "deviceId":st.deviceId||uuid(),
      "token":st.token||"",
      "Cookie":st.cookie||"",
      "User-Agent":st.ua||"Mozilla/5.0 (iPhone; CPU iPhone OS 15_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      "Referer":"https://m.qianggonghui.com/ydd/activity-platform-client/?tenantId="+TENANT+"&appkey="+APPKEY,
      "Origin":HOST,
      "Content-Type":"application/json"
    };
    var sh=signHeaders(st,path);
    for(var k in sh)headers[k]=sh[k];
    var opt={url:HOST+path,method:method.toUpperCase(),headers:headers};
    if(body!==undefined)opt.body=JSON.stringify(body);
    var fn=method.toUpperCase()==="GET"?$httpClient.get:$httpClient.post;
    fn(opt,function(err,resp,data){
      var json=null;try{json=JSON.parse(data||"");}catch(e){}
      resolve({status:resp?(resp.status||resp.statusCode||0):0,json:json});
    });
  });
}
function ok(r){return r.json&&String(r.json.code)==="0";}
(async function(){
  if(typeof $request!=="undefined"&&$request){
    var hh=$request.headers||{};
    var token=hh.token||hh.Token||"";
    if(token&&token.length>50){
      var old={};try{old=JSON.parse($persistentStore.read("qgh_data")||"{}");}catch(e){}
      var data={token:token,cookie:hh.Cookie||hh.cookie||old.cookie||"",
        deviceId:hh.deviceId||hh.deviceid||old.deviceId||"",
        ua:hh["User-Agent"]||hh["user-agent"]||old.ua||"",at:Date.now(),notifiedAt:old.notifiedAt||0};
      if(Date.now()-(old.notifiedAt||0)>3600000){data.notifiedAt=Date.now();
        $notification.post("疗休养云观","CK 已更新","每天10:05自动做任务+抽奖");}
      $persistentStore.write(JSON.stringify(data),"qgh_data");
    }
    $done({});return;
  }
  var st=null;try{st=JSON.parse($persistentStore.read("qgh_data")||"null");}catch(e){}
  if(!st||!st.token){notify("没抓到 CK","先打开疗休养活动页一次");$done();return;}
  var lines=[],totalScore=0;
  var init=await req("get","/mgh-activity-platform/sanatorium/getActivityInit",undefined,st);
  if(!ok(init)){notify("查询失败","HTTP "+init.status+" "+JSON.stringify(init.json).slice(0,150)+"，CK 可能过期，打开活动页刷新");$done();return;}
  var d=init.json.data;
  log(d.title+" 总分 "+d.totalScore+" 看视频剩 "+d.dayQuota.remaining+" 分享剩 "+d.shareDayQuota.remaining);
  // 视频列表（取3页够用）
  var videos=[];
  for(var page=1;page<=3;page++){
    var vl=await req("get","/mgh-activity-platform/sanatorium/getVideoList?page="+page+"&pageSize=20",undefined,st);
    if(ok(vl)&&vl.json.data&&vl.json.data.list)videos=videos.concat(vl.json.data.list);
    if(page<3)await gap();
  }
  log("视频共 "+videos.length+" 个");
  // 看视频：每天6分，每视频最多2分
  var watchLeft=d.dayQuota.remaining;
  for(var vi=0;vi<videos.length&&watchLeft>0;vi++){
    var v=videos[vi];
    if(v.videoDayLimitReached)continue;
    var perVideo=Math.min(2-(v.todayEarned||0),watchLeft);
    for(var t=0;t<perVideo&&watchLeft>0;t++){
      await gap();
      var sp=await req("post","/mgh-activity-platform/sanatorium/startPlay",{videoId:String(v.videoId)},st);
      if(!ok(sp)){log("startPlay 失败 "+v.videoId+" "+JSON.stringify(sp.json).slice(0,100));break;}
      var playToken=sp.json.data.playToken;
      var waitSec=sp.json.data.watchThresholdSeconds||20;
      log("看视频 "+v.sanatoriumName+" 等 "+waitSec+" 秒");
      await sleep((waitSec+1)*1000);
      var sw=await req("post","/mgh-activity-platform/sanatorium/submitWatch",
        {videoId:String(v.videoId),playToken:playToken,watchSeconds:waitSec,location:LOCATION},st);
      if(ok(sw)){
        var added=sw.json.data.addedScore||0;
        totalScore+=added;watchLeft--;
        log("看视频 +"+added+" 今日剩 "+watchLeft);
      }else{
        log("submitWatch 失败 "+JSON.stringify(sw.json).slice(0,120));break;
      }
    }
  }
  lines.push("看视频 "+(totalScore>0?"+"+totalScore:"已满/无新增"));
  // 分享：每天4分，每视频1分，延迟10秒到账
  var shareScore=0,shareLeft=d.shareDayQuota.remaining;
  for(var si=0;si<videos.length&&shareLeft>0;si++){
    var sv=videos[si];
    await gap();
    var ss=await req("post","/mgh-activity-platform/sanatorium/submitShare",
      {videoId:String(sv.videoId),requestId:randHex(32)},st);
    if(ok(ss)){
      var sd=ss.json.data;
      if(sd.rewardState==="SUCCESS"||sd.addedScore>0){shareScore+=sd.addedScore||1;shareLeft--;}
      else if(sd.rewardState==="READY"){shareScore+=1;shareLeft--;log("分享已提交，10秒后到账 "+sv.sanatoriumName);}
      else log("分享无分 "+sv.sanatoriumName+" "+(sd.noScoreReason||""));
      if(sd.quotaSummary&&sd.quotaSummary.day)shareLeft=sd.quotaSummary.day.remainingShareScoreCount;
    }else log("submitShare 失败 "+JSON.stringify(ss.json).slice(0,100));
  }
  if(shareScore>0)await sleep(11000);
  lines.push("分享 "+(shareScore>0?"+"+shareScore:"已满/无新增"));
  totalScore+=shareScore;
  // 点赞（不计分，顺手点一个）
  if(videos.length){
    await gap();
    var lk=await req("post","/mgh-activity-platform/sanatorium/likeVideo",
      {videoId:String(videos[0].videoId),requestId:randHex(32),source:"detail",location:LOCATION},st);
    lines.push("点赞 "+(ok(lk)?"成功":"失败"));
  }
  // 查积分
  await gap();
  var sum=await req("get","/gateway/integral-platform/web/userIntegral/query/catalog/sumIntegral?catalogCode=HD001&_t="+randHex(32),undefined,st);
  var points=0;
  if(ok(sum)&&sum.json.data&&sum.json.data[0])points=sum.json.data[0].ordinaryPoint||0;
  lines.push("积分余额 "+points);
  // 抽奖：1分/次，火爆间隔重试
  var drawLines=[],drawGuard=0;
  while(points>0&&drawGuard<20){
    drawGuard++;
    var drawn=false;
    for(var attempt=1;attempt<=60;attempt++){
      await gap();
      var dr=await req("post","/gateway/lucky-draw-service/lottery/draw",
        {integralId:INTEGRAL_ID,oneIntegral:1},st);
      var msg=(dr.json&&dr.json.msg)||("HTTP "+dr.status);
      log("抽奖第"+drawGuard+"次 尝试"+attempt+"："+msg+" "+JSON.stringify(dr.json&&dr.json.data||"").slice(0,150));
      if(dr.json&&dr.json.success){drawLines.push("抽中："+((dr.json.data&&dr.json.data.prizeName)||msg));drawn=true;points--;break;}
      if(/火爆|稍候|繁忙/.test(msg))continue;
      if(/积分不足|扣减.*失败|次数|上限|已结束/.test(msg)){drawLines.push("抽奖停："+msg);points=0;drawn=true;break;}
      drawLines.push("抽奖返回："+msg);drawn=true;break;
    }
    if(!drawn)drawLines.push("抽奖重试60次仍火爆，明天再抽");
    if(!drawn)break;
  }
  if(drawLines.length)lines=lines.concat(drawLines);
  else lines.push("抽奖 无积分");
  notify("今日 +"+totalScore,lines.join("\n"));
  $done();
})();
