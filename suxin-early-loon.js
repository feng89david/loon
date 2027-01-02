// 苏新消费提前进活动页提链接（Loon 重写脚本 v5）
// 原理：开抢前首页 banner 接口里活动那条没有 pageDictionary 跳转路径，所以点不动。
// 1. banner 接口触发时，先用当前请求的登录头主动查活动列表接口拿活动 ID 存本地；
// 2. 给没跳转路径的苏BA/发票 banner 补上 pageDictionary.path，banner 就能点，
//    提前进详情页，再点右上角 ··· 复制链接。
// 只提链接：不传发票、不领券。手动运行：查看本地已存的活动 ID。
const KEY = "suxin_early_data";
const DETAIL = "/subPackages/lottery/pages/activity/activityDetail/activityDetail?id=";
const BASE = "https://benefits.chinaums.com/benefits/web-sx/";

function load() {
  try { return JSON.parse($persistentStore.read(KEY) || "{}"); } catch (e) { return {}; }
}
function save(d) { $persistentStore.write(JSON.stringify(d), KEY); }
function notify(t, s, b) { $notification.post(t, s || "", b || ""); }

function collect(obj, out) {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) { obj.forEach((x) => collect(x, out)); return; }
  const nm = obj.name || obj.activityName || obj.title || obj.giftpackName || "";
  // 苏BA活动条目里 id 才是详情页ID，activityId 是另一个ID，不能混
  const id = (/超有精彩|苏BA/.test(nm) || obj.giftpackId) && obj.id ? obj.id : (obj.activityId || obj.id);
  if (id && obj.startTime && String(id).length >= 15) {
    out.push({
      id: String(id),
      name: nm,
      startTime: Number(obj.startTime) || 0,
      activityType: obj.activityType,
      icon: obj.icon || obj.bannerImg || "",
    });
  }
  Object.keys(obj).forEach((k) => collect(obj[k], out));
}

function fmt(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const p = (n) => (n < 10 ? "0" + n : "" + n);
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}

function mergeCandidates(cands) {
  const data = load();
  const map = {};
  (data.candidates || []).concat(cands).forEach((c) => { map[c.id] = c; });
  data.candidates = Object.values(map).sort((a, b) => a.startTime - b.startTime);
  save(data);
  return data.candidates;
}

function pickCandidate(cands) {
  const now = Date.now();
  const future = (cands || []).filter((c) => c.startTime > now);
  return future[0] || (cands || [])[(cands || []).length - 1] || null;
}

function injectBanner(json, pick) {
  let changed = 0;
  if (!pick || !json.bannerList) return 0;
  let hasPath = false;
  Object.keys(json.bannerList).forEach((type) => {
    (json.bannerList[type] || []).forEach((b) => {
      if (b.pageDictionary && String(b.pageDictionary.path || "").indexOf(pick.id) >= 0) hasPath = true;
      const name = b.bannerName || "";
      if (!b.pageDictionary && (/苏BA/.test(name) || /发票/.test(name))) {
        b.pageDictionary = {
          pageName: name,
          path: DETAIL + pick.id,
          pageType: "0",
          limit: 0,
          id: pick.id,
          isDelete: 0,
          jumpMode: "0",
          pageSource: "0",
          page: 0,
        };
        b.pageId = pick.id;
        changed++;
      }
    });
  });
  // 运营还没挂banner时，自己往首页banner里塞一条可点的，照样提前进
  if (!changed && !hasPath && pick.startTime > Date.now()) {
    const types = Object.keys(json.bannerList);
    const type = types.indexOf("wx2") >= 0 ? "wx2" : types[0];
    if (type && Array.isArray(json.bannerList[type])) {
      json.bannerList[type].unshift({
        type,
        limit: 0,
        id: pick.id,
        bannerImg: pick.icon || "",
        bannerName: "提前进：" + (pick.name || "苏BA活动"),
        sequence: 0,
        bannerLink: "",
        pageId: pick.id,
        pageDictionary: {
          pageName: pick.name || "苏BA活动",
          path: DETAIL + pick.id,
          pageType: "0",
          limit: 0,
          id: pick.id,
          isDelete: 0,
          jumpMode: "0",
          pageSource: "0",
          page: 0,
        },
        bankCode: "ALL",
        isDelete: 0,
        page: 0,
        status: 0,
      });
      changed++;
      console.log("suxin fake banner added id=" + pick.id);
    }
  }
  return changed;
}

function fetchList(headers, cb) {
  const urls = [
    BASE + "suxinActivity/list?deptId=&originType=WXMINIAPP&page=1&limit=20&name=",
    BASE + "suxinActivity/getListByTag?deptId=&originType=WXMINIAPP&page=1&limit=20&name=&showPlace=1&cityCode=3200",
  ];
  let idx = 0;
  const all = [];
  const next = () => {
    if (idx >= urls.length) { cb(all); return; }
    const url = urls[idx++];
    $httpClient.get({ url, headers }, (err, resp, data) => {
      try {
        if (!err && data) {
          const json = JSON.parse(data);
          const cands = [];
          collect(json, cands);
          console.log("suxin list " + url.split("?")[0] + " code=" + json.code + " cands=" + cands.length);
          const raw = [];
          (function walk(o) {
            if (!o || typeof o !== "object") return;
            if (Array.isArray(o)) { o.forEach(walk); return; }
            const nm = o.name || o.activityName || o.title || "";
            if (/超有精彩|苏BA/.test(nm)) raw.push(o);
            Object.keys(o).forEach((k) => walk(o[k]));
          })(json);
          if (raw.length) {
            const d = load();
            d.debugRaw = raw.slice(0, 4);
            save(d);
          }
          all.push.apply(all, cands);
        } else {
          console.log("suxin list err " + err);
        }
      } catch (e) { console.log("suxin list parse err " + e); }
      next();
    });
  };
  next();
}

if (typeof $response !== "undefined" && $response && $response.body) {
  const url = ($request && $request.url) || "";
  let body = $response.body;
  let json = null;
  try { json = JSON.parse(body); } catch (e) {}
  if (!json) {
    $done({ body });
  } else if (/suxinActivity\/(list|getListByTag)/.test(url)) {
    const cands = [];
    collect(json, cands);
    if (cands.length) {
      const pick = pickCandidate(mergeCandidates(cands));
      notify("苏新消费活动ID已存", pick.name || "", "ID " + pick.id + " 开始 " + fmt(pick.startTime) + "，回首页点banner即可提前进");
    }
    $done({ body });
  } else if (/newBanner\/list4AllBanner/.test(url)) {
    const headers = ($request && $request.headers) || {};
    fetchList(headers, (cands) => {
      let pick = null;
      if (cands.length) pick = pickCandidate(mergeCandidates(cands));
      if (!pick) pick = pickCandidate(load().candidates || []);
      const suxin = (load().candidates || []).filter((c) => /超有精彩|苏BA/.test(c.name || ""));
      const futureSuxin = suxin.filter((c) => c.startTime > Date.now());
      // 同场有南京/连云港两条，banner 默认挂的是南京那条，优先南京
      const prefer = (arr) => arr.filter((c) => /南京/.test(c.name || ""))[0] || arr[0];
      const spick = prefer(futureSuxin) || prefer(suxin.slice().reverse()) || pick;
      const finish = (detailId) => {
        let changed = 0;
        if (spick) changed = injectBanner(json, { id: detailId || spick.id, name: spick.name, startTime: spick.startTime, icon: spick.icon });
        if (changed) body = JSON.stringify(json);
        const d = load();
        const lastNote = d.lastNote || 0;
        if (Date.now() - lastNote > 60000) {
          d.lastNote = Date.now(); save(d);
          if (changed) {
            notify("苏新消费banner已补跳转", spick.name || "", "开始 " + fmt(spick.startTime) + "，点活动banner提前进详情页，再复制链接");
          } else if (spick) {
            notify("苏新消费脚本已触发", spick.name || "", (futureSuxin.length ? "下一场 " + fmt(spick.startTime) : "列表里还没有下一场，最新一场 " + fmt(spick.startTime)) + "，banner已有跳转可直接点进复制链接");
          } else {
            notify("苏新消费脚本已触发", "", "活动列表没查到苏BA活动");
          }
        }
        $done({ body });
      };
      if (spick) {
        $httpClient.get({ url: BASE + "suxinActivity/info?deptId=&originType=WXMINIAPP&id=" + spick.id, headers }, (err, resp, data) => {
          let detailId = null;
          try {
            const j = JSON.parse(data || "{}");
            const sa = j.suxinActivity || {};
            const d = load();
            d.debugInfo = { queryId: spick.id, code: j.code, msg: j.msg, id: sa.id, activityId: sa.activityId, name: sa.name, startTime: sa.startTime, giftpackId: sa.giftpackId };
            save(d);
            if (sa.id) detailId = String(sa.id);
            console.log("suxin info by listId code=" + j.code + " detailId=" + detailId);
          } catch (e) { console.log("suxin info err " + e); }
          finish(detailId);
        });
      } else {
        finish(null);
      }
    });
  } else {
    $done({ body });
  }
} else {
  const cands = load().candidates || [];
  if (!cands.length) {
    notify("苏新消费", "", "本地还没存到活动ID，先打开小程序首页让脚本抓一次");
  } else {
    const lines = cands.map((c) => (c.name || "活动") + " " + fmt(c.startTime) + " ID " + c.id);
    notify("苏新消费已存活动", "", lines.join("\n"));
    console.log(lines.join("\n"));
  }
  $done();
}
