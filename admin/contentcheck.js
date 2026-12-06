'use strict';

/**
 * 微信内容安全（security.msgSecCheck）代理
 *
 * 为什么要有这一层：msgSecCheck 必须用 access_token 调用，而 secret 不能放在小程序里。
 * 所以由后台持有 APPID/SECRET，小程序只调这个接口。
 *
 * 配置（写入 .server.env，不入库）：
 *   WX_APPID=wxb032e7c294095d90
 *   WX_SECRET=...
 * 前提：服务器出口 IP 已加入该小程序的 IP 白名单（微信公众平台 → 开发 → 开发设置）。
 *
 * 行为约定：
 * - 未配置 secret → 返回 { configured:false }，调用方按本地校验放行，不阻断用户；
 * - 微信超时/限流 → 同上，返回 skipped，不让平台故障变成用户提交失败；
 * - 判定 risky → ok:false，调用方必须拦截。
 */

const APPID = process.env.WX_APPID || '';
const SECRET = process.env.WX_SECRET || '';

let tokenCache = { token: '', exp: 0 };

function configured() {
  return !!(APPID && SECRET);
}

async function getToken(force) {
  const now = Date.now();
  if (!force && tokenCache.token && tokenCache.exp > now + 60 * 1000) return tokenCache.token;
  const u = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${APPID}&secret=${SECRET}`;
  const res = await fetch(u);
  const data = await res.json();
  if (!data.access_token) throw new Error('获取 access_token 失败：' + (data.errmsg || data.errcode));
  tokenCache = { token: data.access_token, exp: now + (data.expires_in || 7200) * 1000 };
  return tokenCache.token;
}

async function callCheck(text, openid) {
  const token = await getToken(false);
  const u = `https://api.weixin.qq.com/wxa/msg_sec_check?access_token=${token}`;
  const body = {
    content: String(text).slice(0, 2500),
    version: 2,
    scene: 2,
    // 有 openid 时微信按用户维度判风险，命中率更高；没有也能用
    ...(openid ? { openid } : {}),
  };
  const res = await fetch(u, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

/**
 * @returns {{ok:boolean, status:string, reason?:string}}
 *   status: pass | risky | review | skipped | local
 */
async function checkText(text, openid) {
  const s = String(text || '').trim();
  if (!s) return { ok: true, status: 'pass' };
  if (!configured()) return { ok: true, status: 'local' };

  try {
    let data = await callCheck(s, openid);
    // token 过期（40001/42001）重试一次
    if (data.errcode === 40001 || data.errcode === 42001) {
      await getToken(true);
      data = await callCheck(s, openid);
    }
    if (data.errcode && data.errcode !== 0) {
      // 45011 = 频率限制；其他错误同样不阻断用户
      return { ok: true, status: 'skipped', reason: data.errmsg || String(data.errcode) };
    }
    const suggest = (data.result && data.result.suggest) || 'pass';
    if (suggest === 'risky') return { ok: false, status: 'risky', reason: '内容含违规信息，请修改后再提交' };
    if (suggest === 'review') return { ok: true, status: 'review' };
    return { ok: true, status: 'pass' };
  } catch (e) {
    return { ok: true, status: 'skipped', reason: e.message };
  }
}

module.exports = { checkText, configured };
