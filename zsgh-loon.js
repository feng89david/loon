// 中山工会每日积分（Loon 版）
// 类型：双模式。抓取插件（zsgh-ck.lpx，含 MITM zhgh.zszgh.com）只抓 token+idempotent；
// 定时任务做签到/分享/浏览并报余额。
// 依据 2026-12-24 抓包 188 + 中山工会小程序 101 包：
//   POST /api/member-mall/member/checkIn        签到 +5，1次/天
//   POST /api/member-mall/member/dailyShare     分享 +10，1次/天
//   POST /api/member-mall/member/newsBrowse     浏览 +10，3次/天
//   POST /api/member-mall/member/summary        余额 availableCertPoints
//   状态：checkIn/status、dailyShare/status、newsBrowse/status
// 请求体 {} 时 sign 为空（小程序拦截器：body 非 {} 才 md5 签名），
// 头带 token、idempotent、domainCode=MOBILE、appId=1、Client-Type=MP、timestamp。

// 纯 JS MD5（中山工会 sign 用：body 非 {} 时 sign=md5(body+timestamp+固定串)）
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

var ZS_BASE = "https://zhgh.zszgh.com";
var ZS_STORE = "zsgh_data";

function zsNotify(sub, body) { console.log(sub + "\n" + body); try { $notification.post("中山工会", sub || "", body || ""); } catch (e) {} }
function zsLog(m) { console.log("[中山工会] " + m); }
function zsSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function zsLoad() { try { return JSON.parse($persistentStore.read(ZS_STORE) || "{}") || {}; } catch (e) { return {}; } }
function zsSave(st) { try { $persistentStore.write(JSON.stringify(st), ZS_STORE); } catch (e) {} }
function zsHeader(headers, name) {
  if (!headers) return "";
  var lower = name.toLowerCase();
  for (var k in headers) if (String(k).toLowerCase() === lower) return headers[k] || "";
  return "";
}

function zsCapture() {
  var url = ($request && $request.url) || "";
  if (url.indexOf("zhgh.zszgh.com") === -1) return;
  var token = zsHeader($request.headers, "token");
  if (!token || token.length < 100) return;
  var st = zsLoad();
  var changed = token !== st.token;
  st.token = token;
  var idem = zsHeader($request.headers, "idempotent");
  if (idem) st.idempotent = idem;
  var ua = zsHeader($request.headers, "User-Agent");
  if (ua) st.ua = ua;
  st.at = Date.now();
  zsSave(st);
  var now = Date.now();
  if (changed && (!st.notifiedAt || now - st.notifiedAt > 3600000)) {
    st.notifiedAt = now; zsSave(st);
    zsNotify("CK 已更新", "token 已保存，定时自动做任务");
  }
}

function zsReq(st, path, bodyObj) {
  return new Promise(function (resolve, reject) {
    var body = bodyObj ? JSON.stringify(bodyObj) : "{}";
    var ts = String(Date.now());
    var opts = {
      url: ZS_BASE + path,
      headers: {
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
      },
      body: body
    };
    $httpClient.post(opts, function (err, resp, data) {
      if (err) { reject(new Error(String(err))); return; }
      var json = null;
      try { json = JSON.parse(data || ""); } catch (e) {}
      resolve({ status: resp ? resp.status : 0, json: json });
    });
  });
}

async function zsTask() {
  var st = zsLoad();
  if (!st.token) { zsNotify("尚未获取 CK", "请打开微信中山工会小程序一次"); return; }
  var lines = [];
  var total = 0;

  var checkStatus = await zsReq(st, "/api/member-mall/member/checkIn/status");
  var cs = checkStatus.json && checkStatus.json.data;
  if (cs && (cs.signedToday === true || Number(cs.signedCountToday) >= 1)) {
    zsLog("签到 已完成"); lines.push("签到 已完成");
  } else {
    var r1 = await zsReq(st, "/api/member-mall/member/checkIn");
    zsLog("签到 结果 " + ((r1.json && r1.json.msg) || ("HTTP " + r1.status)) + " " + JSON.stringify(r1.json && r1.json.data));
    lines.push("签到 " + ((r1.json && r1.json.msg) || r1.status));
    if (r1.json && String(r1.json.code) === "0") total += 5;
  }
  await zsSleep(1500);

  var shareStatus = await zsReq(st, "/api/member-mall/member/dailyShare/status");
  var ss = shareStatus.json && shareStatus.json.data;
  if (ss && (ss.sharedToday === true || Number(ss.sharedCountToday) >= 1)) {
    zsLog("分享 已完成"); lines.push("分享 已完成");
  } else {
    var r2 = await zsReq(st, "/api/member-mall/member/dailyShare");
    zsLog("分享 结果 " + ((r2.json && r2.json.msg) || ("HTTP " + r2.status)) + " " + JSON.stringify(r2.json && r2.json.data));
    lines.push("分享 " + ((r2.json && r2.json.msg) || r2.status));
    if (r2.json && String(r2.json.code) === "0") total += 10;
  }
  await zsSleep(1500);

  var browseStatus = await zsReq(st, "/api/member-mall/member/newsBrowse/status");
  var bs = browseStatus.json && browseStatus.json.data;
  var browsed = bs ? Number(bs.browsedCountToday) || 0 : 0;
  var limit = bs ? Number(bs.dailyLimit) || 3 : 3;
  if (browsed >= limit) {
    zsLog("浏览 已完成 " + browsed + "/" + limit); lines.push("浏览 已完成 " + browsed + "/" + limit);
  } else {
    var done = 0;
    for (var i = browsed; i < limit; i++) {
      await zsSleep(8000);
      var r3 = await zsReq(st, "/api/member-mall/member/newsBrowse");
      zsLog("浏览 第" + (i + 1) + "次 结果 " + ((r3.json && r3.json.msg) || ("HTTP " + r3.status)) + " " + JSON.stringify(r3.json && r3.json.data));
      if (r3.json && String(r3.json.code) === "0") { done++; total += 10; }
      else { lines.push("浏览 失败：" + ((r3.json && r3.json.msg) || r3.status)); break; }
      await zsSleep(1500);
    }
    if (done) lines.push("浏览 +" + done * 10);
  }

  var sum = await zsReq(st, "/api/member-mall/member/summary");
  var balance = sum.json && sum.json.data && sum.json.data.availableCertPoints;
  // 积分商城可换商品：mall/goods/page，列出有库存且余额够换的（按积分升序，最多 5 件）
  try {
    var goods = await zsReq(st, "/api/member-mall/mall/goods/page",
      { pageNum: 1, pageSize: 20, goodsStatus: 1, status: 0 });
    var list = goods.json && goods.json.pageInfo && goods.json.pageInfo.list;
    if (list && list.length) {
      var items = list.map(function (g) {
        return { name: g.goodsName || "", points: Number(g.requiredPoints) || 0,
                 stock: g.stockAvailable != null ? Number(g.stockAvailable) : 1 };
      }).filter(function (x) { return x.name && x.points > 0 && x.stock > 0; });
      items.sort(function (a, b) { return a.points - b.points; });
      var afford = balance != null ? items.filter(function (x) { return x.points <= Number(balance); }) : items;
      var show = (afford.length ? afford : items).slice(0, 5);
      for (var it of show) lines.push("可换：" + it.name + " " + it.points + "分（剩" + it.stock + "）");
    }
  } catch (e) { zsLog("查积分商城失败：" + String(e && e.message || e)); }
  zsNotify("今日 +" + total + (balance != null ? "，余额 " + balance : ""), lines.join("\n"));
}

if (typeof $request !== "undefined" && $request && $request.url) {
  try { zsCapture(); } catch (e) { zsLog("抓取失败：" + String(e && e.message || e)); }
  $done({});
} else {
  zsTask().catch(function (err) {
    var msg = String(err && err.message || err);
    zsLog("任务失败：" + msg);
    zsNotify("任务失败", msg.slice(0, 160));
  }).then(function () { $done(); }, function () { $done(); });
}
