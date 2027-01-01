// 广州工会积分商城库存查询（Loon / Quantumult X 通用版）
// 类型：手动任务脚本，无重写、无 MITM。只读查商城，不做任务、不兑换。
// CK 用现有的 gzgh_data（与广州每日任务脚本同一个）。
// 带分分兑/周三折上折，不列穗工惠购满减券；没库存也列；每个工会一条通知发完。

// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"广州商城库存",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

var IS_QX = typeof $task !== "undefined" && $task && typeof $task.fetch === "function";

function storeRead(key) {
  try {
    if (IS_QX) return $prefs.valueForKey(key) || "";
    return $persistentStore.read(key) || "";
  } catch (e) { return ""; }
}
function loadJson(key) { try { return JSON.parse(storeRead(key) || "{}") || {}; } catch (e) { return {}; } }
function notify(title, sub, body) {
  console.log(title + " " + (sub || "") + "\n" + (body || ""));
  try {
    if (IS_QX) $notify(title, sub || "", body || "");
    else $notification.post(title, sub || "", body || "");
  } catch (e) {}
}
function log(m) { console.log("[商城库存] " + m); }

// 通用请求：返回 {status, json}
function req(method, url, headers, body) {
  return new Promise(function (resolve, reject) {
    if (IS_QX) {
      $task.fetch({ url: url, method: method, headers: headers, body: body || "" }).then(function (resp) {
        var json = null;
        try { json = JSON.parse(resp.body || ""); } catch (e) {}
        resolve({ status: resp.statusCode || 0, json: json });
      }, function (err) { reject(new Error(String(err && err.error || err))); });
    } else {
      var opts = { url: url, headers: headers, body: body || "" };
      var cb = function (err, resp, data) {
        if (err) { reject(new Error(String(err))); return; }
        var json = null;
        try { json = JSON.parse(data || ""); } catch (e) {}
        resolve({ status: resp ? resp.status : 0, json: json });
      };
      if (method === "GET") $httpClient.get(opts, cb); else $httpClient.post(opts, cb);
    }
  });
}

function tagFor(balance, points, stock) {
  if (stock != null && stock <= 0) return "没库存";
  if (balance != null && points > balance) return "积分不够";
  return "可换";
}

/* ---------------- 广州 ---------------- */
var GZ_BASE = "https://zh.gzgh.org.cn";

function gzReq(st, method, path, body, mallHeaders) {
  var headers;
  if (mallHeaders) {
    headers = { "content-type": "application/json",
      "User-Agent": st.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81" };
    for (var k in mallHeaders) headers[k] = mallHeaders[k];
  } else {
    headers = {
      "app-auth": st.appAuth,
      "dept-id": st.deptId || "",
      "data-permit-id": "s168",
      "grg-tracking-terminal-id": st.terminalId || "",
      "grg-tracking-event-id": "[object Undefined]",
      "content-type": "application/json",
      "User-Agent": st.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81",
      "Referer": "https://servicewechat.com/wx89bfdc3a532c679e/316/page-frame.html"
    };
  }
  return req(method, GZ_BASE + path, headers, body || "");
}

async function gzCheck() {
  var st = loadJson("gzgh_data");
  if (!st.appAuth) return { title: "广州工会商城", sub: "尚未获取 CK", lines: ["请打开微信广州工会小程序一次（抓 CK 插件会自动保存）"], count: 0, balance: null };
  var jump = await gzReq(st, "POST", "/szgh/api/jumpout-h5/getJumpInfo", JSON.stringify({ h5Code: "sgsc" }));
  var ticket = jump.json && jump.json.data && jump.json.data.ticket;
  if (!ticket) return { title: "广州工会商城", sub: "CK 可能过期", lines: ["换商城 ticket 失败：" + ((jump.json && jump.json.msg) || ("HTTP " + jump.status)) + "，打开广州工会小程序刷新 CK 后再跑"], count: 0, balance: null };
  var mallHeaders = {
    "app-auth": "",
    "org-domain": "zh.gzgh.org.cn",
    "system-id": "Sgsc",
    "project-id": "1",
    "origin": "https://zh.gzgh.org.cn",
    "referer": "https://zh.gzgh.org.cn/szqy/sgmall/index.html"
  };
  var info = await gzReq(st, "POST", "/szqy/appnew/ticket/sz/memberInfoByTicket", JSON.stringify({ ticket: ticket }), mallHeaders);
  var tok = info.json && info.json.data && info.json.data.access_token;
  if (!tok) return { title: "广州工会商城", sub: "商城登录失败", lines: ["memberInfoByTicket 没拿到 token：" + ((info.json && info.json.msg) || ("HTTP " + info.status))], count: 0, balance: null };
  mallHeaders["app-auth"] = tok;

  var bal = await gzReq(st, "POST", "/szqy/openapi/mall/queryMyIntegralCountV2", "{}", mallHeaders);
  var balance = bal.json && bal.json.data && bal.json.data.integral_num != null ? Number(bal.json.data.integral_num) : null;

  var lines = [];
  var count = 0;

  // 分分兑 / 周三折上折
  try {
    var res = await gzReq(st, "POST", "/szqy/appnew/mall/listOfEquityCoupons", "{}", mallHeaders);
    var acts = res.json && res.json.data;
    var items = [];
    if (acts && acts.length) {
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
    }
    items.sort(function (x, y) { return x.points - y.points; });
    for (var it of items) {
      var ci = await gzReq(st, "GET",
        "/szqy/openapi/rights/queryCouponsInfo?activity_info_id=" + it.act + "&coupon_id=" + it.id, "", mallHeaders);
      var d = ci.json && ci.json.data;
      if (Array.isArray(d)) d = d[0];
      var remain = d ? (Number(d.total_num) || 0) - (Number(d.sale_num) || 0) : null;
      lines.push(it.col + tagFor(balance, it.points, remain) + "：" + it.name + " " + it.points + "分" +
        (remain != null ? "（剩" + remain + "）" : "（库存未知）"));
      count++;
    }
  } catch (e) { log("广州查分分兑失败：" + String(e && e.message || e)); lines.push("分分兑/周三折上折查询失败：" + String(e && e.message || e)); }

  // 积分商城商品（翻页，最多 5 页）
  try {
    var goods = [];
    for (var page = 1; page <= 5; page++) {
      var body = JSON.stringify({ current_page: page, page_size: 20, queryValue: "", shopId: "", orderBy: "1",
        commTypeParentId: "", commTypeId: "", couponId: "", lowIntegral: "", highIntegral: "",
        venueCode: "", integralTypeId: "" });
      var gr = await gzReq(st, "POST", "/szqy/appnew/mall/queryMallIntegralCommoditysAndSku", body, mallHeaders);
      var rows = gr.json && gr.json.data && gr.json.data.rows;
      if (!rows || !rows.length) break;
      for (var r of rows) {
        var stock = 0;
        for (var sku of (r.skuList || [])) stock += Number(sku.stock_num) || 0;
        var gname = r.commodity_name || "";
        var gpoints = Number(r.sku_integral != null ? r.sku_integral : r.integral_num) || 0;
        if (gname && gpoints > 0) goods.push({ name: gname, points: gpoints, stock: stock });
      }
      if (rows.length < 20) break;
    }
    goods.sort(function (x, y) { return x.points - y.points; });
    for (var g of goods) {
      lines.push("商城" + tagFor(balance, g.points, g.stock) + "：" + g.name + " " + g.points + "分（剩" + g.stock + "）");
      count++;
    }
    if (!goods.length) lines.push("商城暂无商品");
  } catch (e) { log("广州查商城失败：" + String(e && e.message || e)); lines.push("商城查询失败：" + String(e && e.message || e)); }

  return { title: "广州工会商城", sub: "余额 " + (balance != null ? balance : "未知") + "，共 " + count + " 件", lines: lines, count: count, balance: balance };
}


/* ---------------- 主流程 ---------------- */
async function main() {
  var r;
  try { r = await gzCheck(); }
  catch (e) { r = { title: "广州工会商城", sub: "查询失败", lines: [String(e && e.message || e)], count: 0, balance: null }; }
  notify(r.title, r.sub, r.lines.join("\n"));
}

main().catch(function (err) {
  notify("广州工会商城", "查询失败", String(err && err.message || err).slice(0, 200));
}).then(function () { $done(); }, function () { $done(); });
