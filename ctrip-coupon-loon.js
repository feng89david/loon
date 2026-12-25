// 携程上海迪士尼 600-50 券 Loon 脚本
// 双模式: rewrite 抓 CK(head.auth/cid), cron 每天11:00 自动领券重试
var TEMPLATE="ctp39194", COMPONENT=3561006; // 600-50
function log(s){console.log("[携程领券] "+s);}
function notify(t,b){log(t+" "+b);$notification.post("携程600-50券",t,b);}
function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
(async function(){
  if(typeof $request!=="undefined"&&$request){
    log("抓取触发 url="+$request.url+" bodyLen="+(($request.body||"").length));
    try{
      var body=JSON.parse($request.body);
      if(body.templateCode===TEMPLATE&&body.head){
        var old={};try{old=JSON.parse($persistentStore.read("ctrip_coupon_data")||"{}");}catch(e){}
        var ck="";var hh=$request.headers||{};
        for(var k in hh) if(k.toLowerCase()==="cookie") ck+=(ck?"; ":"")+hh[k];
        var data={head:body.head,cookie:ck||old.cookie||"",ua:hh["User-Agent"]||hh["user-agent"]||old.ua||"",at:Date.now(),notifiedAt:old.notifiedAt||0};
        if(Date.now()-(old.notifiedAt||0)>3600000){data.notifiedAt=Date.now();
          $notification.post("携程600-50券","CK 已更新","每天11:00自动领券");}
        $persistentStore.write(JSON.stringify(data),"ctrip_coupon_data");
      }
    }catch(e){}
    $done({});return;
  }
  var st=null;try{st=JSON.parse($persistentStore.read("ctrip_coupon_data")||"null");}catch(e){}
  if(!st||!st.head){notify("没抓到 CK","先打开携程迪士尼活动页点一次领券");$done();return;}
  for(var i=1;i<=60;i++){
    var head=JSON.parse(JSON.stringify(st.head));
    var payload={templateCode:TEMPLATE,componentId:COMPONENT,grayscale:false,_legaoModuleId:COMPONENT,head:head};
    var r=await new Promise(function(resolve){
      $httpClient.post({url:"https://m.ctrip.com/restapi/soa2/35467/present?_fxpcqlniredt="+head.cid,
        headers:{"content-type":"application/json","cookie":st.cookie||"","User-Agent":st.ua||"","Referer":"https://servicewechat.com/wx0e6ed4f51db9d078/"},
        body:JSON.stringify(payload)},function(err,resp,body){
        var json=null;try{json=JSON.parse(body);}catch(e){}
        resolve({status:resp?resp.status:0,json:json,body:body});
      });
    });
    var d=r.json&&r.json.data, status=d&&d.status;
    log("第"+i+"次 HTTP "+r.status+" status="+status);
    if(status==="UNUSED"){notify("领券成功","600-50 已到账");$done();return;}
    if(status==="USED"||status==="EXPIRED"){notify("券状态 "+status,"不用再抢");$done();return;}
    if(i<60) await sleep(500);
  }
  notify("没领到","重试60次状态仍未成功, 明天11点再试");
  $done();
})();
