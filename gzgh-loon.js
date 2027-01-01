// 广州工会每日积分（Loon 版）
// 类型：双模式。抓取插件（gzgh-ck.lpx，含 MITM zh.gzgh.org.cn）只抓 app-auth+dept-id；
// 定时任务按积分代码逐项 integraldetail 查配置、integralreceive 领取。
// 依据 2026-12-24 抓包 187 + 广州工会小程序 316 包 _TRIGGER 逻辑：
//   GET /szgh/api/integral/integraldetail?integral_code=CODE
//     data=0 表示今日已完成/无此任务；data 为对象含 config_id/get_type/browse_sec
//   get_type=2 需浏览 browse_sec 秒后领取，get_type=1 直接领取
//   GET /szgh/api/integral/integralreceive?config_id=ID，data 为到账积分
// 任务代码已由 queryIntegralConfig 确认：FXYM 分享、MRDL 每日登录、XWZX 新闻资讯、
// SGXX 穗工学习、JSGG 产业工人、ZGWQ 职工维权、YDYM 悦读圆梦、SGJK 穗工健康、
// SGWH 穗工文化、HYJF 积分中心、SGSC 穗工商城；HYHD 会员活动、ZD 服务阵地为 0 分项。
// 通知附分分兑/周三折上折可换券（listOfEquityCoupons，不列穗工惠购满减券）。
// 余额：getJumpInfo(h5Code=sgsc) 换 ticket -> memberInfoByTicket 换商城 token
//       -> queryMyIntegralCountV2。

// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"广州工会",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

var GZ_BASE = "https://zh.gzgh.org.cn";
var GZ_STORE = "gzgh_data";
var GZ_TASKS = [
  { name: "分享页面", codes: ["FXYM"], times: 3 },
  { name: "每日登录", codes: ["MRDL"], times: 1 },
  { name: "阅读一篇新闻资讯", codes: ["XWZX"], times: 1 },
  { name: "浏览会员活动", codes: ["HYHD"], times: 1 },
  { name: "浏览穗工学习", codes: ["SGXX"], times: 1 },
  { name: "浏览产业工人队伍建设改革", codes: ["JSGG"], times: 1 },
  { name: "查看服务阵地", codes: ["ZD"], times: 1 },
  { name: "职工维权", codes: ["ZGWQ"], times: 1 },
  { name: "悦读圆梦", codes: ["YDYM"], times: 1 },
  { name: "穗工健康", codes: ["SGJK"], times: 1 },
  { name: "穗工文化", codes: ["SGWH"], times: 1 },
  { name: "浏览积分中心", codes: ["HYJF"], times: 1 },
  { name: "穗工商城", codes: ["SGSC"], times: 1 }
];

function gzNotify(sub, body) { console.log(sub + "\n" + body); try { $notification.post("广州工会", sub || "", body || ""); } catch (e) {} }
function gzLog(m) { console.log("[广州工会] " + m); }
function gzSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function gzLoad() { try { return JSON.parse($persistentStore.read(GZ_STORE) || "{}") || {}; } catch (e) { return {}; } }
function gzSave(st) { try { $persistentStore.write(JSON.stringify(st), GZ_STORE); } catch (e) {} }
function gzHeader(headers, name) {
  if (!headers) return "";
  var lower = name.toLowerCase();
  for (var k in headers) if (String(k).toLowerCase() === lower) return headers[k] || "";
  return "";
}

function gzCapture() {
  var url = ($request && $request.url) || "";
  if (url.indexOf("zh.gzgh.org.cn/szgh/") === -1) return;
  var auth = gzHeader($request.headers, "app-auth");
  if (!auth || auth.length < 500) return;
  var st = gzLoad();
  var changed = auth !== st.appAuth;
  st.appAuth = auth;
  var dept = gzHeader($request.headers, "dept-id");
  if (dept) st.deptId = dept;
  var term = gzHeader($request.headers, "grg-tracking-terminal-id");
  if (term) st.terminalId = term;
  var ua = gzHeader($request.headers, "User-Agent");
  if (ua) st.ua = ua;
  st.at = Date.now();
  gzSave(st);
  var now = Date.now();
  if (changed && (!st.notifiedAt || now - st.notifiedAt > 3600000)) {
    st.notifiedAt = now; gzSave(st);
    gzNotify("CK 已更新", "app-auth 已保存，定时自动做任务");
  }
}

function gzReq(st, method, path, body, extraHeaders) {
  return new Promise(function (resolve, reject) {
    var headers = {
      "app-auth": st.appAuth,
      "dept-id": st.deptId || "",
      "data-permit-id": "s168",
      "grg-tracking-terminal-id": st.terminalId || "",
      "grg-tracking-event-id": "[object Undefined]",
      "content-type": "application/json",
      "User-Agent": st.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81",
      "Referer": "https://servicewechat.com/wx89bfdc3a532c679e/316/page-frame.html"
    };
    if (extraHeaders) {
      // 商城 H5 接口只用 mallHeaders（带小程序头会被网关 502）
      headers = { "content-type": "application/json", "User-Agent": headers["User-Agent"] };
      for (var k in extraHeaders) headers[k] = extraHeaders[k];
    }
    var opts = { url: GZ_BASE + path, headers: headers, body: body || "" };
    var cb = function (err, resp, data) {
      if (err) { reject(new Error(String(err))); return; }
      var json = null;
      try { json = JSON.parse(data || ""); } catch (e) {}
      resolve({ status: resp ? resp.status : 0, json: json });
    };
    if (method === "GET") $httpClient.get(opts, cb); else $httpClient.post(opts, cb);
  });
}

async function gzBalance(st) {
  try {
    var jump = await gzReq(st, "POST", "/szgh/api/jumpout-h5/getJumpInfo", JSON.stringify({ h5Code: "sgsc" }));
    var ticket = jump.json && jump.json.data && jump.json.data.ticket;
    if (!ticket) return null;
    var mallHeaders = {
      "app-auth": "",
      "org-domain": "zh.gzgh.org.cn",
      "system-id": "Sgsc",
      "project-id": "1",
      "origin": "https://zh.gzgh.org.cn",
      "referer": "https://zh.gzgh.org.cn/szqy/sgmall/index.html"
    };
    var info = await gzReq(st, "POST", "/szqy/appnew/ticket/sz/memberInfoByTicket",
      JSON.stringify({ ticket: ticket }), mallHeaders);
    var tok = info.json && info.json.data && info.json.data.access_token;
    if (!tok) return null;
    mallHeaders["app-auth"] = tok;
    var bal = await gzReq(st, "POST", "/szqy/openapi/mall/queryMyIntegralCountV2", "{}", mallHeaders);
    var num = bal.json && bal.json.data && bal.json.data.integral_num;
    return { num: num != null ? Number(num) : null, mallHeaders: mallHeaders };
  } catch (e) { gzLog("查余额失败：" + String(e && e.message || e)); return null; }
}

// 分分兑/周三折上折可换券：listOfEquityCoupons 列券，queryCouponsInfo 查库存
// （库存 = total_num - sale_num），不列穗工惠购满减券，没库存的也列并标注
async function gzCoupons(st, mallHeaders, balance) {
  try {
    var res = await gzReq(st, "POST", "/szqy/appnew/mall/listOfEquityCoupons", "{}", mallHeaders);
    var acts = res.json && res.json.data;
    if (!acts || !acts.length) return [];
    var items = [];
    for (var a of acts) {
      var col = a.column_name || "";
      if (col !== "分分兑" && col !== "周三折上折") continue;
      for (var cp of (a.rights_coupons || [])) {
        var name = cp.coupon_name || "";
        var points = Number(cp.redeem_points) || 0;
        if (!name || points <= 0) continue;
        if (name.indexOf("惠购满") !== -1) continue;
        items.push({ col: col, name: name, points: points, id: cp.coupon_id, act: a.activity_info_id });
      }
    }
    items.sort(function (x, y) { return x.points - y.points; });
    var lines = [];
    for (var it of items) {
      var info = await gzReq(st, "GET",
        "/szqy/openapi/rights/queryCouponsInfo?activity_info_id=" + it.act + "&coupon_id=" + it.id,
        "", mallHeaders);
      var d = info.json && info.json.data;
      if (Array.isArray(d)) d = d[0];
      var remain = d ? (Number(d.total_num) || 0) - (Number(d.sale_num) || 0) : null;
      var tag = remain != null && remain <= 0 ? "没库存" : "可换";
      lines.push(it.col + tag + "：" + it.name + " " + it.points + "分" +
        (remain != null ? "（剩" + remain + "）" : "（库存未知）"));
    }
    return lines;
  } catch (e) { gzLog("查分分兑失败：" + String(e && e.message || e)); return []; }
}

// 积分商城商品：queryMallIntegralCommoditysAndSku，全部列出（含没库存的），按积分升序标库存
async function gzGoods(st, mallHeaders, balance) {
  try {
    var body = JSON.stringify({ current_page: 1, page_size: 20, queryValue: "", shopId: "", orderBy: "1",
      commTypeParentId: "", commTypeId: "", couponId: "", lowIntegral: "", highIntegral: "",
      venueCode: "", integralTypeId: "" });
    var res = await gzReq(st, "POST", "/szqy/appnew/mall/queryMallIntegralCommoditysAndSku", body, mallHeaders);
    var rows = res.json && res.json.data && res.json.data.rows;
    if (!rows || !rows.length) return [];
    var items = rows.map(function (r) {
      var stock = 0;
      for (var sku of (r.skuList || [])) stock += Number(sku.stock_num) || 0;
      return { name: r.commodity_name || "",
               points: Number(r.sku_integral != null ? r.sku_integral : r.integral_num) || 0,
               stock: stock };
    }).filter(function (x) { return x.name && x.points > 0; });
    items.sort(function (a, b) { return a.points - b.points; });
    return items.map(function (x) {
      return (x.stock > 0 ? "商城可换：" : "商城没库存：") + x.name + " " + x.points + "分（剩" + x.stock + "）";
    });
  } catch (e) { gzLog("查积分商城失败：" + String(e && e.message || e)); return []; }
}

async function gzTask() {
  var st = gzLoad();
  if (!st.appAuth) { gzNotify("尚未获取 CK", "请打开微信广州工会小程序一次"); return; }
  var lines = [];
  var total = 0;
  for (var task of GZ_TASKS) {
    var gained = 0;
    var gotConfig = false;
    for (var t = 0; t < task.times; t++) {
      var cfg = null;
      for (var code of task.codes) {
        var detail = await gzReq(st, "GET", "/szgh/api/integral/integraldetail?integral_code=" + code, "");
        var data = detail.json && detail.json.data;
        if (data && typeof data === "object" && data.config_id) { cfg = data; break; }
      }
      if (!cfg) break;
      gotConfig = true;
      if (String(cfg.get_type) === "2") {
        var sec = Math.min(Math.max(Number(cfg.browse_sec) || 0, 0), 20);
        if (sec > 0) { gzLog(task.name + " 浏览等待 " + sec + " 秒"); await gzSleep(sec * 1000); }
      }
      var recv = await gzReq(st, "GET", "/szgh/api/integral/integralreceive?config_id=" + cfg.config_id, "");
      var pts = recv.json && recv.json.data;
      gzLog(task.name + " 领取结果 data=" + pts + " " + ((recv.json && recv.json.msg) || ("HTTP " + recv.status)));
      if (pts != null && Number(pts) > 0) { gained += Number(pts); total += Number(pts); }
      else break;
      await gzSleep(5000 + Math.floor(Math.random() * 1000));
    }
    if (gained > 0) lines.push(task.name + " +" + gained);
    else lines.push(task.name + (gotConfig ? " 未到账" : " 已完成"));
    await gzSleep(5000 + Math.floor(Math.random() * 1000));
  }
  var balInfo = await gzBalance(st);
  var balance = balInfo && balInfo.num;
  if (balInfo && balInfo.mallHeaders) {
    var coupons = await gzCoupons(st, balInfo.mallHeaders, balance);
    for (var c of coupons) lines.push(c);
    var goods = await gzGoods(st, balInfo.mallHeaders, balance);
    for (var g of goods) lines.push(g);
  }
  gzNotify("今日 +" + total + (balance != null ? "，余额 " + balance : ""), lines.join("\n"));
}

if (typeof $request !== "undefined" && $request && $request.url) {
  try { gzCapture(); } catch (e) { gzLog("抓取失败：" + String(e && e.message || e)); }
  $done({});
} else {
  gzTask().catch(function (err) {
    var msg = String(err && err.message || err);
    gzLog("任务失败：" + msg);
    gzNotify("任务失败", msg.slice(0, 160));
  }).then(function () { $done(); }, function () { $done(); });
}
