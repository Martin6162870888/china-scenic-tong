const i18n = require('../../utils/i18n');

const T_KEYS = [
    'm_title', 'm_sub', 'm_empty_t', 'm_empty_d', 'm_empty_btn',
    'm_k_city', 'm_k_pt', 'm_k_ct', 'm_tip', 'm_clear', 'm_clear_t',
    'm_clear_d', 'm_clear_ok', 'm_other_t', 'm_other_d', 'm_other_go',
    'm_status', 'm_def_type', 'm_lang', 'm_lang_sub', 'm_lang_saved',
];

// 历史记录里的人数：首页存枚举中文值，完整表单存纯数字
function peopleText(raw) {
    if (!raw) return '';
    const mapped = i18n.zhToLabel('people', raw);
    if (mapped !== raw) return mapped;
    if (/^\d+$/.test(String(raw))) return raw + ' ' + i18n.t('f_unit_person');
    return raw;
}

Page({
    data: {
        t: {},
        rtl: false,
        langs: [],
        lang: 'zh',
        list: [],
        loaded: false,
    },

    onShow() {
        this.applyLang();
        this.load();
        const app = getApp();
        if (app && typeof app.applyTabBar === 'function') app.applyTabBar();
    },

    onLangChange() {
        this.applyLang();
        this.load();
    },

    applyLang() {
        this.setData({
            t: i18n.page(T_KEYS),
            rtl: i18n.isRTL(),
            lang: i18n.getLang(),
            langs: i18n.LANGS.map(function (l) {
                return { v: l.v, label: l.label };
            }),
        });
        wx.setNavigationBarTitle({ title: i18n.t('m_title') });
    },

    onLang(e) {
        const code = e.currentTarget.dataset.v;
        if (code === i18n.getLang()) return;
        const app = getApp();
        app.setLang(code);
        this.applyLang();
        this.load();
        wx.showToast({ title: i18n.t('m_lang_saved'), icon: 'none' });
    },

    load() {
        let raw = [];
        try {
            raw = wx.getStorageSync('demands') || [];
        } catch (e) {
            raw = [];
        }
        const list = raw.map(function (d) {
            return {
                name: d.name,
                phone: d.phone,
                city: d.city,
                people: peopleText(d.peopleText || ''),
                type: d.type ? i18n.zhToLabel('type', d.type) : i18n.t('m_def_type'),
                date: i18n.monthLabel(d.date || ''),
                from: d.fromKey ? i18n.t(d.fromKey) : (d.from || ''),
                time: fmt(d.created),
            };
        });
        this.setData({ list: list, loaded: true });
    },

    onHome() {
        wx.switchTab({ url: '/pages/index/index' });
    },

    onFeedback() {
        wx.switchTab({ url: '/pages/feedback/feedback' });
    },

    onClear() {
        const that = this;
        const t = this.data.t;
        wx.showModal({
            title: t.m_clear_t,
            content: t.m_clear_d,
            confirmText: t.m_clear_ok,
            success(res) {
                if (!res.confirm) return;
                try { wx.removeStorageSync('demands'); } catch (e) {}
                that.setData({ list: [] });
            },
        });
    },
});

function fmt(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const h = d.getHours();
    const mi = d.getMinutes();
    if (i18n.getLang() === 'zh') {
        return m + ' 月 ' + day + ' 日 ' + (h < 10 ? '0' + h : h) + ':' + (mi < 10 ? '0' + mi : mi);
    }
    const pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + '-' + pad(m) + '-' + pad(day) + ' ' + pad(h) + ':' + pad(mi);
}
