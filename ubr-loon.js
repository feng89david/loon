// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"北京环球签到",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

// 北京环球影城签到 Loon 版，双模式：重写抓 CK，定时每天08:05自动签到
// 接口 bmp.app.universalbeijingresort.com，body {userId}，HMAC 头 x-date/digest/ArrowAuthorization 原样重放（服务端不验 x-date 新鲜度）
var BASE="https://bmp.app.universalbeijingresort.com/2027_ubr_yunyingqiu";
function log(s){console.log("[北京环球签到] "+s);}
function notify(t,b){log(t+" "+b);$notification.post("北京环球签到",t,b);}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function gap(){return sleep(5000+Math.floor(Math.random()*1000));}
function req(url,headers,body){
  return new Promise(function(resolve){
    $httpClient.post({url:url,headers:headers,body:body},function(err,resp,data){
      var json=null;try{json=JSON.parse(data||"");}catch(e){}
      resolve({status:resp?(resp.status||0):0,json:json,raw:data||""});
    });
  });
}
function hdrs(st){
  return {"Accept":"application/json","Content-Type":"application/json",
    "X-date":st.xDate,"Digest":st.digest,"ArrowAuthorization":st.arrow,
    "userId":st.userId,"Authorization":st.auth,
    "User-Agent":st.ua||"","Referer":st.referer||""};
}
(async function(){
  if(typeof $request!=="undefined"&&$request){
    var hh=$request.headers||{};
    function get(n){for(var k in hh)if(k.toLowerCase()===n)return hh[k];return "";}
    var arrow=get("arrowauthorization"),uid=get("userid");
    if(arrow&&uid){
      var old={};try{old=JSON.parse($persistentStore.read("ubr_data")||"{}");}catch(e){}
      var d={xDate:get("x-date"),digest:get("digest"),arrow:arrow,auth:get("authorization"),
        userId:uid,ua:get("user-agent"),referer:get("referer"),notifiedAt:old.notifiedAt||0};
      var changed=JSON.stringify(d)!==JSON.stringify(old);
      if(changed){
        if(Date.now()-(old.notifiedAt||0)>300000){d.notifiedAt=Date.now();
          $notification.post("北京环球签到","CK 已抓到","每天08:05自动签到");}
        $persistentStore.write(JSON.stringify(d),"ubr_data");
      }
    }
    $done({});return;
  }
  var st=null;try{st=JSON.parse($persistentStore.read("ubr_data")||"null");}catch(e){}
  if(!st||!st.arrow||!st.userId){notify("没抓到 CK","先打开北京环球小程序签到页一次");$done();return;}
  var body=JSON.stringify({userId:st.userId});
  var det=await req(BASE+"/ubr2027/activity/detail",hdrs(st),body);
  var dd=det.json&&det.json.data;
  if(!dd){notify("签到失败","detail HTTP"+det.status+" "+((det.json&&det.json.message)||"CK可能过期，打开小程序一次"));$done();return;}
  var lines=[];
  if(dd.signedToday){lines.push("今日已签到");}
  else{
    await gap();
    var si=await req(BASE+"/ubr2027/activity/signIn",hdrs(st),body);
    var sd=si.json&&si.json.data;
    if(sd){lines.push("签到成功 "+(sd.signDate||""));
      if(sd.newCodes&&sd.newCodes.length)lines.push("新抽奖码 +"+sd.newCodes.length);
    }else lines.push("签到失败 HTTP"+si.status+" "+((si.json&&si.json.message)||""));
    await gap();
    det=await req(BASE+"/ubr2027/activity/detail",hdrs(st),body);
    dd=(det.json&&det.json.data)||dd;
  }
  lines.push("累计签到 "+(dd.monthSignDays!=null?dd.monthSignDays:"?")+" 天");
  lines.push("抽奖码 "+(dd.codeCount!=null?dd.codeCount:"?")+" 个");
  if(dd.nextCodeInDays!=null)lines.push("再签 "+dd.nextCodeInDays+" 天拿下一个抽奖码");
  if(dd.signEndTime)lines.push("活动至 "+dd.signEndTime);
  notify(lines[0],lines.slice(1).join("，"));
  $done();
})();
