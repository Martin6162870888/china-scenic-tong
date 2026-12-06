const api = require('../../utils/api');
const i18n = require('../../utils/i18n');

const T_KEYS = [
    'w_nav', 'w_lead', 'w_tab_family', 'w_tab_group',
    'w_sec_scene', 'w_sec_access', 'w_sec_hospital', 'w_sec_stay', 'w_sec_transport', 'w_rail_45', 'w_no_charter', 'wd_min',
    'w_all', 'w_clear', 'w_result', 'w_fit', 'w_price', 'w_call', 'w_detail',
    'w_empty', 'w_empty_cta', 'w_loading', 'w_more', 'w_no_more', 'w_note', 'w_debug_on', 'w_pending',
    'wd_level_pending',
    'retry',
];

const SCENE_KEYS = [
    { v: '候鸟避暑', k: 'w_tag_summer' },
    { v: '冬季避寒', k: 'w_tag_winter' },
    { v: '温泉疗养', k: 'w_tag_spa' },
    { v: '禅修太极', k: 'w_tag_zen' },
    { v: '森林氧吧', k: 'w_tag_forest' },
];

const ACCESS_KEYS = [
    { v: '全程平缓无台阶', k: 'w_acc_full' },
    { v: '核心区无障碍', k: 'w_acc_core' },
    { v: '部分需步行', k: 'w_acc_partial' },
];

const HOSP_KEYS = [
    { v: 15, k: 'w_hosp_15' },
    { v: 30, k: 'w_hosp_30' },
];

Page({

    data: {
        t: {},
        rtl: false,
        tab: 'family',
        tabs: [],
        scenes: [],
        accesses: [],
        hosps: [],
        activeTags: [],
        activeAccess: '',
        activeHosp: 0,
        railMax: 0,
        noCharter: false,
        longStay: false,

        rows: [],
        total: 0,
        hasMore: false,
        loading: false,
        errorMsg: '',
        debug: false,
    },

    onLoad(query) {
        this._offset = 0;
        this._raw = [];
        this._debug = query && query.debug === '1';
        this.setData({ debug: this._debug });
        this.applyLang();
        this.load(true);
    },

    onShow() {
        this.applyLang();
        const app = getApp();
        if (app && typeof app.applyTabBar === 'function') app.applyTabBar();
    },

    onLangChange() {
        this.applyLang();
        this.renderList();
    },

    // 文案与筛选项都随语言重建；已选条件不清空（提交值仍是中文）
    applyLang() {
        const t = i18n.page(T_KEYS);
        const scenes = SCENE_KEYS.map((x) => ({ v: x.v, label: i18n.t(x.k) }));
        const accesses = ACCESS_KEYS.map((x) => ({ v: x.v, label: i18n.t(x.k) }));
        const hosps = HOSP_KEYS.map((x) => ({ v: x.v, label: i18n.t(x.k) }));
        this.setData({
            t,
            rtl: i18n.isRTL(),
            tabs: [
                { v: 'family', label: t.w_tab_family },
                { v: 'group', label: t.w_tab_group },
            ],
            scenes,
            accesses,
            hosps,
        });
        wx.setNavigationBarTitle({ title: t.w_nav });
    },

    onTab(e) {
        const v = e.currentTarget.dataset.v;
        if (v === this.data.tab) return;
        this.setData({ tab: v });
        this.load(true);
    },

    onTag(e) {
        const v = e.currentTarget.dataset.v;
        const list = this.data.activeTags.slice();
        const i = list.indexOf(v);
        if (i >= 0) list.splice(i, 1); else list.push(v);
        this.setData({ activeTags: list });
        this.renderList();
    },

    onAccess(e) {
        const v = e.currentTarget.dataset.v;
        this.setData({ activeAccess: this.data.activeAccess === v ? '' : v });
        this.renderList();
    },

    onHosp(e) {
        const v = Number(e.currentTarget.dataset.v);
        this.setData({ activeHosp: this.data.activeHosp === v ? 0 : v });
        this.renderList();
    },

    onLongStay() {
        this.setData({ longStay: !this.data.longStay });
        this.renderList();
    },

    onRail(e) {
        const v = Number(e.currentTarget.dataset.v);
        this.setData({ railMax: this.data.railMax === v ? 0 : v });
        this.renderList();
    },

    onCharter() {
        this.setData({ noCharter: !this.data.noCharter });
        this.renderList();
    },

    onClear() {
        this.setData({ activeTags: [], activeAccess: '', activeHosp: 0, railMax: 0, noCharter: false, longStay: false });
        this.renderList();
    },

    // 首屏与切 Tab 时重新拉取；筛选变化只重算本地缓存，不再请求
    load(reset) {
        if (this.data.loading) return;
        const offset = reset ? 0 : this._offset;
        this.setData({ loading: true, errorMsg: '' });

        const fetcher = this._debug ? api.fetchSpots : api.fetchWellnessSpots;
        fetcher({ offset: offset, limit: api.PAGE_SIZE })
            .then((res) => {
                this._offset = offset + res.rows.length;
                this._raw = reset ? res.rows : this._raw.concat(res.rows);
                this.setData({ hasMore: res.hasMore, loading: false });
                this.renderList();
            })
            .catch(() => {
                this.setData({ loading: false, errorMsg: i18n.t('net_bad') });
            });
    },

    renderList() {
        const f = {
            tags: this.data.activeTags,
            access: this.data.activeAccess,
            hospital: this.data.activeHosp,
            railMax: this.data.railMax,
            noCharter: this.data.noCharter,
            longStay: this.data.longStay,
        };
        // 团体 Tab 只看 20 人以上的承载能力，家庭 Tab 不限
        const minFit = this.data.tab === 'group' ? 20 : 0;

        const rows = this._raw.filter((s) => api.matchWellness(s, f))
            .filter((s) => !minFit || Number(s.fit_max || 0) >= minFit)
            .map((s) => this.toCard(s));

        this.setData({ rows: rows, total: rows.length });
    },

    toCard(s) {
        const tags = (s.wellness_tags || []).slice(0, 3).map((v) => {
            const hit = SCENE_KEYS.filter((x) => x.v === v)[0];
            return hit ? i18n.t(hit.k) : v;
        });
        const accHit = ACCESS_KEYS.filter((x) => x.v === s.accessibility_level)[0];
        const min = Number(s.fit_min || 0);
        const max = Number(s.fit_max || 0);
        return {
            id: s.id,
            name: s.name,
            where: [s.province, s.city].filter((x) => x && x !== s.province).join(' · ') || s.province || '',
            level: s.level || '',
            tags: tags,
            acc: accHit ? i18n.t(accHit.k) : '',
            hosp: s.hospital_minutes ? String(s.hospital_minutes) : '',
            hospLevel: s.hospital_level || '',
            rail: s.rail_minutes ? String(s.rail_minutes) : '',
            flags: (s.transport_flags || []).slice(0, 2),
            levelPending: !!s.hospital_minutes && !s.hospital_level,
            hospName: s.hospital_name || '',
            longStay: !!s.long_stay_support,
            review: (s.wellness_review || []).length,
            fit: min || max ? { a: min, b: max } : null,
            price: Number(s.price_from || 0),
        };
    },

    onMore() {
        if (this.data.loading || !this.data.hasMore) return;
        this.load(false);
    },

    onRetry() {
        this.load(true);
    },

    goDetail(e) {
        const id = e.currentTarget.dataset.id;
        wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
    },

    goForm() {
        wx.navigateTo({ url: '/pages/form/form?mode=wellness' });
    },
});
