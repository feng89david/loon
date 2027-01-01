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
// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"中山工会",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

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

function zsOk(r) {
  if (!r || !r.json) return false;
  var c = String(r.json.code);
  if (c === "0" || c === "200" || r.json.success === true) return true;
  var d = r.json.data || {};
  if (Number(d.grantedPoints) > 0) return true;
  var m = String(r.json.msg || r.json.message || d.message || "");
  return m.indexOf("成功") > -1;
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
    if (zsOk(r1)) total += Number(r1.json.data && r1.json.data.grantedPoints) || 5;
  }
  // 生日签到 +1000, 1次/年: 身份证生日当月登入自动签到, checkIn/status 里带 birthdayMonth/birthdayGranted, 无单独领取接口
  if (cs && !cs.birthdayMonth) { zsLog("生日签到 非生日月"); lines.push("生日签到 非生日月（生日月自动+1000）"); }
  else if (cs && cs.birthdayMonth) {
    if (cs.birthdayGranted) { zsLog("生日签到 已完成"); lines.push("生日签到 已完成"); }
    else {
      var bcs = await zsReq(st, "/api/member-mall/member/checkIn/status");
      var bd = bcs.json && bcs.json.data;
      if (bd && bd.birthdayGranted) { zsLog("生日签到 +1000"); lines.push("生日签到 +1000"); total += 1000; }
      else { zsLog("生日签到 本月生日月, 尚未到账"); lines.push("生日签到 生日月待到账"); }
    }
  }
  await zsSleep(5000 + Math.floor(Math.random() * 1000));

  var shareStatus = await zsReq(st, "/api/member-mall/member/dailyShare/status");
  var ss = shareStatus.json && shareStatus.json.data;
  if (ss && (ss.sharedToday === true || Number(ss.sharedCountToday) >= 1)) {
    zsLog("分享 已完成"); lines.push("分享 已完成");
  } else {
    var r2 = await zsReq(st, "/api/member-mall/member/dailyShare");
    zsLog("分享 结果 " + ((r2.json && r2.json.msg) || ("HTTP " + r2.status)) + " " + JSON.stringify(r2.json && r2.json.data));
    lines.push("分享 " + ((r2.json && r2.json.msg) || r2.status));
    if (zsOk(r2)) total += Number(r2.json.data && r2.json.data.grantedPoints) || 10;
  }
  await zsSleep(5000 + Math.floor(Math.random() * 1000));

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
      if (zsOk(r3)) { done++; total += Number(r3.json.data && r3.json.data.grantedPoints) || 10; }
      else { lines.push("浏览 失败：" + ((r3.json && r3.json.msg) || r3.status)); break; }
      await zsSleep(5000 + Math.floor(Math.random() * 1000));
    }
    if (done) lines.push("浏览 +" + done * 10);
  }

  var sum = await zsReq(st, "/api/member-mall/member/summary");
  var balance = sum.json && sum.json.data && sum.json.data.availableCertPoints;
  // 积分商城商品：mall/goods/page，全部列出（含没库存的），按积分升序，标剩余库存
  try {
    var goods = await zsReq(st, "/api/member-mall/mall/goods/page",
      { pageNum: 1, pageSize: 20, goodsStatus: 1, status: 0 });
    var list = goods.json && goods.json.pageInfo && goods.json.pageInfo.list;
    if (list && list.length) {
      var items = list.map(function (g) {
        return { name: g.goodsName || "", points: Number(g.requiredPoints) || 0,
                 stock: g.stockAvailable != null ? Number(g.stockAvailable) : 1 };
      }).filter(function (x) { return x.name && x.points > 0; });
      items.sort(function (a, b) { return a.points - b.points; });
      for (var it of items) {
        var tag = it.stock <= 0 ? "没库存" : (balance != null && it.points > balance ? "积分不够" : "可换");
        lines.push(tag + "：" + it.name + " " + it.points + "分（剩" + it.stock + "）");
      }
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
