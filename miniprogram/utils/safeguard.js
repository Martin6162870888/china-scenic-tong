// 内容安全：本地规则兜底 + 微信 msgSecCheck（经后台代理）
//
// 为什么不在小程序里直连微信接口：msgSecCheck 需要 access_token，secret 不能进客户端。
// 所以由运营后台（admin/contentcheck.js）持有 APPID/SECRET 并转发。
//
// 部署时把下面的 CHECK_URL 指向后台公网地址（需在小程序后台配置 request 合法域名）；
// 留空则只用本地规则，行为与升级前一致，不会卡住用户。

const guard = require('./textguard');

const CHECK_URL = '';

const TIMEOUT = 3000;

function remote(text) {
    if (!CHECK_URL || !text) return Promise.resolve({ ok: true, status: 'local' });
    return new Promise((resolve) => {
        wx.request({
            url: CHECK_URL,
            method: 'POST',
            timeout: TIMEOUT,
            header: { 'content-type': 'application/json' },
            data: { content: String(text).slice(0, 2500) },
            success(res) {
                const d = res.data || {};
                if (d.ok === false) {
                    resolve({ ok: false, status: d.status || 'risky', reason: d.reason || '' });
                } else {
                    resolve({ ok: true, status: d.status || 'pass' });
                }
            },
            fail() {
                // 代理不可用时不阻断提交：本地规则已经挡过一轮，后台会记录来源
                resolve({ ok: true, status: 'skipped' });
            },
        });
    });
}

/**
 * 依次检查多段文本：先本地规则（同步、零延迟），再远端（异步）。
 * 远端 risky 才拦截；review/pass/skipped 一律放行，避免平台故障影响转化。
 * @returns {Promise<{ok:boolean, reason?:string, status:string}>}
 */
async function checkAll(list) {
    const texts = (list || []).map((x) => String(x || '').trim()).filter(Boolean);
    for (let i = 0; i < texts.length; i++) {
        const local = guard.check(texts[i]);
        if (!local.ok) return { ok: false, reason: local.reason, status: 'local' };
    }
    let last = 'local';
    for (let i = 0; i < texts.length; i++) {
        const r = await remote(texts[i]);
        last = r.status;
        if (!r.ok) {
            return { ok: false, reason: r.reason || '内容含违规信息，请修改后再提交', status: r.status };
        }
    }
    return { ok: true, status: last };
}

module.exports = { checkAll, configured: () => !!CHECK_URL };
