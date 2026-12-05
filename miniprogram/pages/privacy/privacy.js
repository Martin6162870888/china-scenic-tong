// 纯静态文案页：微信审核会看小程序内是否有隐私政策入口
// 正文只提供中文与英文（法律文本不做机翻），其他语言回落到英文并给出提示
const i18n = require('../../utils/i18n');

const T_KEYS = [
    'p_title', 'p_date', 'p_1h', 'p_1p1', 'p_1p2', 'p_1p3', 'p_1p4', 'p_1p5', 'p_1p6',
    'p_2h', 'p_2p1',
    'p_3h', 'p_3p1', 'p_3p2', 'p_3p3',
    'p_4h', 'p_4p1',
    'p_5h', 'p_5p1',
    'p_6h', 'p_6p1',
    'p_7h', 'p_7p1',
    'p_8h', 'p_8p1',
    'p_foot',
];

Page({
    data: {
        t: {},
        rtl: false,
        langNote: '',
    },

    onLoad() {
        this.applyLang();
    },

    onShow() {
        this.applyLang();
        const app = getApp();
        if (app && typeof app.applyTabBar === 'function') app.applyTabBar();
    },

    onLangChange() {
        this.applyLang();
    },

    applyLang() {
        this.setData({
            t: i18n.page(T_KEYS),
            rtl: i18n.isRTL(),
            langNote: i18n.t('p_lang_note') || '',
        });
        wx.setNavigationBarTitle({ title: i18n.t('nav_privacy') });
    },

    onShareAppMessage() {
        return { title: i18n.t('brand'), path: '/pages/index/index' };
    },
});
