// 南航签到 Loon 版
// 双模式：rewrite 抓 Cookie 存本地 csair_data；定时/手动运行签到
// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"南航签到",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

const KEY = "csair_data";
const SUCCESS_KEY = "csair_last_success_date";
const BASE = "https://wxapi.csair.com/marketing-tools";
const QS = "?type=APPTYPE&chanel=ss&lang=zh";

function notify(t, s, b) { $notification.post(t, s || "", b || ""); }
function done(v) { $done(v || {}); }

function saveFromRequest() {
  const h = $request.headers || {};
  const cookie = h.Cookie || h.cookie || "";
  const ua = h["User-Agent"] || h["user-agent"] || "";
  if (!cookie) return done();
  let old = {};
  try { old = JSON.parse($persistentStore.read(KEY) || "{}"); } catch (e) {}
  const now = Date.now();
  // 自动刷新：任意南航请求带的新 Cookie 覆盖旧的；明显变短的残缺 Cookie 不覆盖
  if (old.cookie && cookie.length < old.cookie.length * 0.8) return done();
  const changed = cookie !== old.cookie;
  $persistentStore.write(JSON.stringify({ cookie, ua: ua || old.ua || "", at: now, notifiedAt: old.notifiedAt || 0 }), KEY);
  if (now - (old.notifiedAt || 0) > 3600000) {
    const d = JSON.parse($persistentStore.read(KEY));
    d.notifiedAt = now;
    $persistentStore.write(JSON.stringify(d), KEY);
    notify("南航签到", old.cookie ? "Cookie 已自动刷新" : "Cookie 已抓取", "");
  }
  done();
}

function req(method, path, body, data) {
  return new Promise((resolve) => {
    const opt = {
      url: BASE + path + (path.includes("?") ? "&" + QS.slice(1) : QS),
      headers: {
        "Content-Type": "application/json",
        Cookie: data.cookie,
        "User-Agent": data.ua || "",
        Referer: "https://wxapi.csair.com/h5/sign/",
        Origin: "https://wxapi.csair.com",
      },
      timeout: 15000,
    };
    if (body) opt.body = JSON.stringify(body);
    $httpClient[method.toLowerCase()](opt, (err, resp, text) => {
      if (err) return resolve({ err: String(err) });
      let json = null;
      try { json = JSON.parse(text); } catch (e) {}
      // 自动刷新 CK：服务器下发 Set-Cookie 时合并保存
      const sc = (resp.headers && (resp.headers["Set-Cookie"] || resp.headers["set-cookie"])) || "";
      if (sc) {
        const map = {};
        data.cookie.split(";").forEach((p) => { const i = p.indexOf("="); if (i > 0) map[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
        String(sc).split(/,(?=[^;]+?=)/).forEach((p) => { const kv = p.split(";")[0]; const i = kv.indexOf("="); if (i > 0) map[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); });
        data.cookie = Object.keys(map).map((k) => k + "=" + map[k]).join("; ");
        data.at = Date.now();
        $persistentStore.write(JSON.stringify(data), KEY);
      }
      resolve({ status: resp.status, json, text });
    });
  });
}

function todayStr() {
  const n = new Date();
  return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0");
}

async function run(retried) {
  // 当天已签到成功：后续定时直接停，不再请求不再通知；第二天日期变了自动继续
  if ($persistentStore.read(SUCCESS_KEY) === todayStr()) { console.log("南航签到: 今天已成功，跳过"); return done(); }
  let data = null;
  try { data = JSON.parse($persistentStore.read(KEY) || "null"); } catch (e) {}
  if (!data || !data.cookie) { notify("南航签到失败", "还没有 Cookie", "打开南航小程序签到页抓取一次，成功前每30分钟提醒"); return done(); }
  const r = await req("POST", "/activity/join", { activityType: "sign", channel: "mini", entrance: 1 }, data);
  if (r.err) { notify("南航签到失败", "请求失败", r.err + "，成功前每30分钟提醒"); return done(); }
  const d = (r.json && r.json.data) || {};
  const msg = d.result || (r.json && r.json.respMsg) || ("HTTP " + r.status);
  const now = new Date();
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, "0");
  const last = new Date(y, now.getMonth() + 1, 0).getDate();
  const cal = await req("GET", "/sign/getSignCalendarNew?startQueryDate=" + y + m + "01&endQueryDate=" + y + m + last, null, data);
  let days = "";
  if (cal.json && cal.json.data && cal.json.data.dateList) days = "本月已签 " + cal.json.data.dateList.length + " 天";
  const award = await req("GET", "/sign/getUserAwardContent", null, data);
  let lottery = 0;
  if (award.json && Array.isArray(award.json.data)) {
    lottery = award.json.data.filter((a) => a && a.awardType === "lotteryAward" && String(a.awardStatus || "").toLowerCase().includes("waitreceive")).length;
  }
  const calText = JSON.stringify((cal.json && cal.json.data && cal.json.data.dateList) || []);
  const todayCompact = todayStr().replace(/-/g, "");
  const success = /签到成功|已经签到|已签到/.test(msg) || calText.includes(todayCompact) || calText.includes(todayStr());
  console.log("南航签到: " + msg + " " + days + (lottery ? " 有抽奖机会" : ""));
  if (success) {
    $persistentStore.write(todayStr(), SUCCESS_KEY);
    notify("南航签到", msg, days);
  } else if (!retried && /登录|失效|未登录|401|session|token/i.test(msg + " " + r.status)) {
    // 像伊利那样：失效时重读本机最新 Cookie（刚打开过小程序会被插件刷新），变了就重试一次
    let fresh = null;
    try { fresh = JSON.parse($persistentStore.read(KEY) || "null"); } catch (e) {}
    if (fresh && fresh.cookie && fresh.cookie !== data.cookie) { console.log("南航签到: Cookie 已刷新，重试"); return run(true); }
    notify("南航签到失败", msg, (days ? days + "；" : "") + "成功前每30分钟提醒，打开南航小程序签到页可刷新 Cookie");
  }
  if (lottery) notify("南航抽奖", "有抽奖机会", "打开南航小程序签到页抽奖，需手动过滑块");
  done();
}

if (typeof $request !== "undefined" && $request && $request.url && $request.url.includes("wxapi.csair.com/")) {
  saveFromRequest();
} else {
  run();
}
