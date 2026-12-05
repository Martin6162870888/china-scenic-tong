const api = require('../../utils/api');
const price = require('../../utils/price');
const i18n = require('../../utils/i18n');

const T_KEYS = [
    'l_filtering', 'l_nomatch', 'l_nomatch2', 'l_want', 'l_tail',
    'l_pp', 'l_ticket', 'l_free', 'l_loading_more', 'retry',
    'd_grade',
];

// 人数筛选档位：值固定（传给后端），文案随语言
const PEOPLE_STEPS = [0, 20, 50, 100, 200, 500];

function peopleTabs() {
    return PEOPLE_STEPS.map(function (v) {
        return { v: v, label: v === 0 ? i18n.t('l_any') : i18n.t('l_n', { n: v }) };
    });
}

function decorate(s) {
    const tags = (s.tags || []).filter(function (x) { return x !== s.category; });
    const tk = price.ticketRange(s);
    const pv = price.priceRange(s);
    const free = !!(tk && tk.text === '免费');
    const min = s.fit_min || 0;
    const max = s.fit_max || 0;

    return {
        id: s.id,
        name: s.name,
        city: s.city,
        province: s.province,
        level: s.level,
        // 库里存的是「5A 级景区」，卡片上只留等级本体，单位随语言补
        grade: s.level ? s.level.replace(' 级景区', '').replace('级景区', '') : '',
        category: s.category,
        group: s.group_name,
        tags: tags.slice(0, 2),
        highlight: s.highlight,
        fitMin: min,
        fitMax: max,
        fitText: i18n.t('l_n', { n: min + '-' + max }),
        // 价格一律给区间：平日/周末/节假日不同价，单点数字会被客户当成承诺。
        // 卡片右上角优先放人均；没有人均就放门票，两种都缺时留空。
        priceKind: pv ? 'pp' : (tk ? 'ticket' : ''),
        price: pv ? '¥' + pv.text : (tk ? (free ? '' : '¥' + tk.text) : ''),
        free: free,
        ticketText: pv && tk ? (free ? i18n.t('l_free') : '¥' + tk.text) : '',
        initial: (s.name || '').slice(0, 1),
        tone: i18n.toneOf(s.cluster),
        cluster: s.cluster,
    };
}

Page({
    data: {
        t: {},
        rtl: false,
        tabs: [],
        activeTab: '全部',
        peopleTabs: [],
        people: 0,
        city: '',
        spots: [],
        count: 0,
        page: 0,
        hasMore: true,
        loadingMore: false,
        viewState: 'loading',
        errorMsg: '',
        heroText: '',
        noMoreText: '',
    },

    onLoad(query) {
        const cluster = query.cluster ? decodeURIComponent(query.cluster) : '全部';
        const people = Number(query.people || 0);
        const city = query.city ? decodeURIComponent(query.city) : '';
        this.setData({ activeTab: cluster, people: people, city: city });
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
        // 已加载的列表要按新语言重算单位与品类标签
        if (this.data.spots.length) this.load(true);
    },

    applyLang() {
        const t = i18n.page(T_KEYS);
        this.setData({
            t: t,
            rtl: i18n.isRTL(),
            tabs: i18n.clusterTabs(),
            peopleTabs: peopleTabs(),
            heroText: i18n.t('l_hero', { n: this.data.count }) + (this.data.hasMore ? i18n.t('l_hero_more') : ''),
            noMoreText: i18n.t('l_nomore', { n: this.data.count }),
        });
        wx.setNavigationBarTitle({ title: i18n.t('nav_list') });
    },

    onPullDownRefresh() {
        this.load(true);
    },

    onReachBottom() {
        if (!this.data.hasMore || this.data.loadingMore) return;
        this.load(false);
    },

    // reset=true 时清空重来；false 时续接下一页
    load(reset) {
        if (reset) {
            this.setData({ viewState: 'loading', errorMsg: '', page: 0, hasMore: true, spots: [] });
        } else {
            this.setData({ loadingMore: true });
        }

        const page = reset ? 0 : this.data.page;
        const filter = {
            offset: page * api.PAGE_SIZE,
            limit: api.PAGE_SIZE,
        };
        if (this.data.activeTab !== '全部') filter.cluster = this.data.activeTab;
        if (this.data.city) filter.keyword = this.data.city;
        if (this.data.people > 0) filter.minFitMax = this.data.people;

        api.fetchSpots(filter)
            .then((res) => {
                const rows = (res.rows || []).map(decorate);
                const spots = reset ? rows : this.data.spots.concat(rows);
                const hasMore = res.hasMore;
                this.setData({
                    spots: spots,
                    count: spots.length,
                    page: page + 1,
                    hasMore: hasMore,
                    loadingMore: false,
                    viewState: spots.length ? 'ready' : 'empty',
                    heroText: i18n.t('l_hero', { n: spots.length }) + (hasMore ? i18n.t('l_hero_more') : ''),
                    noMoreText: i18n.t('l_nomore', { n: spots.length }),
                });
                wx.stopPullDownRefresh();
            })
            .catch((e) => {
                const msg = friendly(e);
                this.setData({
                    viewState: this.data.spots.length ? 'ready' : 'error',
                    loadingMore: false,
                    errorMsg: msg,
                });
                wx.stopPullDownRefresh();
                wx.showToast({ title: msg, icon: 'none' });
            });
    },

    onTab(e) {
        const cluster = e.currentTarget.dataset.key;
        if (cluster === this.data.activeTab) return;
        this.setData({ activeTab: cluster });
        this.load(true);
        wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    },

    onPeople(e) {
        const people = Number(e.currentTarget.dataset.v);
        if (people === this.data.people) return;
        this.setData({ people: people });
        this.load(true);
    },

    onOpen(e) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id });
    },

    onWant() {
        wx.navigateTo({ url: '/pages/form/form' });
    },

    handleRetry() {
        this.load(true);
    },
});

function friendly(e) {
    if (!e) return i18n.t('err_load');
    if (e.code === '42P01') return i18n.t('err_table');
    if (e.code === '42501') return i18n.t('err_perm');
    return e.message || i18n.t('net_bad');
}
