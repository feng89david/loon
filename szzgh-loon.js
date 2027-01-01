// 深圳工会深工能量树（Loon 版 v2，V2 已解密）
// 类型：双模式。抓取插件（szzgh-ck.lpx，含 MITM lsapp.szzgh.org）只抓 token；
// 定时任务每次先调 reKey 拿 secretKey/iv，现算 apiId=V2:AES-CBC(sig00x)，不用手动刷新。
// 明文映射（小程序代码）：101登录sig001 102生日sig002 103入会sig003 104阅读sig004
// 105视频sig005 106分享sig006 108音频sig007。加密：AES-CBC/Pkcs7，key/iv 为 UTF-8 字符串，
// 输出 "V2:"+Base64(iv字节||密文)。依据 2026-12-24 小程序 431 包 utils/util.js。

// AES-CBC 加密（纯 JS，支持 128/192/256 位 key），输出 V2:Base64(iv||密文)
// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"深工能量树",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

var SZ_SBOX = null;
function szInitSbox() {
  if (SZ_SBOX) return;
  var p = 1, q = 1, sbox = new Array(256);
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
    q ^= q & 0x80 ? 0x09 : 0;
    var x = q, s = q;
    for (var i = 0; i < 4; i++) { x = ((x << 1) | (x >> 7)) & 0xff; s ^= x; }
    sbox[p] = (s ^ 0x63) & 0xff;
  } while (p !== 1);
  sbox[0] = 0x63;
  SZ_SBOX = sbox;
}
function szUtf8(str) {
  var out = [];
  var enc = unescape(encodeURIComponent(str));
  for (var i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i) & 0xff);
  return out;
}
function szAesEncryptBlock(input, roundKeys, rounds) {
  var s = input.slice();
  function addRound(r) { for (var i = 0; i < 16; i++) s[i] ^= roundKeys[r * 16 + i]; }
  function xtime(a) { return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff; }
  addRound(0);
  for (var round = 1; round <= rounds; round++) {
    for (var i = 0; i < 16; i++) s[i] = SZ_SBOX[s[i]];
    var t = s.slice();
    // ShiftRows（列优先布局 s[col*4+row]）
    for (var row = 0; row < 4; row++)
      for (var col = 0; col < 4; col++)
        s[col * 4 + row] = t[((col + row) % 4) * 4 + row];
    if (round < rounds) {
      for (var c = 0; c < 4; c++) {
        var a0 = s[c * 4], a1 = s[c * 4 + 1], a2 = s[c * 4 + 2], a3 = s[c * 4 + 3];
        s[c * 4]     = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
        s[c * 4 + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
        s[c * 4 + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
        s[c * 4 + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
      }
    }
    addRound(round);
  }
  return s;
}
function szAesKeyExpand(key) {
  szInitSbox();
  var Nk = key.length / 4, rounds = Nk + 6;
  var w = key.slice();
  var rcon = 1;
  for (var i = Nk; i < 4 * (rounds + 1); i++) {
    var temp = w.slice((i - 1) * 4, i * 4);
    if (i % Nk === 0) {
      temp = [SZ_SBOX[temp[1]] ^ rcon, SZ_SBOX[temp[2]], SZ_SBOX[temp[3]], SZ_SBOX[temp[0]]];
      rcon = ((rcon << 1) ^ (rcon & 0x80 ? 0x1b : 0)) & 0xff;
    } else if (Nk > 6 && i % Nk === 4) {
      temp = temp.map(function (b) { return SZ_SBOX[b]; });
    }
    for (var j = 0; j < 4; j++) w.push(w[(i - Nk) * 4 + j] ^ temp[j]);
  }
  return { roundKeys: w, rounds: rounds };
}
function szBase64(bytes) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b0 >> 2] + chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? chars[b2 & 63] : "=";
  }
  return out;
}
function szEncryptV2(plain, keyStr, ivStr) {
  var key = szUtf8(keyStr), iv = szUtf8(ivStr);
  var data = szUtf8(plain);
  var pad = 16 - (data.length % 16);
  for (var i = 0; i < pad; i++) data.push(pad);
  var expanded = szAesKeyExpand(key);
  var prev = iv.slice(), out = iv.slice();
  for (var off = 0; off < data.length; off += 16) {
    var block = [];
    for (var j = 0; j < 16; j++) block.push(data[off + j] ^ prev[j]);
    var enc = szAesEncryptBlock(block, expanded.roundKeys, expanded.rounds);
    out = out.concat(enc);
    prev = enc;
  }
  return "V2:" + szBase64(out);
}

var SZ_STORE = "szzgh_data";
var SZ_BASE = "https://lsapp.szzgh.org:99";
var SZ_CATEGORY = "4BDD2459CFDE48C99C376EDA440AAEB4"; // 学习成长
var SZ_CATEGORY_UNION = "25C7C16BAE7D430E95F75C268BD6DBDB"; // 了解工会
// 了解工会浏览任务 apiId 明文（拼音首字母+01，疗休养/困难帮扶/深工守护/法律法规为代码包实证）
var SZ_BROWSE_CODES = {
  "技能竞赛": ["js01", "jn01", "jnjs", "jingsai", "skill01", "competition01", "jsjs01"],
  "互助保障": ["hzbz01", "hz01"],
  "阵地活动": ["zhd01", "zdhd", "huodong01", "position01", "zdh01", "activity01"],
  "深工学堂": ["sgxt01"],
  "工匠云课堂": ["gjykt01", "gj01"],
  "疗休养基地": ["lxy01"],
  "困难帮扶": ["knbf01"],
  "深工守护": ["sgsh01"],
  "法律法规": ["flfw01"]
};
var SZ_COLUMNS = {
  article: "2C7504ADD2DF4503B07CB40EBC24C7AF",
  video: "D8C9821B50C54E7FA052AAA21EBBB301",
  audio: "73EAC971970C40BA940380DEDA8971A1"
};
var SZ_SIG = { 101: "sig001", 103: "sig003", 104: "sig004", 105: "sig005", 106: "sig006", 108: "sig007" };
var SZ_TYPES = { "阅读文章": 104, "观看视频": 105, "分享文章": 106, "收听音频": 108 };

function szNotify(sub, body) { try { $notification.post("深工能量树", sub || "", body || ""); } catch (e) {} }
function szLog(m) { console.log("[深工能量树] " + m); }
function szSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function szLoad() { try { return JSON.parse($persistentStore.read(SZ_STORE) || "{}") || {}; } catch (e) { return {}; } }
function szSave(st) { try { $persistentStore.write(JSON.stringify(st), SZ_STORE); } catch (e) {} }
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
  var token = szHeader($request.headers, "token");
  var changed = token && token !== st.token;
  if (token) st.token = token;
  var ua = szHeader($request.headers, "User-Agent");
  if (ua) st.ua = ua;
  st.at = Date.now();
  szSave(st);
  var now = Date.now();
  if (changed && (!st.notifiedAt || now - st.notifiedAt > 3600000)) {
    st.notifiedAt = now; szSave(st);
    szNotify("CK 已更新", "token 已保存，apiId 定时现算不用手动刷新");
  }
}

function szReq(st, method, path, body, isJson) {
  return new Promise(function (resolve, reject) {
    var opts = {
      url: SZ_BASE + path,
      headers: {
        "token": st.token,
        "content-type": isJson ? "application/json" : "application/x-www-form-urlencoded",
        "User-Agent": st.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81",
        "Referer": "https://servicewechat.com/wxb7a23c5650537af6/431/page-frame.html"
      },
      body: body || ""
    };
    var cb = function (err, resp, data) {
      if (err) { reject(new Error(String(err))); return; }
      var json = null;
      try { json = JSON.parse(data || ""); } catch (e) {}
      resolve({ status: resp ? resp.status : 0, json: json });
    };
    if (method === "GET") $httpClient.get(opts, cb); else $httpClient.post(opts, cb);
  });
}

async function szListIds(st, column) {
  var res = await szReq(st, "POST", "/api/ebs/ebs/operationNewsInfo/queryShowPageList",
    JSON.stringify({ titles: "", pkOperationColumn: column, page: 1, limit: 10 }), true);
  var list = res.json && res.json.data && res.json.data.list;
  return list ? list.map(function (x) { return x.pkOperationNewsInfo; }).filter(Boolean) : [];
}

async function szTask() {
  var st = szLoad();
  if (!st.token) { szNotify("尚未获取 CK", "请打开微信深i工小程序进深工能量树一次"); return; }
  // 每次现拿密钥
  var keyRes = await szReq(st, "POST", "/api/ebs/member/encryption/reKey", "", false);
  var kd = keyRes.json && (keyRes.json.data || keyRes.json);
  var secretKey = kd && kd.secretKey, iv = kd && kd.iv;
  if (!secretKey || !iv) {
    szNotify("拿密钥失败，CK 可能已失效", (keyRes.json && keyRes.json.msg) || ("HTTP " + keyRes.status));
    return;
  }
  function apiId(type) { return szEncryptV2(SZ_SIG[type], secretKey, iv); }
  async function complete(type, pk) {
    var body = { apiId: apiId(type), buryingPointType: type, systemType: 0 };
    if (pk) body.pkRelevance = pk;
    var res = await szReq(st, "POST", "/api/ebs/point/pointTask/completePointTask", JSON.stringify(body), true);
    return res.json || { code: -1, msg: "HTTP " + res.status };
  }
  var lines = [];
  // 登录 101 / 入会 103（已完成会返回任务已完成，不重复加分）
  for (var extra of [101, 103]) {
    var er = await complete(extra, null);
    szLog(extra + " 结果 code=" + er.code + " " + (er.data || er.msg || ""));
    if (String(er.code) === "0") lines.push((extra === 101 ? "登录" : "入会") + " " + (er.data || "成功"));
    await szSleep(5000 + Math.floor(Math.random() * 1000));
  }
  var balRes = await szReq(st, "POST", "/api/ebs/point/memberPoint/getUserPoint", "", false);
  var balance = balRes.json && balRes.json.data;
  var listRes = await szReq(st, "POST", "/api/ebs/point/energytree/userTaskListByCategory?typeId=" + SZ_CATEGORY, "", false);
  var tasks = listRes.json && listRes.json.data;
  if (!tasks) { szNotify("任务列表失败", (listRes.json && listRes.json.msg) || ("HTTP " + listRes.status)); return; }
  var order = ["阅读文章", "分享文章", "观看视频", "收听音频"];
  var articles = null, videos = null, audios = null;
  for (var name of order) {
    var task = null;
    for (var t of tasks) if (t.name === name) task = t;
    if (!task) continue;
    if (task.isTaskComplete || task.point >= task.taskPointTotal) {
      szLog(name + " 已完成 " + task.point + "/" + task.taskPointTotal);
      lines.push(name + " 已完成 " + task.point + "/" + task.taskPointTotal);
      continue;
    }
    var type = SZ_TYPES[name];
    var single = name === "收听音频" ? 20 : 10;
    var count = Math.ceil((task.taskPointTotal - task.point) / single);
    var ids;
    if (name === "阅读文章" || name === "分享文章") {
      if (!articles) articles = await szListIds(st, SZ_COLUMNS.article);
      ids = articles;
    } else if (name === "观看视频") {
      if (!videos) videos = await szListIds(st, SZ_COLUMNS.video);
      ids = videos;
    } else {
      if (!audios) audios = await szListIds(st, SZ_COLUMNS.audio);
      ids = audios;
    }
    var done = 0;
    for (var c = 0; c < count; c++) {
      var pk = ids[(c + (name === "分享文章" ? 3 : 0)) % Math.max(ids.length, 1)];
      if (!pk) break;
      await szReq(st, "GET", "/api/ebs/ebs/operationNewsInfo/info/" + pk, "", false);
      var wait = name === "收听音频" ? 15000 : name === "阅读文章" ? 12000 : name === "观看视频" ? 15000 : 3000;
      szLog(name + " 第" + (c + 1) + "次，等待 " + Math.round(wait / 1000) + " 秒");
      await szSleep(wait);
      var r = await complete(type, pk);
      szLog(name + " 结果 code=" + r.code + " " + (r.data || r.msg || ""));
      if (String(r.code) === "0") done++;
      else if (String(r.code) === "202") { lines.push(name + " 已完成"); break; }
      else { lines.push(name + " 失败：" + (r.msg || r.code)); break; }
      await szSleep(5000 + Math.floor(Math.random() * 1000));
    }
    if (done) lines.push(name + " +" + done * single);
    await szSleep(5000 + Math.floor(Math.random() * 1000));
  }
  // 了解工会：浏览10秒各+10，type108，apiId 明文为拼音代码
  try {
    var unionRes = await szReq(st, "POST", "/api/ebs/point/energytree/userTaskListByCategory?typeId=" + SZ_CATEGORY_UNION, "", false);
    var unionTasks = unionRes.json && unionRes.json.data;
    if (unionTasks) {
      for (var ut of unionTasks) {
        if (ut.isTaskComplete || ut.point >= ut.taskPointTotal) {
          szLog(ut.name + " 已完成 " + ut.point + "/" + ut.taskPointTotal);
          lines.push(ut.name + " 已完成");
          continue;
        }
        var codes = SZ_BROWSE_CODES[ut.name];
        if (!codes) { lines.push(ut.name + " 未知代码，跳过"); continue; }
        await szSleep(12000);
        var uDone = false;
        for (var code of codes) {
          var body = { apiId: szEncryptV2(code, secretKey, iv), buryingPointType: 108, systemType: 0 };
          var ures = await szReq(st, "POST", "/api/ebs/point/pointTask/completePointTask", JSON.stringify(body), true);
          var ur = ures.json || { code: -1, msg: "HTTP " + ures.status };
          szLog(ut.name + " " + code + " 结果 code=" + ur.code + " " + (ur.data || ur.msg || ""));
          if (String(ur.code) === "0") { lines.push(ut.name + " +10"); uDone = true; break; }
          if (String(ur.code) === "202") { lines.push(ut.name + " 已完成"); uDone = true; break; }
        }
        if (!uDone) lines.push(ut.name + " 失败");
        await szSleep(5000 + Math.floor(Math.random() * 1000));
      }
    }
  } catch (e) { szLog("了解工会失败：" + String(e && e.message || e)); }
  var bal2 = await szReq(st, "POST", "/api/ebs/point/memberPoint/getUserPoint", "", false);
  var balance2 = bal2.json && bal2.json.data;
  szNotify("余额 " + (balance2 != null ? balance2 : balance), lines.join("\n"));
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
