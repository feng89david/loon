// 福州工会知识答题（Loon 版）
// 类型：双模式脚本。抓 CK 插件（fzgh-ck.lpx，含 MITM ec.fzszgh.com）负责抓 Cookie；
// 定时任务每天自动抽题、按服务端标记的正确答案作答、提交后抽奖。
// 依据 2026-12-28 12PM白手动抓包：jrqk -> zzsj type=1&sfxx=1 -> type=0&sfxx=1 多次 -> type=2&sfxx=1 -> type=2 下发token -> 等约110秒 -> tjsj -> cjdyq。
// Cookie 只存手机本地 fzgh_cookie_data，不外发。

// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"福州工会答题",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

var FZGH_STORE = "fzgh_cookie_data";
var FZGH_BASE = "https://ec.fzszgh.com/api/fzgh/zsjd/szzsjd/";
var FZGH_REFERER = "https://ec.fzszgh.com/mobilemode/mobile/view.html?appid=12001";
var FZGH_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005132) NetType/WIFI Language/zh_CN";

function fzghNotify(sub, body) {
  try { $notification.post("福州工会答题", sub || "", body || ""); } catch (e) {}
}
function fzghLog(msg) { console.log("[福州工会答题] " + msg); }
function fzghSleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
function fzghLoad() {
  try { return JSON.parse($persistentStore.read(FZGH_STORE) || "{}") || {}; } catch (e) { return {}; }
}
function fzghSave(st) {
  try { $persistentStore.write(JSON.stringify(st), FZGH_STORE); } catch (e) {}
}
function fzghFmt(d) {
  function p(n) { return (n < 10 ? "0" : "") + n; }
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " +
    p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}
function fzghHeader(headers, name) {
  if (!headers) return "";
  var lower = name.toLowerCase();
  for (var k in headers) {
    if (String(k).toLowerCase() === lower) return headers[k] || "";
  }
  return "";
}
// 把响应 Set-Cookie 合并进已存 Cookie（会话轮换时保持最新）
function fzghMergeCookie(oldCookie, setCookie) {
  if (!setCookie) return oldCookie;
  var map = {};
  var order = [];
  function put(pair) {
    var i = pair.indexOf("=");
    if (i <= 0) return;
    var name = pair.slice(0, i).trim();
    if (!name) return;
    if (!(name in map)) order.push(name);
    map[name] = pair.slice(i + 1).trim();
  }
  String(oldCookie || "").split(";").forEach(function (p) { if (p.trim()) put(p.trim()); });
  String(setCookie).split(/,(?=[^;,]+=)/).forEach(function (c) {
    var first = c.split(";")[0].trim();
    if (first) put(first);
  });
  return order.map(function (n) { return n + "=" + map[n]; }).join("; ");
}

function fzghCapture() {
  var url = ($request && $request.url) || "";
  if (!/ec\.fzszgh\.com\/api\/fzgh\//.test(url)) return;
  var cookie = fzghHeader($request.headers, "Cookie");
  if (!cookie || cookie.indexOf("CASTGC=") === -1) return;
  var st = fzghLoad();
  var changed = st.cookie !== cookie;
  st.cookie = cookie;
  st.ua = fzghHeader($request.headers, "User-Agent") || st.ua || FZGH_UA;
  st.at = Date.now();
  fzghSave(st);
  fzghLog("CK 已保存" + (changed ? "（已更新）" : ""));
  var now = Date.now();
  if (changed && (!st.notifiedAt || now - st.notifiedAt > 3600000)) {
    st.notifiedAt = now;
    fzghSave(st);
    fzghNotify("CK 获取成功", "每天自动答题抽奖，失效时重新进微信福州工会答题页抓一次");
  }
}

function fzghPost(st, path, body, contentType) {
  return new Promise(function (resolve, reject) {
    var headers = {
      "Cookie": st.cookie,
      "User-Agent": st.ua || FZGH_UA,
      "Referer": FZGH_REFERER,
      "Origin": "https://ec.fzszgh.com",
      "X-Requested-With": "XMLHttpRequest",
      "Accept": "*/*",
      "Accept-Language": "zh-CN,zh-Hans;q=0.9"
    };
    if (contentType) headers["Content-Type"] = contentType;
    $httpClient.post({
      url: FZGH_BASE + path + "?_ec_ismobile=true",
      headers: headers,
      body: body || ""
    }, function (err, resp, data) {
      if (err) { reject(new Error(String(err))); return; }
      var setCookie = resp && resp.headers ? fzghHeader(resp.headers, "Set-Cookie") : "";
      if (setCookie) {
        var merged = fzghMergeCookie(st.cookie, setCookie);
        if (merged !== st.cookie) { st.cookie = merged; st.at = Date.now(); fzghSave(st); }
      }
      var json = null;
      try { json = JSON.parse(data || ""); } catch (e) {}
      resolve({ status: resp ? resp.status : 0, json: json, raw: data || "" });
    });
  });
}

async function fzghTask() {
  var st = fzghLoad();
  if (!st.cookie) {
    fzghNotify("尚未获取 CK", "请打开微信福州工会进入知识答题页一次后自动获取");
    return;
  }
  var lines = [];
  // 0. 手动流程（2026-12-30 抓包4）：先 zzsj type=0&sfxx=1 进页面
  try { await fzghPost(st, "zzsj", "type=0&sfxx=1", "application/x-www-form-urlencoded"); } catch(e){}
  await fzghSleep(5000 + Math.floor(Math.random()*1000));
  // 1. 今日情况 jrqk
  try {
    var jr = await fzghPost(st, "jrqk", "", null);
    var jrMsg = (jr.json && jr.json.message) || ("HTTP " + jr.status);
    fzghLog("今日情况：" + jrMsg);
    lines.push("今日情况：" + jrMsg);
    if (jr.json && String(jr.json.code) !== "200") {
      fzghNotify("今日不能参加", jrMsg);
      return;
    }
  } catch (e) { fzghLog("查今日情况失败：" + String(e && e.message || e)); }
  // 2. 手动流程：jrqk 后 zzsj type=0（不带 sfxx）下发正式题+token，只调一次
  await fzghSleep(5000 + Math.floor(Math.random()*1000));
  var draw = await fzghPost(st, "zzsj", "type=0", "application/x-www-form-urlencoded");
  var data = draw.json && draw.json.data;
  var tmList = data && data.tmList;
  var start = new Date();
  fzghLog("抽题 type=0 -> code=" + (draw.json && draw.json.code) + " 题数=" + (tmList ? tmList.length : 0) + (data && data.token ? " 有token" : " 无token"));
  if (!draw.json || String(draw.json.code) !== "200" || !tmList || !tmList.length) {
    var msg = (draw.json && draw.json.message) || ("HTTP " + draw.status);
    fzghLog("抽题失败：" + msg);
    fzghNotify("抽题失败，CK 可能已失效", msg + "\n请重新进微信福州工会答题页抓一次");
    return;
  }
  var token = data.token || "";
  lines.push("抽到 " + tmList.length + " 题");
  var wrongIdx = Math.floor(Math.random() * tmList.length);
  var tmArray = tmList.map(function (tm, i) {
    var xxList = tm.xxList || [];
    var pick = null;
    for (var j = 0; j < xxList.length; j++) {
      if (String(xxList[j].sfzqda) === "1") { pick = xxList[j]; break; }
    }
    if (i === wrongIdx) { var wrong = xxList.filter(function (x) { return String(x.sfzqda) !== "1"; }); if (wrong.length) pick = wrong[Math.floor(Math.random() * wrong.length)]; }
    if (!pick) pick = xxList[0] || {};
    return {
      tmid: String(tm.id),
      tmlx: String(tm.lx != null ? tm.lx : "0"),
      hddxx: String(pick.xxid || ""),
      tmpx: String(i + 1)
    };
  });
  // 模拟真人答题时长：每题约 9-13 秒（总约 110 秒），故意错 1 题；dtkssj 对齐最后一次 zzsj
  var waitMs = 0; for (var wi = 0; wi < tmArray.length; wi++) waitMs += 7500 + Math.floor(Math.random() * 1500);
  fzghLog("等待 " + Math.round(waitMs / 1000) + " 秒后提交（故意错第 " + (wrongIdx + 1) + " 题）");
  await fzghSleep(waitMs);
  var end = new Date();
  var submit = await fzghPost(st, "tjsj", JSON.stringify({
    token: token,
    tmArray: tmArray,
    dtkssj: fzghFmt(start),
    dtjssj: fzghFmt(end)
  }), "application/json");
  var sj = submit.json || {};
  if (String(sj.code) !== "200") {
    var smsg = sj.message || ("HTTP " + submit.status);
    fzghLog("提交失败：" + smsg);
    lines.push("提交失败：" + smsg);
    fzghNotify("答题提交失败", lines.join("\n"));
    return;
  }
  lines.push("提交成功，正确率 " + (sj.zcl != null ? sj.zcl : "?"));
  // 抽奖
  try {
    await fzghSleep(5000 + Math.floor(Math.random() * 1000));
    var lot = await fzghPost(st, "cjdyq", "", null);
    var lj = lot.json || {};
    lines.push("抽奖：" + (lj.message || ("HTTP " + lot.status)));
  } catch (e) {
    lines.push("抽奖失败：" + String(e && e.message || e));
  }
  fzghLog(lines.join(" | "));
  fzghNotify(lines[lines.length - 2] || "答题完成", lines.join("\n"));
}

if (typeof $request !== "undefined" && $request && $request.url) {
  try { fzghCapture(); } catch (e) { fzghLog("CK 捕获失败：" + String(e && e.message || e)); }
  $done({});
} else {
  fzghTask().catch(function (err) {
    var msg = String(err && err.message || err);
    fzghLog("任务失败：" + msg);
    fzghNotify("答题失败", msg.slice(0, 160));
  }).then(function () { $done(); }, function () { $done(); });
}
