// 用户自由输入的内容过滤。
// 目的有两个：挡住垃圾广告/引流，以及向审核说明「本小程序对 UGC 做了管控」。
// 真要做全量合规，正式版应接 wx.serviceMarket 的内容安全接口；
// 这里的本地规则是兜底，命中后不是直接拒绝，而是提示用户改写。
const BLOCK = [
    '代开发票', '开发票', '办证', '办假证', '贷款', '套现', '刷单', '返利',
    '博彩', '赌博', '时时彩', '私彩', '色情', '约炮', '裸聊', '援交',
    '枪支', '迷药', '冰毒', '摇头丸', '办卡洗钱',
    '加我微信领', '加微信送', '扫码领红包', '日赚', '躺赚', '兼职日结',
];

// 疑似引流：单独出现不算，但在反馈里连手机号/微信号一起出现，多半是广告
const CONTACT = /(1[3-9]\d{9}|[a-zA-Z][-_a-zA-Z0-9]{5,19})/;

function check(text) {
    const s = String(text || '');
    for (let i = 0; i < BLOCK.length; i++) {
        if (s.indexOf(BLOCK[i]) >= 0) {
            return { ok: false, reason: '内容里含有不适合提交的词汇，请换个说法' };
        }
    }
    // 纯手机号堆砌通常是广告；正常反馈里也会留电话，所以只在极短文本里拦
    if (s.length <= 20 && CONTACT.test(s) && !/[\u4e00-\u9fa5]/.test(s)) {
        return { ok: false, reason: '请描述具体问题，不要只留联系方式' };
    }
    return { ok: true, reason: '' };
}

module.exports = { check: check };
