// 川工之家新就业形态答题抽奖 Loon 版
// 双模式：插件抓 CK（请求头+接口地址）；定时/手动答题+抽奖，系统繁忙一直重试
const KEY = "xjy_data";
const ACT = "ACID_2133386249429000192";
const BASE = "https://yyacth5.hzkj.net/api/h5/activityInfo/h5";
function notify(t,s,b){$notification.post(t,s||"",b||"");}
function done(v){$done(v||{});}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
function gap(){return sleep(5000+Math.floor(Math.random()*1000));}
function load(){try{return JSON.parse($persistentStore.read(KEY)||"{}");}catch(e){return{};}}
function saveFromRequest(){
  const url=$request.url||"";
  if(!url.includes("yyacth5.hzkj.net/api/"))return done();
  const d=load(); const now=Date.now();
  const h={}; const src=$request.headers||{};
  for(const k in src){const lk=k.toLowerCase(); if(!["host","content-length","connection","accept-encoding"].includes(lk))h[k]=src[k];}
  if(Object.keys(h).length>=3)d.headers=h;
  d.urls=d.urls||{};
  for(const name of ["getDetails","check/vieAnswer","findTopicList","extendOperateRecord/count"]) if(url.includes(name))d.urls[name]=url;
  const changed=now-(d.at||0)>60000; d.at=now;
  $persistentStore.write(JSON.stringify(d),KEY);
  if(changed&&now-(d.notifiedAt||0)>3600000){d.notifiedAt=now;$persistentStore.write(JSON.stringify(d),KEY);notify("川工之家新就业形态答题","CK 已抓取/刷新","");}
  done();
}
function req(method,url,body,headers){
  return new Promise(resolve=>{
    const opt={url,headers:Object.assign({},headers,{"Content-Type":"application/json"}),timeout:20000};
    if(body)opt.body=JSON.stringify(body);
    $httpClient[method.toLowerCase()](opt,(err,resp,text)=>{
      if(err)return resolve({err:String(err)});
      let json=null;try{json=JSON.parse(text);}catch(e){}
      resolve({status:resp.status,json,text});
    });
  });
}
async function reqRetry(method,url,body,headers,label){
  for(let i=1;i<=60;i++){
    const r=await req(method,url,body,headers);
    const busy=r.err||(r.json&&(r.json.code===9999||/系统繁忙|稍后重试/.test(r.json.message||"")));
    if(!busy)return r;
    console.log(label+" 系统繁忙，第"+i+"次重试");
    await gap();
  }
  return {err:label+" 重试60次仍繁忙"};
}
async function run(){
  const d=load();
  if(!d.headers){notify("川工之家新就业形态答题失败","还没有 CK","打开活动页面一次抓取");return done();}
  const urls=d.urls||{};
  const topicUrl=urls["findTopicList"]||(BASE+"/findTopicList?activityId="+ACT);
  const topics=await reqRetry("GET",topicUrl,null,d.headers,"拉题");
  const list=topics.json&&topics.json.data;
  if(!Array.isArray(list)||!list.length){notify("川工之家新就业形态答题失败","拉题失败",(topics.json&&topics.json.message)||topics.err||("HTTP "+topics.status));return done();}
  const answers={};
  for(const q of list){
    let ans=q.answer;
    if(ans==null&&Array.isArray(q.options)){const c=q.options.find(o=>o.correct);if(c)ans=c.optionNo;}
    answers[q.topicInfoId]=String(ans);
  }
  console.log("共"+list.length+"题，答案已备好");
  for(let round=1;round<=3;round++){
    const start=await reqRetry("POST",BASE+"/vieAnswer",{activityId:ACT,platform:"app"},d.headers,"开始答题");
    const autoId=start.json&&start.json.data&&start.json.data.autoId;
    if(!autoId){notify("川工之家新就业形态答题失败","开始失败",(start.json&&start.json.message)||start.err||"");return done();}
    const t0=Date.now();
    for(let i=0;i<list.length;i++){console.log("第"+(i+1)+"题");await gap();}
    const totalTime=(Date.now()-t0)/1000;
    const sub=await reqRetry("POST",BASE+"/vieAnswer",{activityId:ACT,totalTime,platform:"app",topicAnswers:answers,autoId},d.headers,"提交答题");
    console.log("提交结果 "+JSON.stringify(sub.json));
    if(sub.json&&sub.json.data===true){
      notify("川工之家新就业形态答题","答题通过","开始抽奖，系统繁忙会自动一直重试");
      const draw=await reqRetry("POST",BASE+"/luckDraw/start",{awardPoolName:"none",activityId:ACT,platform:"app"},d.headers,"抽奖");
      const prize=draw.json&&draw.json.data&&draw.json.data.prizeName;
      notify("川工之家抽奖",prize||"抽奖失败",(draw.json&&draw.json.message)||draw.err||"");
      return done();
    }
    notify("川工之家新就业形态答题","第"+round+"轮未通过，隔5-6秒再来","");
    await gap();
  }
  notify("川工之家新就业形态答题失败","3轮未通过","打开活动看看次数");
  done();
}
if(typeof $request!=="undefined"&&$request&&$request.url&&$request.url.includes("yyacth5.hzkj.net"))saveFromRequest();else run();
