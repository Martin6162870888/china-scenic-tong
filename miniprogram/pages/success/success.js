const i18n = require('../../utils/i18n');

const T_KEYS = [
    's_title', 's_sub', 's_phone_l', 's_phone_n', 's_steps',
    's_tips_t', 's_tips_d', 's_home', 's_mine', 's_again',
];

Page({
    data: {
        t: {},
        rtl: false,
        phone: '',
        name: '',
        subNamed: '',
        steps: [],
    },

    onLoad(query) {
        this.setData({
            phone: query.phone ? decodeURIComponent(query.phone) : '',
            name: query.name ? decodeURIComponent(query.name) : '',
        });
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
            subNamed: i18n.t('s_sub_named', { name: this.data.name || '' }),
            steps: [
                { n: '1', t: i18n.t('s_s1t'), d: i18n.t('s_s1d') },
                { n: '2', t: i18n.t('s_s2t'), d: i18n.t('s_s2d') },
                { n: '3', t: i18n.t('s_s3t'), d: i18n.t('s_s3d') },
            ],
        });
        wx.setNavigationBarTitle({ title: i18n.t('nav_success') });
    },

    onHome() {
        // 首页已改为 tabBar 页，用 switchTab 才不会留下嵌套栈
        wx.switchTab({ url: '/pages/index/index' });
    },

    onMine() {
        wx.switchTab({ url: '/pages/mine/mine' });
    },

    onAgain() {
        wx.redirectTo({ url: '/pages/form/form' });
    },
});
