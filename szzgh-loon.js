// 深圳工会深工能量树（Loon 版）
// 类型：双模式脚本。抓取插件（szzgh-ck.lpx，含 MITM lsapp.szzgh.org）抓 token 和
// 每次手动完成任务时的 apiId（V2 加密串，会过期）存本地；定时任务复用做学习成长四项：
// 阅读文章104 / 观看视频105 / 分享文章106 / 收听音频108。
// apiId 失效时通知进小程序手动各做一次刷新。依据 2026-12-24 Loon 抓包 179/180。

var SZ_STORE = "szzgh_data";
var SZ_BASE = "https://lsapp.szzgh.org:99";
var SZ_CATEGORY = "4BDD2459CFDE48C99C376EDA440AAEB4"; // 学习成长
var SZ_COLUMNS = {
  article: "2C7504ADD2DF4503B07CB40EBC24C7AF", // 工会动态
  video: "D8C9821B50C54E7FA052AAA21EBBB301",   // 视频专栏
  audio: "73EAC971970C40BA940380DEDA8971A1"    // 音频专栏
};
var SZ_TYPES = { "阅读文章": 104, "观看视频": 105, "分享文章": 106, "收听音频": 108 };

function szNotify(sub, body) {
  try { $notification.post("深工能量树", sub || "", body || ""); } catch (e) {}
}
function szLog(m) { console.log("[深工能量树] " + m); }
function szSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function szLoad() {
  try { return JSON.parse($persistentStore.read(SZ_STORE) || "{}") || {}; } catch (e) { return {}; }
}
function szSave(st) {
  try { $persistentStore.write(JSON.stringify(st), SZ_STORE); } catch (e) {}
}
function szHeader(headers, name) {
  if (!headers) return "";
  var lower = name.toLowerCase();
  for (var k in headers) if (String(k).toLowerCase() === lower) return headers[k] || "";
  return "";
}

function szCapture() {
  var url = ($request && $request.url) || "";
  if (url.indexOf("lsapp.szzgh.org") === -1) return;
  var st = szLoad();
  var changed = false;
  var token = szHeader($request.headers, "token");
  if (token && token !== st.token) { st.token = token; changed = true; }
  var ua = szHeader($request.headers, "User-Agent");
  if (ua) st.ua = ua;
  if (url.indexOf("completePointTask") !== -1 && $request.body) {
    try {
      var body = JSON.parse($request.body);
      if (body.apiId && body.buryingPointType) {
        st.apiIds = st.apiIds || {};
        if (st.apiIds[body.buryingPointType] !== body.apiId) {
          st.apiIds[body.buryingPointType] = body.apiId;
          changed = true;
          szLog("已更新 apiId 类型 " + body.buryingPointType);
        }
      }
    } catch (e) {}
  }
  st.at = Date.now();
  szSave(st);
  var now = Date.now();
  if (changed && (!st.notifiedAt || now - st.notifiedAt > 3600000)) {
    st.notifiedAt = now;
    szSave(st);
    var have = st.apiIds ? Object.keys(st.apiIds).sort().join("/") : "无";
    szNotify("CK/apiId 已更新", "已存类型：" + have + "（104阅读 105视频 106分享 108音频）");
  }
}

function szPost(st, path, body, isJson) {
  return new Promise(function (resolve, reject) {
    $httpClient.post({
      url: SZ_BASE + path,
      headers: {
        "token": st.token,
        "content-type": isJson ? "application/json" : "application/x-www-form-urlencoded",
        "User-Agent": st.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81",
        "Referer": "https://servicewechat.com/wxb7a23c5650537af6/431/page-frame.html"
      },
      body: body || ""
    }, function (err, resp, data) {
      if (err) { reject(new Error(String(err))); return; }
      var json = null;
      try { json = JSON.parse(data || ""); } catch (e) {}
      resolve({ status: resp ? resp.status : 0, json: json });
    });
  });
}
function szGet(st, path) {
  return new Promise(function (resolve, reject) {
    $httpClient.get({
      url: SZ_BASE + path,
      headers: {
        "token": st.token,
        "content-type": "application/x-www-form-urlencoded",
        "User-Agent": st.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81",
        "Referer": "https://servicewechat.com/wxb7a23c5650537af6/431/page-frame.html"
      }
    }, function (err, resp, data) {
      if (err) { reject(new Error(String(err))); return; }
      var json = null;
      try { json = JSON.parse(data || ""); } catch (e) {}
      resolve({ status: resp ? resp.status : 0, json: json });
    });
  });
}

async function szListIds(st, column, limit) {
  var res = await szPost(st, "/api/ebs/ebs/operationNewsInfo/queryShowPageList",
    JSON.stringify({ titles: "", pkOperationColumn: column, page: 1, limit: limit || 10 }), true);
  var list = res.json && res.json.data && res.json.data.list;
  if (!list) return [];
  return list.map(function (x) { return x.pkOperationNewsInfo; }).filter(Boolean);
}
async function szComplete(st, type, pkRelevance) {
  var body = { apiId: st.apiIds[type], buryingPointType: type, systemType: 0 };
  if (pkRelevance) body.pkRelevance = pkRelevance;
  var res = await szPost(st, "/api/ebs/point/pointTask/completePointTask", JSON.stringify(body), true);
  return res.json || { code: -1, msg: "HTTP " + res.status };
}

async function szTask() {
  var st = szLoad();
  if (!st.token) {
    szNotify("尚未获取 CK", "请打开微信深i工小程序进深工能量树一次");
    return;
  }
  st.apiIds = st.apiIds || {};
  var balRes = await szPost(st, "/api/ebs/point/memberPoint/getUserPoint", "", false);
  var balance = balRes.json && balRes.json.data;
  var listRes = await szPost(st, "/api/ebs/point/energytree/userTaskListByCategory?typeId=" + SZ_CATEGORY, "", false);
  var tasks = listRes.json && listRes.json.data;
  if (!tasks) {
    szNotify("任务列表失败，CK 可能已失效", (listRes.json && listRes.json.msg) || ("HTTP " + listRes.status));
    return;
  }
  var lines = [];
  var needRefresh = [];
  // 先做阅读/分享/视频，最后音频（要等5分钟一段）
  var order = ["阅读文章", "分享文章", "观看视频", "收听音频"];
  var articles = null, videos = null, audios = null;
  for (var oi = 0; oi < order.length; oi++) {
    var name = order[oi];
    var task = null;
    for (var i = 0; i < tasks.length; i++) if (tasks[i].name === name) task = tasks[i];
    if (!task) continue;
    if (task.isTaskComplete || task.point >= task.taskPointTotal) {
      lines.push(name + " 已满 " + task.point + "/" + task.taskPointTotal);
      continue;
    }
    var type = SZ_TYPES[name];
    if (!st.apiIds[type]) {
      needRefresh.push(name);
      lines.push(name + " 缺 apiId，跳过");
      continue;
    }
    var single = name === "收听音频" ? 20 : 10;
    var count = Math.ceil((task.taskPointTotal - task.point) / single);
    var ids = [];
    if (name === "阅读文章" || name === "分享文章") {
      if (!articles) articles = await szListIds(st, SZ_COLUMNS.article, 10);
      ids = articles;
    } else if (name === "观看视频") {
      if (!videos) videos = await szListIds(st, SZ_COLUMNS.video, 10);
      ids = videos;
    } else {
      if (!audios) audios = await szListIds(st, SZ_COLUMNS.audio, 10);
      ids = audios;
    }
    var done = 0;
    for (var c = 0; c < count; c++) {
      var pk = ids[(c + (name === "分享文章" ? 3 : 0)) % Math.max(ids.length, 1)];
      if (!pk) break;
      await szGet(st, "/api/ebs/ebs/operationNewsInfo/info/" + pk);
      var wait = name === "收听音频" ? 310000 : name === "阅读文章" ? 12000 : name === "观看视频" ? 15000 : 3000;
      szLog(name + " 第" + (c + 1) + "次，等待 " + Math.round(wait / 1000) + " 秒");
      await szSleep(wait);
      var r = await szComplete(st, type, pk);
      szLog(name + " 结果 code=" + r.code + " " + (r.data || r.msg || ""));
      if (String(r.code) === "0") done++;
      else if (String(r.code) === "202") { lines.push(name + " 已完成"); break; }
      else {
        lines.push(name + " 失败：" + (r.msg || r.code));
        if (String(r.code) === "201") needRefresh.push(name);
        break;
      }
      await szSleep(2000 + Math.floor(Math.random() * 2000));
    }
    if (done) lines.push(name + " +" + done * single);
  }
  var bal2 = await szPost(st, "/api/ebs/point/memberPoint/getUserPoint", "", false);
  var balance2 = bal2.json && bal2.json.data;
  var title = "余额 " + (balance2 != null ? balance2 : balance);
  if (needRefresh.length) {
    szNotify(title + "，apiId 需刷新", lines.join("\n") + "\n请进小程序手动完成：" + needRefresh.join("、"));
  } else {
    szNotify(title, lines.join("\n"));
  }
}

if (typeof $request !== "undefined" && $request && $request.url) {
  try { szCapture(); } catch (e) { szLog("抓取失败：" + String(e && e.message || e)); }
  $done({});
} else {
  szTask().catch(function (err) {
    var msg = String(err && err.message || err);
    szLog("任务失败：" + msg);
    szNotify("任务失败", msg.slice(0, 160));
  }).then(function () { $done(); }, function () { $done(); });
}
