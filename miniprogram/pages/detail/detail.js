const api = require('../../utils/api');
const price = require('../../utils/price');
const i18n = require('../../utils/i18n');

const T_KEYS = [
    'd_grade', 'd_cap_title', 'd_cap_tip', 'd_info_title', 'd_practical',
    'd_nav', 'd_fac', 'd_proj', 'd_note_title', 'd_fb_t', 'd_fb_g',
    'd_no_price', 'd_bar_note', 'd_bar_btn', 'd_loading', 'retry',
    'l_pp', 'l_ticket',
];

Page({
    data: {
        t: {},
        rtl: false,
        id: 0,
        spot: null,
        caps: [],
        infos: [],
        practical: [],
        practicalPending: 0,
        pendingText: '',
        sourceText: '',
        feeNote: '',
        facilities: [],
        infoNote: '',
        geo: null,
        navName: '',
        navAddr: '',
        namesHint: '',
        viewState: 'loading',
        errorMsg: '',
    },

    onLoad(query) {
        const id = Number(query.id || 0);
        this.setData({ id: id });
        this.applyLang();
        this.load(id);
    },

    onShow() {
        const app = getApp();
        if (app && typeof app.applyTabBar === 'function') app.applyTabBar();
    },

    onLangChange() {
        this.applyLang();
        if (this.data.id) this.load(this.data.id);
    },

    applyLang() {
        this.setData({
            t: i18n.page(T_KEYS),
            rtl: i18n.isRTL(),
            namesHint: i18n.getLang() === 'zh' ? '' : i18n.t('d_names_hint'),
        });
        // 详情页标题是景区名，加载完成后由 load 覆盖
    },

    load(id) {
        if (!id) {
            this.setData({ viewState: 'error', errorMsg: i18n.t('err_no_id') });
            return;
        }
        this.setData({ viewState: 'loading', errorMsg: '' });
        api.fetchSpot(id)
            .then((s) => {
                if (!s) {
                    this.setData({ viewState: 'error', errorMsg: i18n.t('err_no_spot') });
                    return;
                }

                const pending = i18n.t('d_pending');
                const perPerson = i18n.t('d_per_person');
                const fit = i18n.t('l_n', { n: (s.fit_min || 0) + '-' + (s.fit_max || 0) });

                const caps = [
                    { k: i18n.t('d_fit'), v: fit, on: true },
                    { k: i18n.t('d_hall'), v: s.meeting_capacity ? s.meeting_capacity + ' ' + i18n.t('f_unit_person') : pending, on: !!s.meeting_capacity },
                    { k: i18n.t('d_seat'), v: s.seats ? s.seats + i18n.t('u_seat') : pending, on: !!s.seats },
                    { k: i18n.t('d_bed'), v: s.beds ? s.beds + i18n.t('u_bed') : pending, on: !!s.beds },
                ];

                // 价格一律按区间展示：平日/周末/节假日、淡季/旺季都不一样，
                // 单点报价会被客户当成承诺，也让顾问每次都要重新解释。
                const tk = price.ticketRange(s);
                const pv = price.priceRange(s);
                const infos = [
                    {
                        k: i18n.t('d_ticket'),
                        v: tk ? (tk.text === '免费' ? i18n.t('d_free') : '¥' + tk.text + perPerson) : pending,
                        sub: tk && tk.note ? tk.note : (tk ? '' : i18n.t('d_confirm_price')),
                        num: !!tk,
                    },
                    {
                        k: i18n.t('d_pp'),
                        v: pv ? '¥' + pv.text + perPerson : i18n.t('d_need_calc'),
                        sub: pv
                            ? i18n.t('d_price_basis', { note: pv.note || i18n.t('d_price_float') })
                            : i18n.t('d_calc_note'),
                        num: !!pv,
                    },
                    { k: i18n.t('d_outdoor'), v: s.outdoor || pending, sub: '' },
                ];
                const feeNote = i18n.t('d_fee_note');

                // 到达与配套：客户现场最常问的六件事，缺一项就如实跳过并计数
                // 大交通：有多远写多远，没数据不占位（客户端问得最多的两句话）
                const railV = s.rail_station
                    ? (s.rail_station + (s.rail_minutes ? ' · ' + s.rail_minutes + ' ' + i18n.t('wd_min') : ''))
                    : '';
                const airV = s.airport_name
                    ? (s.airport_name + (s.airport_minutes ? ' · ' + s.airport_minutes + ' ' + i18n.t('wd_min') : ''))
                    : '';

                const practicalRaw = [
                    { k: i18n.t('d_rail'), v: railV },
                    { k: i18n.t('d_airport'), v: airV },
                    { k: i18n.t('d_pickup'), v: s.transport_pickup || '' },
                    { k: i18n.t('d_addr'), v: s.address },
                    { k: i18n.t('d_time'), v: s.open_time },
                    { k: i18n.t('d_transport'), v: s.transport },
                    { k: i18n.t('d_parking'), v: s.parking },
                    { k: i18n.t('d_dining'), v: s.dining },
                    { k: i18n.t('d_lodging'), v: s.lodging },
                ];
                const practical = practicalRaw.filter(function (x) {
                    return x.v && String(x.v).trim();
                });
                const practicalPending = practicalRaw.length - practical.length;

                // 有经纬度才给导航入口：走微信内置地图，不需要任何地图 key
                const geo = s.lng && s.lat ? { lat: Number(s.lat), lng: Number(s.lng) } : null;
                const source = s.info_source
                    ? s.info_source + (s.info_verified_at ? ' · ' + String(s.info_verified_at).slice(0, 10) + ' ' + i18n.t('d_verified') : '')
                    : '';

                // 新入库景区没有 team_projects，退回到品类与标签，避免出现空卡片
                let projects = s.team_projects || [];
                if (!projects.length) {
                    projects = (s.tags || []).slice(0, 4);
                }

                this.setData({
                    spot: {
                        name: s.name,
                        city: s.city,
                        province: s.province,
                        level: s.level,
                        grade: s.level ? s.level.replace(' 级景区', '').replace('级景区', '') : '',
                        category: s.category,
                        group: s.group_name,
                        highlight: s.highlight,
                        intro: s.intro,
                        tags: s.tags || [],
                        projects: projects,
                        outdoor: s.outdoor,
                        lodging: s.lodging,
                        transport: s.transport,
                        note: s.capacity_note,
                        // 底栏优先展示人均区间；没有人均就退到门票区间，并标清楚口径
                        priceText: pv ? '¥' + pv.text : (tk ? '¥' + tk.text : ''),
                        priceUnit: pv || tk ? perPerson : '',
                        priceKind: pv ? 'pp' : (tk ? 'ticket' : ''),
                        initial: (s.name || '').slice(0, 1),
                        tone: i18n.toneOf(s.cluster),
                    },
                    caps: caps,
                    infos: infos,
                    feeNote: feeNote,
                    practical: practical,
                    practicalPending: practicalPending,
                    pendingText: i18n.t('d_pending_line', { n: practicalPending }),
                    facilities: s.facilities || [],
                    geo: geo,
                    navName: s.name,
                    navAddr: s.address || '',
                    sourceText: source ? i18n.t('d_source', { s: source }) : '',
                    infoNote: s.info_note || '',
                    wellness: buildWellness(s),
                    viewState: 'ready',
                });
                wx.setNavigationBarTitle({ title: s.name });
            })
            .catch((e) => {
                this.setData({ viewState: 'error', errorMsg: friendly(e) });
            });
    },

    onAskWellness() {
        const s = this.data.spot || {};
        wx.navigateTo({
            url: '/pages/form/form?mode=wellness&spotId=' + (this.data.id || '') +
                '&spotName=' + encodeURIComponent(s.name || ''),
        });
    },

    onNav() {
        const g = this.data.geo;
        if (!g) return;
        wx.openLocation({
            latitude: g.lat,
            longitude: g.lng,
            name: this.data.navName || '',
            address: this.data.navAddr || '',
            scale: 12,
            fail() {
                wx.showToast({ title: i18n.t('err_map'), icon: 'none' });
            },
        });
    },

    onWant() {
        const s = this.data.spot;
        const app = getApp();
        app.globalData.presetSpot = s
            ? { id: this.data.id, name: s.name, city: s.city, fitMin: 0, fitMax: 0 }
            : null;
        wx.navigateTo({
            url: '/pages/form/form?spotId=' + this.data.id + '&spotName=' + encodeURIComponent(s ? s.name : ''),
        });
    },

    // 详情页是"信息不准"反馈的主要来源。feedback 属于 tabBar 页，只能 switchTab，
    // 因此景区信息通过 globalData 传递，由 feedback 页 onShow 读取。
    onFeedback() {
        const s = this.data.spot;
        getApp().globalData.feedbackPreset = {
            scenicId: this.data.id,
            scenicName: s ? s.name : '',
        };
        wx.switchTab({ url: '/pages/feedback/feedback' });
    },

    handleRetry() {
        this.load(this.data.id);
    },
});

function friendly(e) {    if (!e) return i18n.t('err_load');
    if (e.code === '42P01') return i18n.t('err_table');
    if (e.code === '42501') return i18n.t('err_perm');
    return e.message || i18n.t('net_bad');
}

/* ---------- 康养信息卡（仅认证景区展示） ---------- */
const TAG_KEY = {
    '候鸟避暑': 'w_tag_summer', '冬季避寒': 'w_tag_winter', '温泉疗养': 'w_tag_spa',
    '禅修太极': 'w_tag_zen', '森林氧吧': 'w_tag_forest',
};
const ACC_KEY = {
    '全程平缓无台阶': 'w_acc_full', '核心区无障碍': 'w_acc_core', '部分需步行': 'w_acc_partial',
};

// 缺值分两种：已列进待核清单 → 显示「待核实」；根本没采集 → 直接不显示该行
// 「二级及以上」按等级实质判：三级/二级下的甲、乙等都属于二级以上，
// 漏掉「三级乙等」会把乌镇、西塘、美的鹭湖误判成「等级待核实」。
const LEVEL_OK = ['三级甲等', '三级乙等', '三级', '二级甲等', '二级乙等', '二级'];

// 把「几分钟 + 什么等级」翻成客户能直接用的判断，不显示档位代号
function reachText(minutes, level) {
    if (!minutes) return '';
    if (LEVEL_OK.indexOf(String(level || '')) < 0) return i18n.t('wd_level_pending');
    if (minutes <= 15) return i18n.t('wd_reach_15');
    if (minutes <= 30) return i18n.t('wd_reach_30');
    return i18n.t('wd_reach_far', { n: minutes });
}

function buildWellness(s) {
    if (!s || !s.is_wellness) return null;
    const review = s.wellness_review || [];
    const has = (x) => review.indexOf(x) >= 0;
    const unknown = i18n.t('wd_unknown');

    const rows = [
        {
            k: i18n.t('wd_hospital'),
            v: s.hospital_minutes
                ? (s.hospital_minutes + ' ' + i18n.t('wd_min') +
                   (s.hospital_name ? ' · ' + s.hospital_name : '') +
                   (s.hospital_level ? ' · ' + s.hospital_level : ' · ' + i18n.t('wd_level_pending')))
                : (has('到院车程') ? unknown : ''),
            // 有分钟数但没有等级 → E 档：照样显示距离，但标「等级待核实」
            pend: !s.hospital_minutes || !s.hospital_level,
        },
        {
            k: i18n.t('wd_reach'),
            v: reachText(s.hospital_minutes, s.hospital_level),
            pend: !s.hospital_minutes || !s.hospital_level,
        },
        {
            k: i18n.t('wd_access'),
            v: s.accessibility_level
                ? (ACC_KEY[s.accessibility_level] ? i18n.t(ACC_KEY[s.accessibility_level]) : s.accessibility_level)
                : (has('无障碍动线') ? unknown : ''),
            pend: !s.accessibility_level,
        },
        {
            k: i18n.t('wd_stay'),
            v: s.long_stay_support ? i18n.t('wd_yes') : (has('长住配套') ? unknown : i18n.t('wd_no')),
            pend: !s.long_stay_support && has('长住配套'),
        },
        {
            k: i18n.t('wd_soft'),
            v: s.soft_meal ? i18n.t('wd_yes') : (has('软食餐标') ? unknown : i18n.t('wd_no')),
            pend: !s.soft_meal,
        },
        {
            k: i18n.t('wd_clinic'),
            v: s.clinic ? i18n.t('wd_yes') : (has('医务室') ? unknown : i18n.t('wd_no')),
            pend: !s.clinic,
        },
        {
            k: i18n.t('wd_emerg'),
            v: has('紧急联系人') ? unknown : i18n.t('wd_no'),
            pend: has('紧急联系人'),
        },
    ].filter(function (x) { return x.v; });

    const tags = (s.wellness_tags || []).map(function (t) {
        return TAG_KEY[t] ? i18n.t(TAG_KEY[t]) : t;
    });

    return {
        tags: tags,
        rows: rows,
        pendingCount: rows.filter(function (x) { return x.pend; }).length,
        note: i18n.t('wd_pending_note'),
        ask: i18n.t('wd_ask'),
        monthly: s.monthly_price || 0,
    };
}
