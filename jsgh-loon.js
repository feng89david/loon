// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"江苏工会",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

// 江苏工会每日任务 Loon 版，双模式：重写抓 CK，定时每天10:00
// 已实现：每日阅读(阅读1+评论2+点赞1+分享1) + 每日答题1 + 疗休养打卡(每月5分,canCheckIn后checkIn)
var SITE_ID="0201e2dd3bfb40c386213423bb5f2f52";
var COL_ID="c8bcaa070bf549c1939758a864a0941d";
var WX_SITE="15d388702797454cb7537143d18f488d";
function log(s){console.log("[江苏工会] "+s);}
function notify(t,b){log(t+" "+b);$notification.post("江苏工会",t,b);}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function gap(){return sleep(5000+Math.floor(Math.random()*1000));}
function enc(o){var a=[];for(var k in o)a.push(encodeURIComponent(k)+"="+encodeURIComponent(o[k]));return a.join("&");}
function req(method,url,headers,body){
  return new Promise(function(resolve){
    var opt={url:url,headers:headers};
    if(body!==undefined)opt.body=body;
    var fn=method==="GET"?$httpClient.get:$httpClient.post;
    fn(opt,function(err,resp,data){
      var json=null;try{json=JSON.parse(data||"");}catch(e){}
      resolve({status:resp?(resp.status||0):0,json:json,raw:data||""});
    });
  });
}
function ua(st){return st.ua||"Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Html5Plus/1.0 (Immersed/20) uni-app hanweb skytech";}
async function gateway(st,iface,biz){
  var base={app_id:"jmportalnzjk",interface_id:iface,version:"1.0",biz_content:JSON.stringify(biz),charset:"utf-8",timestamp:String(Date.now()),origin:"1"};
  var h={"Accept":"*/*","Content-Type":"application/x-www-form-urlencoded; charset=UTF-8","Origin":"https://www.jsghfw.cn","Referer":"https://www.jsghfw.cn/filejmas/jmas/jmasbucket/jmopen_files/webapp/html5/ghttwx/index.html","User-Agent":ua(st),"Cookie":st.wwwCookie||""};
  var s=await req("POST","https://www.jsghfw.cn/api/jmas-api-gateway-server/createsign.do",h,enc(base));
  var sign=s.json&&s.json.data&&s.json.data.sign;
  if(!sign)return {ok:false,msg:"createsign失败"};
  base.sign=sign;
  var r=await req("POST","https://www.jsghfw.cn/api/jmas-api-gateway-server/gateway.do",h,enc(base));
  var inner=null;try{inner=JSON.parse(r.json.data);}catch(e){}
  return {ok:!!(r.json&&r.json.success),inner:inner,raw:r.raw};
}
async function point(st,infoId,type){
  if(!st.idCard)return {num:0,msg:"没抓到idCard"};
  var yw="https://www.jsghfw.cn/api/jmas-jmportal-server//client/"+SITE_ID+"_"+infoId;
  var h={"Accept":"*/*","Content-Type":"application/x-www-form-urlencoded; charset=UTF-8","Origin":"https://www.jsghfw.cn","Referer":"https://www.jsghfw.cn/filejmas/jmas/jmasbucket/jmopen_files/webapp/html5/ghttwx/index.html","X-Requested-With":"XMLHttpRequest","User-Agent":ua(st),"Cookie":st.wwwCookie||""};
  var r=await req("POST","https://www.jsghfw.cn/api/jmas-jsgh-server/interfaces/pointcardpush",h,
    enc({wxAppletSiteId:WX_SITE,ywKey:yw,idCard:st.idCard,receiveType:type}));
  var num=0;try{var d=JSON.parse(r.json.data);var rd=JSON.parse(d.response_data);num=rd.integralNum||0;}catch(e){}
  return {num:num,msg:(r.json&&r.json.msg)||("HTTP"+r.status)};
}
async function tasks(st){
  var h={"Accept":"application/json, text/plain, */*","x-auth-token":st.tyzyToken||"","Referer":"https://tyzy.jsghfw.cn/jss_zgh_grzx_web/","User-Agent":ua(st),"Cookie":st.tyzyCookie||""};
  var r=await req("GET","https://tyzy.jsghfw.cn/jss_zgh_grzx_server/integral-task/getIntegralTaskBySite/1",h);
  return (r.json&&r.json.data)||null;
}
(async function(){
  if(typeof $request!=="undefined"&&$request){
    var hh=$request.headers||{},url=$request.url||"",body=$request.body||"";
    var old={};try{old=JSON.parse($persistentStore.read("jsgh_data")||"{}");}catch(e){}
    var d=old,changed=false;
    function set(k,v){if(v&&v!==d[k]){d[k]=v;changed=true;}}
    var cookie=hh.Cookie||hh.cookie||"";
    if(url.indexOf("tyzy.jsghfw.cn")>=0){set("tyzyToken",hh["x-auth-token"]||hh["X-Auth-Token"]);set("satoken",hh.satoken||hh.Satoken);if(cookie)set("tyzyCookie",cookie);
      var bm=url.match(/[?&]baseId=(\d+)/)||String(hh.Referer||hh.referer||"").match(/[?&]id=(\d{10,})/);if(bm)set("baseId",bm[1]);}
    if(url.indexOf("www.jsghfw.cn")>=0&&cookie)set("wwwCookie",cookie);
    if(url.indexOf("mrytapi.jsghfw.cn")>=0){
      set("mrytToken",hh.token||hh.Token);
      var m=url.match(/[?&](?:uid|memberid)=([^&]+)/);if(m)set("mrytUid",decodeURIComponent(m[1]));
    }
    if(body){
      if(body.indexOf("=")<0||/^[A-Za-z0-9+/=\s]+$/.test(body)){try{body=atob(body);}catch(e){}}
      var q={};body.split("&").forEach(function(p){var i=p.indexOf("=");if(i>0)q[decodeURIComponent(p.slice(0,i))]=decodeURIComponent(p.slice(i+1).replace(/\+/g," "));});
      if(q.idCard&&q.idCard.length>50)set("idCard",q.idCard);
      if(q.biz_content){try{var biz=JSON.parse(q.biz_content);
        set("userId",biz.userId||biz.userid||biz.loginId);
        set("userName",biz.lgname||biz.userNmae);
      }catch(e){}}
    }
    set("ua",hh["User-Agent"]||hh["user-agent"]);
    if(changed){
      var got=[];if(d.idCard)got.push("阅读");if(d.satoken&&d.baseId)got.push("打卡");if(d.mrytToken)got.push("答题");
      if(Date.now()-(old.notifiedAt||0)>300000){d.notifiedAt=Date.now();
        $notification.post("江苏工会","CK 已抓到","已抓到："+(got.join("、")||"基础")+"，每天10:00自动做任务");}
      $persistentStore.write(JSON.stringify(d),"jsgh_data");
    }
    $done({});return;
  }
  var st=null;try{st=JSON.parse($persistentStore.read("jsgh_data")||"null");}catch(e){}
  if(!st||(!st.tyzyToken&&!st.wwwCookie)){notify("没抓到 CK","先打开江苏工会App进积分页和工会头条一次");$done();return;}
  var lines=[];
  var before=await tasks(st);
  if(before)lines.push("任务进度 "+before.map(function(t){return t.enumIntegralEden+" "+t.getIntegral+"/"+t.sumIntegral;}).join("，"));
  // 文章列表
  var list=await gateway(st,"infolist",{resourceid:COL_ID,orderid:"",ordertype:"1",page:10,type:"1"});
  var ids=[];
  try{var rt=list.inner.resource[0].resourcetitle;
    if(Array.isArray(rt)){for(var ri=0;ri<rt.length&&ids.length<6;ri++)if(rt[ri].titleid)ids.push(rt[ri].titleid);}
    else{var re=/'titleid':\s*'([0-9a-f]{32})'/g,mm;while((mm=re.exec(String(rt)))&&ids.length<6)ids.push(mm[1]);}}catch(e){}
  if(!ids.length){lines.push("阅读 文章列表失败 "+(list.msg||""));}
  else{
    var comments=["好","谢谢","学习了","支持","不错"];
    // 阅读
    await gap();
    await gateway(st,"infocontent",{siteid:SITE_ID,titleid:ids[0],resourceid:COL_ID,clienttype:"",isStatisticsUv:""});
    await gap();var p1=await point(st,ids[0],"YD");
    lines.push("阅读 +"+p1.num+(p1.num?"":" "+p1.msg));
    // 评论2篇
    var cnum=0;
    for(var i=0;i<2&&i<ids.length;i++){
      await gap();
      var c=await gateway(st,"addComment",{siteid:SITE_ID,clienttype:"2",titleid:ids[i],context:comments[Math.floor(Math.random()*comments.length)],address:"",lgname:st.userName||"",ctype:"1",userid:st.userId||"",level:"",imageFile1:"",imageFile2:"",imageFile3:"",imageFile4:"",ename:""});
      await gap();var pc=await point(st,ids[i],"PL");cnum+=pc.num;
      log("评论 "+(c.inner&&c.inner.message)+" +"+pc.num);
    }
    lines.push("评论 +"+cnum);
    // 点赞
    await gap();
    var lk=await gateway(st,"addUserLike",{siteId:SITE_ID,infoId:ids[0],loginId:st.userId||"",colId:COL_ID,state:0});
    await gap();var pl=await point(st,ids[0],"DZ");
    lines.push("点赞 +"+pl.num+(pl.num?"":" "+pl.msg));
    // 分享(类型FX待验证)
    await gap();var pf=await point(st,ids[0],"FX");
    lines.push("分享 +"+pf.num+(pf.num?"":"（FX类型待验证）"));
  }
  // 答题
  if(st.mrytToken&&st.mrytUid){
    var mh={"Accept":"application/json, text/plain, */*","Origin":"https://mryth5.jsghfw.cn","Referer":"https://mryth5.jsghfw.cn/","token":st.mrytToken,"User-Agent":ua(st)};
    await gap();
    var day=await req("GET","https://mrytapi.jsghfw.cn/app/activity/day-info-one?uid="+encodeURIComponent(st.mrytUid),mh);
    if(day.json&&String(day.json.state)==="2"){lines.push("答题 今日已达上限");}
    else{
      await gap();
      var qq=await req("GET","https://mrytapi.jsghfw.cn/app/activity/question-one?uid="+encodeURIComponent(st.mrytUid),mh);
      var q=qq.json&&qq.json.list;
      if(q&&q.id){
        await gap();
        var form={uid:st.mrytUid};
        form["content[0][id]"]=q.id;form["content[0][title]"]=q.title;form["content[0][type]"]=q.type;
        form["content[0][class_id]"]=q.class_id;form["content[0][content]"]=q.content;
        form["content[0][answer]"]=q.answer;form["content[0][user_answer]"]=q.answer;
        form["content[0][analysis]"]=q.analysis||"";form["content[0][siteId]"]="1";
        mh["Content-Type"]="application/x-www-form-urlencoded";
        var ans=await req("POST","https://mrytapi.jsghfw.cn/app/activity/post-answer-one",mh,enc(form));
        lines.push("答题 "+((ans.json&&ans.json.success_number>0)?"答对":"提交 "+JSON.stringify(ans.json).slice(0,80)));
      }else lines.push("答题 拉题失败");
    }
  }else lines.push("答题 没抓到答题CK，打开每日答题页一次");
  // 疗休养打卡(每月5分)
  if(st.satoken&&st.baseId){
    var ch={"Accept":"application/json, text/plain, */*","satoken":st.satoken,"x-app-device":"desktop","x-login-type":"login","Origin":"https://tyzy.jsghfw.cn","Referer":"https://tyzy.jsghfw.cn/recuperate-app/activity-detail?id="+st.baseId,"User-Agent":ua(st),"Cookie":st.tyzyCookie||""};
    await gap();
    var can=await req("GET","https://tyzy.jsghfw.cn/recuperate-platform-app/recuperate-check-in/canCheckIn?baseId="+st.baseId,ch);
    var cd=can.json&&can.json.data;
    if(cd&&cd.canCheckIn){
      await gap();
      ch["Content-Type"]="application/json;charset=utf-8";
      var ci=await req("POST","https://tyzy.jsghfw.cn/recuperate-platform-app/recuperate-check-in/checkIn?baseId="+st.baseId,ch,"null");
      lines.push("疗休养打卡 "+((ci.json&&String(ci.json.code)==="0")?"成功 +5":"失败 "+((ci.json&&ci.json.msg)||ci.status)));
    }else lines.push("疗休养打卡 "+((cd&&cd.reason)||"暂不可打卡"));
  }else lines.push("疗休养打卡 没抓到打卡CK，打开疗休养基地详情页打卡一次");
  await gap();
  var after=await tasks(st);
  if(after)lines.push("最新进度 "+after.map(function(t){return t.enumIntegralEden+" "+t.getIntegral+"/"+t.sumIntegral;}).join("，"));
  notify("每日任务",lines.join("\n"));
  $done();
})();
