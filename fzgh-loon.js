// 福州工会知识答题（Loon 版）
// 类型：双模式脚本。抓 CK 插件（fzgh-ck.lpx，含 MITM ec.fzszgh.com）负责抓 Cookie；
// 定时任务每天自动抽题、按服务端标记的正确答案作答、提交后抽奖。
// 依据 2026-12-24 Loon 抓包 175 判读：zzsj 抽题 / tjsj 提交 / cjdyq 抽奖 / jrqk 今日情况。
// Cookie 只存手机本地 fzgh_cookie_data，不外发。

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
  // 抽题
  var draw = await fzghPost(st, "zzsj", "type=0", "application/x-www-form-urlencoded");
  var data = draw.json && draw.json.data;
  var tmList = data && data.tmList;
  if (!draw.json || String(draw.json.code) !== "200" || !tmList || !tmList.length) {
    var msg = (draw.json && draw.json.message) || ("HTTP " + draw.status);
    fzghLog("抽题失败：" + msg);
    fzghNotify("抽题失败，CK 可能已失效", msg + "\n请重新进微信福州工会答题页抓一次");
    return;
  }
  var token = data.token || "";
  var start = new Date();
  var tmArray = tmList.map(function (tm, i) {
    var xxList = tm.xxList || [];
    var pick = null;
    for (var j = 0; j < xxList.length; j++) {
      if (String(xxList[j].sfzqda) === "1") { pick = xxList[j]; break; }
    }
    if (!pick) pick = xxList[0] || {};
    return {
      tmid: String(tm.id),
      tmlx: String(tm.lx != null ? tm.lx : "0"),
      hddxx: String(pick.xxid || ""),
      tmpx: String(i + 1)
    };
  });
  // 模拟真人答题时长：每题约 3-5 秒
  var waitMs = tmArray.length * (3000 + Math.floor(Math.random() * 2000));
  fzghLog("抽到 " + tmArray.length + " 题，等待 " + Math.round(waitMs / 1000) + " 秒后提交");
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
    fzghNotify("答题提交失败", smsg);
    return;
  }
  var lines = ["提交成功，正确率 " + (sj.zcl != null ? sj.zcl : "?")];
  // 抽奖
  try {
    await fzghSleep(1500 + Math.floor(Math.random() * 1500));
    var lot = await fzghPost(st, "cjdyq", "", null);
    var lj = lot.json || {};
    lines.push("抽奖：" + (lj.message || ("HTTP " + lot.status)));
  } catch (e) {
    lines.push("抽奖失败：" + String(e && e.message || e));
  }
  fzghLog(lines.join(" | "));
  fzghNotify(lines[0], lines.slice(1).join("\n"));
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
