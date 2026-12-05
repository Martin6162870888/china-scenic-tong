const i18n = require('./utils/i18n');

App({
    globalData: {
        appName: 'China景区游玩通',
        // 表单页预填：从景区详情点「让顾问确认」时带上
        presetSpot: null,
        // 详情页 → 反馈页的景区上下文（tabBar 页收不到 URL 参数）
        feedbackPreset: null,
        lang: 'zh',
        rtl: false,
    },

    onLaunch() {
        // 语言优先取本地记忆，没有则跟随系统
        const lang = i18n.restore();
        this.globalData.lang = lang;
        this.globalData.rtl = i18n.isRTL(lang);

        // 预热云客户端，首个页面请求时不再等待模块初始化
        try {
            require('./utils/cloud');
        } catch (e) {
            // 初始化失败由各页面首次请求时统一提示，这里不打断启动
        }
    },

    // tabBar 文案只能运行时改。onLaunch 时页面还没建好，所以由各 tabBar 页 onShow 调用。
    applyTabBar() {
        const items = [
            { index: 0, text: i18n.t('tab_home') },
            { index: 1, text: i18n.t('tab_mine') },
            { index: 2, text: i18n.t('tab_feedback') },
        ];
        items.forEach(function (it) {
            wx.setTabBarItem({ index: it.index, text: it.text, fail: function () {} });
        });
    },

    // 全局切换语言：当前页收到 onLangChange 后自行刷新文案
    setLang(code) {
        i18n.setLang(code);
        i18n.persist(code);
        this.globalData.lang = code;
        this.globalData.rtl = i18n.isRTL(code);
        this.applyTabBar();
        const pages = getCurrentPages();
        const cur = pages[pages.length - 1];
        if (cur && typeof cur.onLangChange === 'function') cur.onLangChange();
    },
});
