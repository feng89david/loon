// [运行记录] 每次通知同时写入本机运行记录，供完成情况空间读取
(function(){try{var _orig=$notification.post.bind($notification);$notification.post=function(t,s,b){try{var k="loon_run_records",arr=[];try{arr=JSON.parse($persistentStore.read(k)||"[]");}catch(e){}arr.push({script:"南方电网签到",time:Date.now(),title:String(t||""),subtitle:String(s||""),body:String(b||"").slice(0,500)});if(arr.length>300)arr=arr.slice(-300);$persistentStore.write(JSON.stringify(arr),k);}catch(e){}return _orig(t,s,b);};}catch(e){}})();

/**
 * csg-sign.js
 * 南方电网（95598 / 南网在线）签到：Loon 抓取 + 定时签到。
 *
 * 接口：
 * - POST https://95598.csg.cn/mp/w2/szfw-points-txhsj/taskInfo/taskSignList   查询签到状态
 * - POST https://95598.csg.cn/mp/w2/szfw-points-txhsj/taskInfo/signOperate    执行签到
 * - POST https://95598.csg.cn/mp/ucs/ma/zt/AccountManageApi/getUserPoints     查询积分余额
 * 鉴权：请求头 x-auth-token。响应 sta=="00" 成功，sta=="04" 登录失效。
 *
 * 装法：
 * 1) 抓取（rewrite，文件放 Loon 本地 JS 文件）：
 *    [Script]
 *    http-request ^https:\/\/95598\.csg\.cn\/ script-path=csg-sign.js, tag=南网token抓取
 *    [MITM]
 *    hostname = 95598.csg.cn
 *    然后打开南网在线 App 任意页面，通知「token 抓取成功」即可。
 * 2) 定时签到：JS 脚本 → + → 类型选定时，Cron 填 10 8 * * *，
 *    脚本位置选本地这个文件，标签填南方电网签到，超时 30。
 */

const STORE_KEY = "csg_sign_token";
const BASE = "https://95598.csg.cn";
const URL_TASK_SIGN_LIST = BASE + "/mp/w2/szfw-points-txhsj/taskInfo/taskSignList";
const URL_SIGN_OPERATE = BASE + "/mp/w2/szfw-points-txhsj/taskInfo/signOperate";
const URL_USER_POINTS = BASE + "/mp/ucs/ma/zt/AccountManageApi/getUserPoints";

function notify(title, subtitle, body) {
  $notification.post(title, subtitle || "", body || "");
}

// ---------- rewrite 模式：抓 x-auth-token ----------
if (typeof $request !== "undefined" && $request && $request.url && $request.url.indexOf("95598.csg.cn") !== -1) {
  const headers = $request.headers || {};
  let token = null;
  for (const k in headers) {
    if (k.toLowerCase() === "x-auth-token") {
      token = headers[k];
      break;
    }
  }
  if (token) {
    const old = $persistentStore.read(STORE_KEY);
    $persistentStore.write(token, STORE_KEY);
    if (!old) {
      notify("南方电网签到", "token 抓取成功", "已保存登录 token，可手动运行脚本测试签到。");
    } else if (old !== token) {
      console.log("南网 token 已更新");
    }
  }
  $done({});
} else {
  // ---------- 定时模式：签到 ----------
  main();
}

function post(url, token, bodyObj) {
  return new Promise((resolve, reject) => {
    $httpClient.post(
      {
        url: url,
        headers: {
          "Content-Type": "application/json",
          "x-auth-token": token,
          "need-crypto": "0",
          "isdev": "0"
        },
        body: JSON.stringify(bodyObj || {})
      },
      (error, response, data) => {
        if (error) return reject(new Error(String(error)));
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error("响应不是 JSON: " + String(data).slice(0, 120)));
        }
      }
    );
  });
}

async function main() {
  const token = $persistentStore.read(STORE_KEY);
  if (!token) {
    notify("南方电网签到", "未抓到 token", "请先装 rewrite 配置，打开南网在线 App 抓取一次。");
    return $done({});
  }

  try {
    // 1. 查询签到状态
    const list = await post(URL_TASK_SIGN_LIST, token, {});
    if (list.sta === "04") {
      notify("南方电网签到", "登录失效", "请打开南网在线 App 重新抓取 token。");
      return $done({});
    }
    if (list.sta !== "00" || !list.data) {
      notify("南方电网签到", "查询失败", "sta=" + list.sta + " " + (list.message || list.msg || ""));
      return $done({});
    }

    const d = list.data;
    const taskId = d.taskId;
    const singCount = Number(d.singCount || 0);

    if (String(d.taskFinishStatus) === "1") {
      // 已签到，顺带报余额
      const balance = await queryBalance(token);
      notify(
        "南方电网签到",
        "今日已签到",
        "本轮已签 " + singCount + " 天" + (balance != null ? "，当前积分 " + balance : "")
      );
      return $done({});
    }

    // 2. 计算本次应得积分：第 singCount+1 天，超过 7 回到第 1 天
    let daySn = singCount + 1;
    if (daySn > 7) daySn = 1;
    let thisGainPoints = null;
    const rules = d.taskRuleSignList || [];
    for (let i = 0; i < rules.length; i++) {
      if (Number(rules[i].signTimesSn) === daySn) {
        thisGainPoints = rules[i].signGainPoints;
        break;
      }
    }
    if (thisGainPoints == null) {
      // 规则表缺失时按 7 天循环 1-7 分兜底
      thisGainPoints = daySn;
    }
    thisGainPoints = Number(thisGainPoints);

    // 3. 执行签到
    const sign = await post(URL_SIGN_OPERATE, token, {
      taskId: taskId,
      thisGainPoints: thisGainPoints
    });
    if (sign.sta === "04") {
      notify("南方电网签到", "登录失效", "请打开南网在线 App 重新抓取 token。");
      return $done({});
    }
    if (sign.sta !== "00") {
      notify("南方电网签到", "签到失败", "sta=" + sign.sta + " " + (sign.message || sign.msg || ""));
      return $done({});
    }

    // 4. 查余额报到账
    const balance = await queryBalance(token);
    // signOperate 的 data 是实际到账积分数字（含第 3/7 天额外奖励），优先用它
    const gained =
      typeof sign.data === "number"
        ? sign.data
        : sign.data && sign.data.thisGainPoints != null
          ? sign.data.thisGainPoints
          : thisGainPoints;
    notify(
      "南方电网签到",
      "签到成功 +" + gained + " 分",
      "本轮第 " + daySn + " 天" + (balance != null ? "，当前积分 " + balance : "")
    );
    console.log("南网签到成功 +" + gained + "，余额 " + balance);
  } catch (error) {
    notify("南方电网签到", "脚本异常", error.message);
    console.log("南网签到异常: " + error.message);
  }
  $done({});
}

async function queryBalance(token) {
  try {
    const r = await post(URL_USER_POINTS, token, {});
    if (r.sta !== "00" || r.data == null) return null;
    if (typeof r.data === "number" || typeof r.data === "string") return r.data;
    // data 为对象时取常见积分字段
    const fields = ["points", "point", "totalPoints", "userPoints", "balance", "score"];
    for (let i = 0; i < fields.length; i++) {
      if (r.data[fields[i]] != null) return r.data[fields[i]];
    }
    return null;
  } catch (e) {
    return null;
  }
}
