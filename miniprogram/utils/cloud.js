const { createMiniProgramWorkBuddyCloud } = require('@tencent-ai/workbuddy-cloud-sdk/miniprogram');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');
const config = require('../config');

const cloud = createMiniProgramWorkBuddyCloud({
  endpoint: config.endpoint,
  publishableKey: config.publishableKey,
  wx: createDiagnosticWx(wx),
});

// 统一把 { data, error } 转成可 throw 的形式，页面里用 try/catch 收口。
function unwrap(res) {
  if (res && res.error) {
    const err = new Error(res.error.message || '请求失败');
    err.code = res.error.code;
    throw err;
  }
  return res ? res.data : null;
}

module.exports = { cloud, unwrap };
