const api = require('../../utils/api');
const i18n = require('../../utils/i18n');

// 人数档位对应的数值（提交给后端的口径，不随语言变）
const PEOPLE_VAL = [10, 30, 50, 100, 200, 500, 1000];

// 首页六张位置的首图。本地静态资源随包发布，不依赖外部图床，避免域名白名单问题。
// 覆盖五大区域各自的头部景区（30 个位置全部有图）。
// 未配图的景区仍会退回渐变 + 首字，不会出现空图。
const COVERS = {
    // 长三角
    '千岛湖': '/static/covers/qiandao.jpg',
    '莫干山': '/static/covers/moganshan.jpg',
    '苏州太湖度假区': '/static/covers/suzhou_taihu.jpg',
    '无锡拈花湾': '/static/covers/nianhuawan.jpg',
    '上海东方绿舟': '/static/covers/dongfang_lvzhou.jpg',
    '安吉云上草原': '/static/covers/anji.jpg',
    // 京津冀
    '古北水镇': '/static/covers/gubei.jpg',
    '雁栖湖': '/static/covers/yanqi.jpg',
    '阿那亚 · 北戴河': '/static/covers/aranya.jpg',
    '崇礼滑雪度假区': '/static/covers/chongli.jpg',
    '天津盘山风景名胜区': '/static/covers/panshan.jpg',
    '老龙头景区': '/static/covers/laolongtou.jpg',
    // 珠三角
    '广州长隆旅游度假区': '/static/covers/chimelong_gz.jpg',
    '珠海长隆海洋王国': '/static/covers/chimelong_zh.jpg',
    '深圳东部华侨城': '/static/covers/oct_east.jpg',
    '惠州双月湾 · 巽寮湾': '/static/covers/shuangyue.jpg',
    '深圳大鹏半岛': '/static/covers/dapeng.jpg',
    '南沙湿地': '/static/covers/nansha.jpg',
    // 成渝
    '青城山 · 都江堰': '/static/covers/qingcheng.jpg',
    '重庆武隆喀斯特': '/static/covers/wulong.jpg',
    '峨眉山': '/static/covers/emei.jpg',
    '重庆仙女山': '/static/covers/xiannvshan.jpg',
    '九寨沟风景区': '/static/covers/jiuzhaigou.jpg',
    '双桥沟': '/static/covers/shuangqiaogou.jpg',
    // 其他区域
    '泰山风景名胜区': '/static/covers/taishan.jpg',
    '张家界天门山': '/static/covers/tianmenshan.jpg',
    '云台山风景名胜区': '/static/covers/yuntaishan.jpg',
    '三亚蜈支洲岛': '/static/covers/wuzhizhou.jpg',
    '孔林': '/static/covers/konglin.jpg',
    '青海湖二郎剑景区': '/static/covers/qinghaihu.jpg',
};

// 首页用到的文案键，集中声明便于核对
const T_KEYS = [
    'brand', 'i_kicker', 'i_title', 'i_sub', 'i_find', 'i_find_sub',
    'i_city', 'i_city_ph', 'i_date', 'i_date_ph', 'i_people', 'i_budget', 'i_type',
    'i_name', 'i_name_ph', 'i_phone', 'i_phone_ph', 'f_phone_intl_ph',
    'i_submit', 'i_submitting',
    'i_f1t', 'i_f1d', 'i_f2t', 'i_f2d', 'i_f3t', 'i_f3d', 'i_more',
    'i_hot', 'i_loading_spot', 'i_empty_cluster', 'i_all',
    'i_cluster', 'i_unit_spot', 'i_why',
    'i_fb_t', 'i_fb_d', 'i_fb_go', 'i_foot',
    'err_name', 'err_phone', 'err_phone_intl', 'err_city', 'err_submit',
    'w_nav', 'w_lead', 'w_entry_go',
];

function todayStr() {
    const d = new Date();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

// 「15-200 pax」这类带单位的区间，单位随语言变
function fmtFit(min, max) {
    if (min && max) return i18n.t('l_n', { n: min + '-' + max });
    return i18n.t('d_pending');
}

Page({
    data: {
        t: {},
        rtl: false,

        peopleOptions: [],
        budgets: [],
        types: [],
        clusters: [],
        advantages: [],
        hotTabs: [],
        hotTab: '全部',

        inlibText: '',
        phoneType: 'number',
        phoneMax: 11,
        phonePh: '',

        city: '',
        date: '',
        minDate: '',
        peopleIdx: 3,
        budgetIdx: 5,
        typeIdx: 0,   // 默认选中「团队建设」，团建是主力场景
        name: '',
        phone: '',

        hot: [],
        total: 0,
        submitting: false,
        hotState: 'loading',
    },

    onLoad(query) {
        // 带 ?lang=en 进入时强制该语言：多语种推广码 / 分享链接靠这个参数直达对应语言
        if (query && query.lang) {
            const code = String(query.lang).toLowerCase();
            for (let i = 0; i < i18n.LANGS.length; i++) {
                if (i18n.LANGS[i].v === code) {
                    const app = getApp();
                    if (typeof app.setLang === 'function') {
                        app.setLang(code);
                    } else {
                        i18n.setLang(code);
                        i18n.persist(code);
                    }
                    break;
                }
            }
        }
        this.setData({ minDate: todayStr() });
        this.applyLang();
        this.loadStats();
        this.loadHot();
    },

    onShow() {
        // 语言可能在「我的」页被改过，回到首页重新取一遍文案
        this.applyLang();
        const app = getApp();
        if (app && typeof app.applyTabBar === 'function') app.applyTabBar();
        if (!this.data.hot.length && this.data.hotState === 'error') {
            this.loadHot();
        }
    },

    onLangChange() {
        this.applyLang();
    },

    // 文案 + 本地化枚举 + 导航栏标题，一次注入
    applyLang() {
        const isZh = i18n.getLang() === 'zh';
        const t = i18n.page(T_KEYS);
        this.setData({
            t: t,
            rtl: i18n.isRTL(),
            peopleOptions: i18n.enumList('people'),
            budgets: i18n.enumList('budget'),
            types: i18n.enumList('type'),
            clusters: this.buildClusters(),
            advantages: this.buildAdvantages(),
            hotTabs: i18n.clusterTabs(),
            inlibText: i18n.t('i_inlib', { n: this.data.total || 1200 }),
            phoneType: isZh ? 'number' : 'text',
            phoneMax: isZh ? 11 : 24,
            phonePh: isZh ? i18n.t('i_phone_ph') : i18n.t('f_phone_intl_ph'),
        });
        wx.setNavigationBarTitle({ title: i18n.t('brand') });
        this.refreshHotFit();
    },

    buildClusters() {
        const counts = this._counts || {};
        return i18n.clusters().map(function (c) {
            return { key: c.key, label: c.label, desc: c.desc, tone: c.tone, count: counts[c.key] || 0 };
        });
    },

    buildAdvantages() {
        return [
            { t: i18n.t('adv1t'), d: i18n.t('adv1d') },
            { t: i18n.t('adv2t'), d: i18n.t('adv2d') },
            { t: i18n.t('adv3t'), d: i18n.t('adv3d') },
            { t: i18n.t('adv4t'), d: i18n.t('adv4d') },
        ];
    },

    // 人数单位随语言变，已加载的卡片要重算一次
    refreshHotFit() {
        if (!this.data.hot || !this.data.hot.length) return;
        const hot = this.data.hot.map(function (it) {
            return {
                id: it.id,
                name: it.name,
                city: it.city,
                category: it.category,
                grade: it.grade,
                group: it.group,
                cover: it.cover,
                initial: it.initial,
                tone: it.tone,
                fitMin: it.fitMin,
                fitMax: it.fitMax,
                fit: fmtFit(it.fitMin, it.fitMax),
            };
        });
        this.setData({ hot: hot });
    },

    loadStats() {
        api.fetchClusterStats()
            .then((map) => {
                this._counts = map || {};
                let total = 0;
                i18n.clusters().forEach(function (c) { total += (map && map[c.key]) || 0; });
                this.setData({
                    clusters: this.buildClusters(),
                    total: total,
                    inlibText: i18n.t('i_inlib', { n: total || 1200 }),
                });
            })
            .catch(function () {});
    },

    loadHot() {
        this.setData({ hotState: 'loading' });
        const filter = { limit: 6 };
        if (this.data.hotTab !== '全部') filter.cluster = this.data.hotTab;

        api.fetchSpots(filter)
            .then((res) => {
                const list = (res.rows || []).map((s) => ({
                    id: s.id,
                    name: s.name,
                    city: s.city,
                    category: s.category,
                    grade: s.level ? s.level.replace(' 级景区', '').replace('级景区', '') : '',
                    group: s.group_name,
                    cover: COVERS[s.name] || '',
                    fitMin: s.fit_min || 0,
                    fitMax: s.fit_max || 0,
                    fit: fmtFit(s.fit_min, s.fit_max),
                    initial: (s.name || '').slice(0, 1),
                    tone: i18n.toneOf(s.cluster),
                }));
                this.setData({ hot: list, hotState: list.length ? 'ready' : 'empty' });
            })
            .catch(() => {
                this.setData({ hotState: 'error' });
            });
    },

    onHotTab(e) {
        const tab = e.currentTarget.dataset.key;
        if (tab === this.data.hotTab) return;
        this.setData({ hotTab: tab });
        this.loadHot();
    },

    onCityInput(e) {
        this.setData({ city: e.detail.value });
    },

    onNameInput(e) {
        this.setData({ name: e.detail.value });
    },

    onPhoneInput(e) {
        this.setData({ phone: e.detail.value });
    },

    onDate(e) {
        this.setData({ date: e.detail.value });
    },

    onPeople(e) {
        this.setData({ peopleIdx: Number(e.detail.value) });
    },

    onBudget(e) {
        this.setData({ budgetIdx: Number(e.detail.value) });
    },

    onType(e) {
        this.setData({ typeIdx: Number(e.detail.value) });
    },

    // 首屏直接留资：字段少、少一跳，细节由顾问回访补
    submit() {
        if (this.data.submitting) return;
        const t = this.data.t;
        const isZh = i18n.getLang() === 'zh';
        const phone = (this.data.phone || '').trim();
        const name = (this.data.name || '').trim();
        const city = (this.data.city || '').trim();

        if (!name) {
            wx.showToast({ title: t.err_name, icon: 'none' });
            return;
        }
        // 中文用户按大陆手机号校验；其他语言放宽为国际号码
        const phoneOk = isZh ? /^1\d{10}$/.test(phone) : /^[+\d][\d\s\-()]{5,23}$/.test(phone);
        if (!phoneOk) {
            wx.showToast({ title: isZh ? t.err_phone : t.err_phone_intl, icon: 'none' });
            return;
        }
        if (!city) {
            wx.showToast({ title: t.err_city, icon: 'none' });
            return;
        }

        const budgetZh = i18n.enumToZh('budget', this.data.budgetIdx);
        const budgetLast = i18n.enumList('budget').length - 1;

        const payload = {
            contact_name: name,
            contact_phone: phone,
            city_from: city,
            people_count: PEOPLE_VAL[this.data.peopleIdx] || 0,
            budget: this.data.budgetIdx === budgetLast ? '还没定，先看方案' : '人均 ' + budgetZh,
            activity_type: i18n.enumToZh('type', this.data.typeIdx),
            travel_month: this.data.date || '时间未定',
            days: 1,
            note: '',
            need_hotel: true,
            need_meal: true,
            need_bus: false,
            need_coach: false,
        };

        this.setData({ submitting: true });
        api.createLead(payload)
            .then(() => {
                // 提交成功后一律使用脱敏号码，避免完整手机号出现在界面和本地存储里
                const masked = phone.length > 7 ? phone.slice(0, 3) + '****' + phone.slice(-4) : phone;
                saveDemand({
                    name: name,
                    phone: masked,
                    city: city,
                    // 存中文原值，展示时按当前语言翻译
                    peopleText: i18n.enumToZh('people', this.data.peopleIdx),
                    type: i18n.enumToZh('type', this.data.typeIdx),
                    date: this.data.date || '时间未定',
                    fromKey: 'from_quick',
                });
                this.setData({ submitting: false, name: '', phone: '' });
                wx.navigateTo({
                    url: '/pages/success/success?phone=' + encodeURIComponent(masked) + '&name=' + encodeURIComponent(name),
                });
            })
            .catch((e) => {
                this.setData({ submitting: false });
                wx.showToast({ title: (e && e.message) || t.err_submit, icon: 'none' });
            });
    },

    onDetail() {
        wx.navigateTo({ url: '/pages/form/form' });
    },

    // 银发康养专区入口
    onWellness() {
        wx.navigateTo({ url: '/pages/wellness/index' });
    },

    onPickCluster(e) {
        wx.navigateTo({
            url: '/pages/list/list?cluster=' + encodeURIComponent(e.currentTarget.dataset.key),
        });
    },

    onAll() {
        wx.navigateTo({ url: '/pages/list/list' });
    },

    onOpenSpot(e) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id });
    },

    onFeedback() {
        wx.switchTab({ url: '/pages/feedback/feedback' });
    },

    onMine() {
        wx.switchTab({ url: '/pages/mine/mine' });
    },
});

// 本地留存最近提交的需求，"我的需求"页读它
function saveDemand(d) {
    try {
        const list = wx.getStorageSync('demands') || [];
        list.unshift(Object.assign({ created: Date.now() }, d));
        wx.setStorageSync('demands', list.slice(0, 20));
    } catch (e) {
        // 存储失败不影响主流程
    }
}
