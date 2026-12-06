const { cloud, unwrap } = require('../../utils/cloud');
const safeguard = require('../../utils/safeguard');
const i18n = require('../../utils/i18n');

const KIND_KEYS = ['info', 'ux', 'price', 'feature', 'service', 'other'];

const T_KEYS = [
    'fb_title', 'fb_sub', 'fb_done_t', 'fb_done_d', 'fb_again', 'fb_home',
    'fb_kind', 'fb_scenic', 'fb_clear_scenic', 'fb_content', 'fb_required',
    'fb_contact', 'fb_optional', 'fb_name', 'fb_name_ph', 'fb_phone', 'fb_phone_ph',
    'fb_submit', 'fb_note', 'f_submitting', 'err_phone_bad', 'err_submit', 'fb_short',
];

Page({
    data: {
        t: {},
        rtl: false,
        kinds: [],
        kind: 'info',
        placeholder: '',
        content: '',
        name: '',
        phone: '',
        phoneType: 'number',
        phoneMax: 11,
        scenicId: 0,
        scenicName: '',
        submitting: false,
        done: false,
        errMsg: '',
    },

    onLoad(query) {
        if (query && query.scenicId) {
            this.setData({
                scenicId: Number(query.scenicId) || 0,
                scenicName: query.scenicName ? decodeURIComponent(query.scenicName) : '',
                kind: 'info',
            });
        }
        this.applyLang();
    },

    // 作为 tabBar 页无法接收 URL 参数，景区信息由详情页写入 globalData
    onShow() {
        const app = getApp();
        const preset = app.globalData && app.globalData.feedbackPreset;
        if (preset && preset.scenicId) {
            app.globalData.feedbackPreset = null;
            this.setData({
                scenicId: preset.scenicId,
                scenicName: preset.scenicName || '',
                kind: 'info',
                done: false,
            });
        }
        this.applyLang();
        if (typeof app.applyTabBar === 'function') app.applyTabBar();
    },

    onLangChange() {
        this.applyLang();
    },

    applyLang() {
        const isZh = i18n.getLang() === 'zh';
        this.setData({
            t: i18n.page(T_KEYS),
            rtl: i18n.isRTL(),
            kinds: KIND_KEYS.map(function (k) {
                return { key: k, label: i18n.t('fb_k_' + k) };
            }),
            placeholder: i18n.t('ph_' + this.data.kind),
            phoneType: isZh ? 'number' : 'text',
            phoneMax: isZh ? 11 : 24,
        });
        wx.setNavigationBarTitle({ title: i18n.t('fb_title') });
    },

    onKind(e) {
        const kind = e.currentTarget.dataset.key;
        this.setData({ kind: kind, placeholder: i18n.t('ph_' + kind) });
    },

    onContent(e) {
        this.setData({ content: e.detail.value });
    },

    onName(e) {
        this.setData({ name: e.detail.value });
    },

    onPhone(e) {
        this.setData({ phone: e.detail.value });
    },

    onClearScenic() {
        this.setData({ scenicId: 0, scenicName: '' });
    },

    async submit() {
        if (this.data.submitting) return;
        const t = this.data.t;
        const content = (this.data.content || '').trim();
        if (content.length < 5) {
            wx.showToast({ title: t.fb_short, icon: 'none' });
            return;
        }

        const g = await safeguard.checkAll([content]);
        if (!g.ok) {
            wx.showToast({ title: g.reason, icon: 'none' });
            return;
        }

        const phone = (this.data.phone || '').trim();
        const isZh = i18n.getLang() === 'zh';
        const phoneOk = !phone || (isZh ? /^1\d{10}$/.test(phone) : /^[+\d][\d\s\-()]{5,23}$/.test(phone));
        if (!phoneOk) {
            wx.showToast({ title: t.err_phone_bad, icon: 'none' });
            return;
        }

        const payload = {
            kind: this.data.kind,
            content: content,
            contact_name: (this.data.name || '').trim() || null,
            contact_phone: phone || null,
            scenic_id: this.data.scenicId || null,
            scenic_name: this.data.scenicName || null,
            page_from: this.data.scenicId ? 'detail' : 'feedback',
            content_check: g.status || 'local',
        };

        this.setData({ submitting: true, errMsg: '' });
        cloud.database
            .from('feedbacks')
            .insert(payload)
            .then((res) => {
                unwrap(res);
                this.setData({ submitting: false, done: true, content: '' });
            })
            .catch((e) => {
                this.setData({
                    submitting: false,
                    errMsg: (e && e.message) || t.err_submit,
                });
            });
    },

    onAgain() {
        this.setData({ done: false, content: '', scenicId: 0, scenicName: '' });
    },

    onHome() {
        wx.switchTab({ url: '/pages/index/index' });
    },
});
