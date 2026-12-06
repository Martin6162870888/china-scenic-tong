const api = require('../../utils/api');
const safeguard = require('../../utils/safeguard');
const i18n = require('../../utils/i18n');

const T_KEYS = [
    'f_title', 'f_desc', 'f_pre', 'f_change', 'f_card1', 'f_card2', 'f_card3', 'f_card4',
    'f_people', 'f_people_ph', 'f_unit_person', 'f_days', 'f_type', 'f_time', 'f_budget',
    'f_hotel', 'f_hotel_s', 'f_meal', 'f_meal_s', 'f_bus', 'f_bus_s', 'f_coach', 'f_coach_s',
    'f_cityfrom', 'f_cityfrom_ph', 'f_company', 'f_company_ph',
    'f_name', 'f_name_ph', 'f_phone', 'f_phone_ph', 'f_phone_intl', 'f_phone_intl_ph',
    'f_note_ph', 'f_agree', 'f_agree_link', 'f_agree_post', 'f_submit', 'f_submitting', 'f_foot',
    'err_people', 'err_people_max', 'err_cname', 'err_phone_bad', 'err_agree',
    'wf_title', 'wf_role', 'wf_stay', 'wf_care', 'wf_comp', 'wf_mobility',
    'wf_health', 'wf_health_ph', 'wf_health_note',
];

// 康养分支的选项：索引与中文提交值一一对应，界面只换显示语言
const W_ROLE = {
    zh: ['本人出行', '替父母预订', '机构组织者'],
    en: ['Myself', 'For my parents', 'As an organization'],
    fr: ['Pour moi-même', 'Pour mes parents', 'Pour une organisation'],
    es: ['Para mí', 'Para mis padres', 'Como organización'],
    ru: ['Для себя', 'Для родителей', 'Как организация'],
    ar: ['لنفسي', 'لوالديّ', 'كمنظّمة'],
};
const W_STAY = {
    zh: ['2-3天短途', '5-7天深度', '15天以上旅居'],
    en: ['2-3 days', '5-7 days', '15+ days'],
    fr: ['2-3 jours', '5-7 jours', '15 jours et plus'],
    es: ['2-3 días', '5-7 días', '15 días o más'],
    ru: ['2-3 дня', '5-7 дней', '15 дней и более'],
    ar: ['٢-٣ أيام', '٥-٧ أيام', '١٥ يوماً وأكثر'],
};
const W_CARE = {
    zh: ['随团医护', '低糖低盐餐', '无障碍大巴', '慢节奏不早起'],
    en: ['On-trip medic', 'Low-salt meals', 'Accessible coach', 'Slow pace'],
    fr: ['Médecin accompagnant', 'Repas peu salés', 'Autocar accessible', 'Rythme tranquille'],
    es: ['Médico acompañante', 'Comidas bajas en sal', 'Autobús accesible', 'Ritmo tranquilo'],
    ru: ['Медработник в группе', 'Малосольное питание', 'Доступный автобус', 'Спокойный темп'],
    ar: ['طبيب مرافق', 'وجبات قليلة الملح', 'حافلة مهيّأة', 'إيقاع هادئ'],
};
const W_COMP = {
    zh: ['不填', '配偶', '子女', '其他'],
    en: ['Skip', 'Spouse', 'Children', 'Other'],
    fr: ['Non précisé', 'Conjoint', 'Enfants', 'Autre'],
    es: ['Sin especificar', 'Cónyuge', 'Hijos', 'Otro'],
    ru: ['Не указывать', 'Супруг(а)', 'Дети', 'Другое'],
    ar: ['لا يهم', 'الزوج', 'الأبناء', 'آخر'],
};
const W_MOB = {
    zh: ['不填', '行动自如', '需搀扶', '需轮椅'],
    en: ['Skip', 'Independent', 'Needs support', 'Wheelchair'],
    fr: ['Non précisé', 'Autonome', "Besoin d'aide", 'Fauteuil roulant'],
    es: ['Sin especificar', 'Autónomo', 'Necesita apoyo', 'Silla de ruedas'],
    ru: ['Не указывать', 'Самостоятельно', 'Нужна поддержка', 'Кресло-коляска'],
    ar: ['لا يهم', 'يتحرك بحرية', 'يحتاج مساعدة', 'كرسي متحرك'],
};

function pick(table, lang) {
    return (table[lang] || table.en).slice();
}

Page({

    onPrivacy() {
        wx.navigateTo({ url: '/pages/privacy/privacy' });
    },

    onAgreeChange(e) {
        const v = e.detail.value || [];
        this.setData({ agreed: v.length > 0, errMsg: '' });
    },

    data: {
        t: {},
        rtl: false,
        days: [],
        types: [],
        budgets: [],
        months: [],
        dayIdx: 0,
        typeIdx: 0,   // 默认选中「团队建设」，团建是主力场景
        budgetIdx: 5,
        monthIdx: 0,

        phoneType: 'number',
        phoneMax: 11,
        phonePh: '',
        phoneLabel: '',
        peopleMin: 5,

        peopleCount: '',
        cityFrom: '',
        company: '',
        contactName: '',
        contactPhone: '',
        note: '',
        agreed: false,

        needHotel: true,
        needMeal: true,
        needBus: false,
        needCoach: false,

        preSpotId: 0,
        preSpotName: '',

        // 康养分支（mode=wellness 才显示）
        mode: '',
        roles: [],
        roleIdx: 0,
        stays: [],
        stayIdx: 0,
        cares: [],
        careOn: [],
        comps: [],
        compIdx: 0,
        mobs: [],
        mobIdx: 0,
        healthNotes: '',

        submitting: false,
        errMsg: '',
    },

    onLoad(query) {
        if (query && query.mode === 'wellness') this.setData({ mode: 'wellness' });
        if (query.spotId) {
            this.setData({
                preSpotId: Number(query.spotId) || 0,
                preSpotName: query.spotName ? decodeURIComponent(query.spotName) : '',
            });
        }
        const preset = getApp().globalData.presetSpot;
        if (preset && preset.name && !this.data.preSpotName) {
            this.setData({ preSpotId: preset.id || 0, preSpotName: preset.name });
        }
        this.applyLang();
    },

    onShow() {
        this.applyLang();
        const app = getApp();
        if (app && typeof app.applyTabBar === 'function') app.applyTabBar();
    },

    // 语言可能被改过：只换文案与枚举，不碰用户已填内容
    onLangChange() {
        this.applyLang();
    },

    applyLang() {
        const isZh = i18n.getLang() === 'zh';
        const lang = i18n.getLang();
        this.setData({
            t: i18n.page(T_KEYS),
            rtl: i18n.isRTL(),
            days: i18n.enumList('day'),
            types: i18n.enumList('type'),
            budgets: i18n.enumList('budget'),
            months: i18n.monthOptions(8),
            phoneType: isZh ? 'number' : 'text',
            phoneMax: isZh ? 11 : 24,
            phonePh: isZh ? i18n.t('f_phone_ph') : i18n.t('f_phone_intl_ph'),
            phoneLabel: isZh ? i18n.t('f_phone') : i18n.t('f_phone_intl'),
            peopleMin: isZh ? 5 : 1,
            roles: pick(W_ROLE, lang),
            stays: pick(W_STAY, lang),
            cares: pick(W_CARE, lang),
            comps: pick(W_COMP, lang),
            mobs: pick(W_MOB, lang),
        });
        wx.setNavigationBarTitle({ title: i18n.t('f_submit') });
    },

    onInput(e) {
        const key = e.currentTarget.dataset.key;
        const patch = {};
        patch[key] = e.detail.value;
        this.setData(patch);
    },

    onPick(e) {
        const key = e.currentTarget.dataset.key;
        const patch = {};
        patch[key] = Number(e.detail.value);
        this.setData(patch);
    },

    onSwitch(e) {
        const key = e.currentTarget.dataset.key;
        const patch = {};
        patch[key] = !!e.detail.value;
        this.setData(patch);
    },

    onCare(e) {
        const v = (e.detail.value || []).map((x) => Number(x));
        this.setData({ careOn: v });
    },

    onHealth(e) {
        this.setData({ healthNotes: e.detail.value || '' });
    },

    onClearSpot() {
        this.setData({ preSpotId: 0, preSpotName: '' });
        getApp().globalData.presetSpot = null;
    },

    submit() {
        if (this.data.submitting) return;

        const err = this.validate();
        if (err) {
            this.setData({ errMsg: err });
            wx.showToast({ title: err, icon: 'none' });
            return;
        }

        if (!this.data.agreed) {
            const msg = this.data.t.err_agree;
            this.setData({ errMsg: msg });
            wx.showToast({ title: msg, icon: 'none' });
            return;
        }

        // 官方隐私授权：后台配置了《用户隐私保护指引》会弹微信官方弹窗；
        // 未配置或基础库过低时直接放行，避免因平台配置缺失卡死提交
        const go = () => this.doSubmit();
        if (typeof wx.requirePrivacyAuthorize === 'function') {
            wx.requirePrivacyAuthorize({ success: go, fail: go });
        } else {
            go();
        }
    },

    async doSubmit() {
        // 本地规则 + 微信内容安全（若后台代理已配置）：任一判风险即拦截
        const g = await safeguard.checkAll([this.data.note || '', this.data.healthNotes || '']);
        if (!g.ok) {
            this.setData({ errMsg: g.reason });
            wx.showToast({ title: g.reason, icon: 'none' });
            return;
        }
        this._checkStatus = g.status;

        this.setData({ submitting: true, errMsg: '' });

        const budgetZh = i18n.enumToZh('budget', this.data.budgetIdx);
        const budgetLast = i18n.enumList('budget').length - 1;
        const month = this.data.months[this.data.monthIdx] || { v: '时间未定', label: '' };
        const typeZh = i18n.enumToZh('type', this.data.typeIdx);

        const payload = {
            contact_name: this.data.contactName.trim(),
            contact_phone: this.data.contactPhone.trim(),
            company: this.data.company.trim() || null,
            people_count: Number(this.data.peopleCount) || null,
            days: this.data.dayIdx + 1,
            budget: this.data.budgetIdx === budgetLast ? '还没定，先看方案' : '人均 ' + budgetZh,
            travel_month: month.v,
            activity_type: typeZh,
            city_from: this.data.cityFrom.trim() || null,
            scenic_id: this.data.preSpotId || null,
            scenic_name: this.data.preSpotName || null,
            need_hotel: this.data.needHotel,
            need_meal: this.data.needMeal,
            need_bus: this.data.needBus,
            need_coach: this.data.needCoach,
            note: this.data.note.trim() || null,
            content_check: this._checkStatus || 'local',
        };

        if (this.data.mode === 'wellness') {
            payload.demand_category = '银发康养定制';
            payload.customer_role = W_ROLE.zh[this.data.roleIdx] || '';
            payload.stay_duration = W_STAY.zh[this.data.stayIdx] || '';
            payload.special_care = this.data.careOn.map((i) => W_CARE.zh[i]).filter(Boolean);
            payload.companion_type = this.data.compIdx ? W_COMP.zh[this.data.compIdx] : null;
            payload.mobility = this.data.mobIdx ? W_MOB.zh[this.data.mobIdx] : null;
            payload.health_notes = (this.data.healthNotes || '').trim() || null;
        } else {
            payload.demand_category = '常规 B 端团建';
        }

        api.createLead(payload)
            .then(() => {
                const phone = this.data.contactPhone.trim();
                const masked = phone.length > 7 ? phone.slice(0, 3) + '****' + phone.slice(-4) : phone;
                // 本地留档，供「我的需求」页回看，存脱敏号
                try {
                    const list = wx.getStorageSync('demands') || [];
                    list.unshift({
                        created: Date.now(),
                        name: this.data.contactName.trim(),
                        phone: masked,
                        city: this.data.cityFrom.trim(),
                        peopleText: this.data.peopleCount || '',
                        type: typeZh,
                        date: month.v,
                        fromKey: 'from_full',
                    });
                    wx.setStorageSync('demands', list.slice(0, 20));
                } catch (err) {
                    // 存储失败不影响提交结果
                }
                this.setData({ submitting: false });
                wx.redirectTo({
                    url: '/pages/success/success?phone=' + encodeURIComponent(masked) + '&name=' + encodeURIComponent(this.data.contactName.trim()),
                });
            })
            .catch((e) => {
                this.setData({ submitting: false, errMsg: friendly(e) });
                wx.showToast({ title: i18n.t('err_submit'), icon: 'none' });
            });
    },

    validate() {
        const t = this.data.t;
        const isZh = i18n.getLang() === 'zh';
        const phone = this.data.contactPhone.trim();
        const phoneOk = isZh ? /^1[3-9]\d{9}$/.test(phone) : /^[+\d][\d\s\-()]{5,23}$/.test(phone);
        if (!phoneOk) return t.err_phone_bad;
        // 康养分支走极简留资：只保留手机号，其余由顾问电话补齐（PRD FR-05 / AC-01）
        if (this.data.mode === 'wellness') return '';
        const min = this.data.peopleMin;
        const people = Number(this.data.peopleCount);
        if (!people || people < min) return t.err_people;
        if (people > 5000) return t.err_people_max;
        if (!this.data.contactName.trim()) return t.err_cname;
        return '';
    },
});

function friendly(e) {
    if (!e) return i18n.t('err_submit');
    if (e.code === '42P01') return i18n.t('err_table');
    if (e.code === '42501') return i18n.t('err_submit_perm');
    return e.message || i18n.t('net_bad');
}
