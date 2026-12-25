//2026.4.8

/*
@Name：NS论坛签到
@Author：怎么肥事
1️⃣使用方法：点击个人头像进入信息页面获取
[rewrite_local]
^https:\/\/www\.nodeseek\.com\/api\/account\/getInfo\/\d+\?readme=1$ url script-request-header https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/Nodeseek_NsCheckin.js

[task_local]
1 0 * * * https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/Nodeseek_NsCheckin.js, tag=NS🍗签到, img-url=https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/author/ZenMoFeiShi.png, enabled=true
[MITM]
hostname = www.nodeseek.com

*/

// Loon 版：$persistentStore / $notification.post / $httpClient
// 来源：ZenmoFeiShi/Qx 的 Nodeseek_NsCheckin.js，2026-12-25 同步转换

function loonFetch(opts) {
    return new Promise((resolve, reject) => {
        const method = String((opts && opts.method) || "GET").toLowerCase();
        const fn = method === "post" ? $httpClient.post : $httpClient.get;
        fn.call($httpClient, opts, (err, response, data) => {
            if (err) { reject(new Error(String(err))); return; }
            resolve({ statusCode: response && response.status, headers: (response && response.headers) || {}, body: data || "" });
        });
    });
}

const NS_HEADER_KEY = "NS_NodeseekHeaders";
// Loon 定时/手动运行时 $request 可能是空对象，必须靠真实 URL 区分抓取与签到
const isGetHeader =
  typeof $request !== "undefined" &&
  !!$request &&
  /nodeseek\.com\/api\/account\/getInfo\//.test($request.url || "");


function refreshCookieFromResponse(resp, saved) {
  try {
    const h = (resp && resp.headers) || {};
    const sc = h["Set-Cookie"] || h["set-cookie"];
    if (!sc) return false;
    const list = Array.isArray(sc) ? sc : [sc];
    const jar = {};
    String(saved["Cookie"] || "").split(";").forEach(kv => { const i = kv.indexOf("="); if (i > 0) jar[kv.slice(0,i).trim()] = kv.slice(i+1).trim(); });
    let changed = false;
    list.forEach(c => { const first = String(c).split(";")[0]; const i = first.indexOf("="); if (i > 0) { jar[first.slice(0,i).trim()] = first.slice(i+1).trim(); changed = true; } });
    if (!changed) return false;
    saved["Cookie"] = Object.keys(jar).map(k => k + "=" + jar[k]).join("; ");
    $persistentStore.write(JSON.stringify(saved), NS_HEADER_KEY);
    console.log("[NS] cookie auto-refreshed from Set-Cookie");
    return true;
  } catch (e) { return false; }
}

const NEED_KEYS = [
  "Connection",
  "Accept-Encoding",
  "Priority",
  "Content-Type",
  "Origin",
  "refract-sign",
  "User-Agent",
  "refract-key",
  "Sec-Fetch-Mode",
  "Cookie",
  "Host",
  "Referer",
  "Accept-Language",
  "Accept",
];

function pickNeedHeaders(src = {}) {
  const dst = {};
  const get = (name) =>
    src[name] ??
    src[name.toLowerCase()] ??
    src[name.toUpperCase()];
  for (const k of NEED_KEYS) {
    const v = get(k);
    if (v !== undefined) dst[k] = v;
  }
  return dst;
}

if (isGetHeader) {
  const allHeaders = $request.headers || {};
  const picked = pickNeedHeaders(allHeaders);

  if (!picked || Object.keys(picked).length === 0) {
    console.log("[NS] picked headers empty");
    $notification.post("NS Headers 获取失败", "", "未获取到指定请求头，请重新再试一次。");
    $done({});
  } else {
    const ok = $persistentStore.write(JSON.stringify(picked), NS_HEADER_KEY);
    console.log("[NS] saved picked headers, count:", Object.keys(picked).length);
    if (ok) {
      $notification.post("NS Headers 获取成功", "", "指定请求头已持久化保存。");
    } else {
      $notification.post("NS Headers 保存失败", "", "写入持久化存储失败，请检查配置。");
    }
    $done({});
  }
} else {
  runCheckin();
}

function runCheckin() {
  // 🔹 读取已保存指定 headers，重放签到请求：https://www.nodeseek.com/api/attendance?random=true
  const raw = $persistentStore.read(NS_HEADER_KEY);
  if (!raw) {
    $notification.post("NS签到结果", "无法签到", "本地没有已保存的请求头，请先抓包访问一次 个人页面。");
    $done();
    return;
  }

  let savedHeaders = {};
  try {
    savedHeaders = JSON.parse(raw) || {};
  } catch (e) {
    console.log("[NS] parse saved headers failed:", e);
    $notification.post("NS签到结果", "无法签到", "本地保存的请求头数据损坏，请重新访问一次个人页面。");
    $done();
    return;
  }

  const url = `https://www.nodeseek.com/api/attendance?random=true`;
  const method = `POST`;

  const headers = {
    Connection: savedHeaders["Connection"] || `keep-alive`,
    "Accept-Encoding":
      savedHeaders["Accept-Encoding"] || `gzip, deflate, br`,
    Priority: savedHeaders["Priority"] || `u=3, i`,
    "Content-Type":
      savedHeaders["Content-Type"] || `text/plain;charset=UTF-8`,
    Origin: savedHeaders["Origin"] || `https://www.nodeseek.com`,
    "refract-sign": savedHeaders["refract-sign"] || ``,
    "User-Agent":
      savedHeaders["User-Agent"] ||
      `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7.2 Mobile/15E148 Safari/604.1`,
    "refract-key": savedHeaders["refract-key"] || ``,
    "Sec-Fetch-Mode": savedHeaders["Sec-Fetch-Mode"] || `cors`,
    Cookie: savedHeaders["Cookie"] || ``,
    Host: savedHeaders["Host"] || `www.nodeseek.com`,
    Referer:
      savedHeaders["Referer"] ||
      `https://www.nodeseek.com/sw.js?v=0.3.33`,
    "Accept-Language":
      savedHeaders["Accept-Language"] || `zh-CN,zh-Hans;q=0.9`,
    Accept: savedHeaders["Accept"] || `*/*`,
  };

  const body = ``;

  const myRequest = {
    url: url,
    method: method,
    headers: headers,
    body: body,
  };

  loonFetch(myRequest).then(
    (resp) => { refreshCookieFromResponse(resp, savedHeaders);
      const status = resp.statusCode;
      const body = resp.body || "";

      let msg = "";
      try {
        const obj = JSON.parse(body);
        msg = obj?.message ? String(obj.message) : "";
        console.log(`[NS签到] parsed message: ${msg || "(empty)"}`);
      } catch (e) {
        console.log(`[NS签到] JSON parse failed: ${e}`);
      }

      if (status === 403) {
        const content = `暂时被风控，稍后再试\n${
          msg ? `内容：${msg}` : `响应体：${body}`
        }`;
        console.log(`[NS签到] notify(403): ${content}`);
        $notification.post("NS签到结果", "403 风控", content);
      } else if (status === 500) {
        const content = msg || body || "服务器错误(500)，无返回内容";
        console.log(`[NS签到] notify(500): ${content}`);
        $notification.post("NS签到结果", "500 服务器错误", content);
      } else if (status >= 200 && status < 300) {
        const content = msg || "NS签到成功，但未返回 message";
        console.log(`[NS签到] notify(success): ${content}`);
        $notification.post("NS签到结果", "签到成功", content);
      } else {
        const content = msg || body || `请求失败，status=${status}`;
        console.log(`[NS签到] notify(other): ${content}`);
        $notification.post("NS签到结果", `请求异常 ${status}`, content);
      }

      $done();
    },
    (reason) => {
      const err = reason?.error ? String(reason.error) : String(reason || "");
      console.log(`[NS签到] request error: ${err}`);
      $notification.post("NS签到结果", "请求错误", err);
      $done();
    }
  );
}
