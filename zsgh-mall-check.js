// 中山工会积分商城库存查询（Loon / Quantumult X 通用版）
// 类型：手动任务脚本，无重写、无 MITM。只读查商城，不做任务、不兑换。
// CK 用现有的 zsgh_data（与中山每日任务脚本同一个）。
// 没库存也列；每个工会一条通知发完。

// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"中山商城库存",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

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

/* ---------------- 中山 ---------------- */
var ZS_BASE = "https://zhgh.zszgh.com";

function zsMd5(input) {
  function rl(n, c) { return (n << c) | (n >>> (32 - c)); }
  function add(x, y) {
    var l = (x & 0xffff) + (y & 0xffff), m = (x >> 16) + (y >> 16) + (l >> 16);
    return (m << 16) | (l & 0xffff);
  }
  var S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
           4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  var K = [];
  for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  var str = unescape(encodeURIComponent(input));
  var len = str.length;
  var words = [];
  for (var j = 0; j < len; j++) words[j >> 2] |= str.charCodeAt(j) << ((j % 4) * 8);
  words[len >> 2] |= 0x80 << ((len % 4) * 8);
  words[(((len + 8) >> 6) << 4) + 14] = len * 8;
  var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (var b = 0; b < words.length; b += 16) {
    var A = a0, B = b0, C = c0, D = d0;
    for (var t = 0; t < 64; t++) {
      var F, g;
      if (t < 16) { F = (B & C) | (~B & D); g = t; }
      else if (t < 32) { F = (D & B) | (~D & C); g = (5 * t + 1) % 16; }
      else if (t < 48) { F = B ^ C ^ D; g = (3 * t + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * t) % 16; }
      F = add(add(add(F, A), K[t]), words[b + g] || 0);
      A = D; D = C; C = B;
      B = add(B, rl(F, S[t]));
    }
    a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
  }
  function hex(n) {
    var s = "";
    for (var i = 0; i < 4; i++) {
      var byte = (n >> (i * 8)) & 0xff;
      s += (byte < 16 ? "0" : "") + byte.toString(16);
    }
    return s;
  }
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

function zsReq(st, path, bodyObj) {
  var body = bodyObj ? JSON.stringify(bodyObj) : "{}";
  var ts = String(Date.now());
  var headers = {
    "token": st.token,
    "idempotent": st.idempotent || "",
    "domainCode": "MOBILE",
    "appId": "1",
    "Client-Type": "MP",
    "sign": body === "{}" ? "" : zsMd5(body + ts + "d(_#&jndsd834"),
    "timestamp": ts,
    "content-type": "application/json",
    "User-Agent": st.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81",
    "Referer": "https://servicewechat.com/wx2d6457c9c650261d/101/page-frame.html"
  };
  return req("POST", ZS_BASE + path, headers, body);
}

async function zsCheck() {
  var st = loadJson("zsgh_data");
  if (!st.token) return { title: "中山工会商城", sub: "尚未获取 CK", lines: ["请打开微信中山工会小程序一次（抓 CK 插件会自动保存）"], count: 0, balance: null };
  var sum = await zsReq(st, "/api/member-mall/member/summary");
  var balance = sum.json && sum.json.data && sum.json.data.availableCertPoints != null
    ? Number(sum.json.data.availableCertPoints) : null;
  if (balance == null && sum.json && String(sum.json.code) !== "0") {
    return { title: "中山工会商城", sub: "CK 可能过期", lines: ["查余额失败：" + ((sum.json && sum.json.msg) || ("HTTP " + sum.status)) + "，打开中山工会小程序刷新 CK 后再跑"], count: 0, balance: null };
  }
  var lines = [];
  var count = 0;
  try {
    var items = [];
    for (var page = 1; page <= 5; page++) {
      var goods = await zsReq(st, "/api/member-mall/mall/goods/page",
        { pageNum: page, pageSize: 50, goodsStatus: 1, status: 0 });
      var list = goods.json && goods.json.pageInfo && goods.json.pageInfo.list;
      if (!list || !list.length) break;
      for (var g of list) {
        var name = g.goodsName || "";
        var points = Number(g.requiredPoints) || 0;
        if (name && points > 0) items.push({ name: name, points: points,
          stock: g.stockAvailable != null ? Number(g.stockAvailable) : null });
      }
      if (list.length < 50) break;
    }
    items.sort(function (x, y) { return x.points - y.points; });
    for (var it of items) {
      lines.push(tagFor(balance, it.points, it.stock) + "：" + it.name + " " + it.points + "分" +
        (it.stock != null ? "（剩" + it.stock + "）" : "（库存未知）"));
      count++;
    }
    if (!items.length) lines.push("商城暂无商品");
  } catch (e) { log("中山查商城失败：" + String(e && e.message || e)); lines.push("商城查询失败：" + String(e && e.message || e)); }
  return { title: "中山工会商城", sub: "余额 " + (balance != null ? balance : "未知") + "，共 " + count + " 件", lines: lines, count: count, balance: balance };
}


/* ---------------- 主流程 ---------------- */
async function main() {
  var r;
  try { r = await zsCheck(); }
  catch (e) { r = { title: "中山工会商城", sub: "查询失败", lines: [String(e && e.message || e)], count: 0, balance: null }; }
  notify(r.title, r.sub, r.lines.join("\n"));
}

main().catch(function (err) {
  notify("中山工会商城", "查询失败", String(err && err.message || err).slice(0, 200));
}).then(function () { $done(); }, function () { $done(); });
