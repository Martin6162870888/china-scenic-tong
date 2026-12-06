// 多语种运行时：语言状态、文案取值、业务枚举本地化。
// 设计约束：提交给后端的枚举值始终是中文原文（运营后台按中文筛选），
// 只有界面上显示的那一层随语言变化。这样切语言不会污染已有数据。

const { LANGS, DICT } = require('./dict');

const STORE_KEY = 'scenic_lang';
const FALLBACK = 'zh';

let cur = FALLBACK;

// ---------- 语言状态 ----------

function supported(code) {
    return !!(code && DICT[code]);
}

function langMeta(code) {
    const v = code || cur;
    for (let i = 0; i < LANGS.length; i++) {
        if (LANGS[i].v === v) return LANGS[i];
    }
    return LANGS[0];
}

// 首次启动跟随系统语言：命中就跟随，没命中落回中文
function detect() {
    try {
        const info = wx.getSystemInfoSync();
        const raw = String(info.language || 'zh_CN').toLowerCase();
        const code = raw.split(/[-_]/)[0];
        if (supported(code)) return code;
    } catch (e) {
        // 取不到系统语言就按中文
    }
    return FALLBACK;
}

function getLang() {
    return cur;
}

function setLang(code) {
    if (supported(code)) cur = code;
    return cur;
}

// 从本地存储恢复；没有记录则用系统语言
function restore() {
    let saved = '';
    try {
        saved = wx.getStorageSync(STORE_KEY) || '';
    } catch (e) {
        saved = '';
    }
    cur = supported(saved) ? saved : detect();
    return cur;
}

function persist(code) {
    try {
        wx.setStorageSync(STORE_KEY, code);
    } catch (e) {
        // 存储失败不影响本次会话
    }
}

function isRTL(code) {
    return !!langMeta(code).rtl;
}

// ---------- 文案取值 ----------

function t(key, vars) {
    const own = DICT[cur] || {};
    let s = own[key];
    if (s === undefined) s = DICT.en[key];
    if (s === undefined) s = DICT.zh[key];
    if (s === undefined) return key;
    if (!vars) return s;
    return String(s).replace(/\{(\w+)\}/g, function (m, k) {
        if (vars[k] === undefined) return m;
        let v = String(vars[k]);
        // 阿拉伯语是 RTL 上下文：纯数字或数字区间会被 bidi 反转（50-100 显示成 100-50），
        // 用 U+202A / U+202C 把这段强制成 LTR，读起来才符合预期
        if (cur === 'ar' && /^[\d¥$+\-–.,\s]+$/.test(v)) {
            v = '\u202A' + v + '\u202C';
        }
        return v;
    });
}

// 页面用：page(['brand','i_title']) → {brand:'…', i_title:'…'}
function page(keys) {
    const out = {};
    (keys || []).forEach(function (k) {
        out[k] = t(k);
    });
    return out;
}

// ---------- 业务枚举 ----------
// 与后端/运营后台口径一致，中文永远是第 0 位（提交值）

const ENUM = {
    zh: {
        people: ['10 人以内', '10-30 人', '30-50 人', '50-100 人', '100-200 人', '200-500 人', '500 人以上'],
        budget: ['300 元以内', '300-600 元', '600-1000 元', '1000-2000 元', '2000 元以上', '还没定，先看方案'],
        type: ['团队建设', '年会 / 总结会', '新品发布 / 路演', '客户答谢会', '训练营 / 沙龙', '内容拍摄', '家庭日 / 亲子', '研学 / 党建', '其他'],
        day: ['1 天（当天往返）', '2 天 1 夜', '3 天 2 夜', '4 天及以上'],
    },
    en: {
        people: ['Up to 10', '10-30', '30-50', '50-100', '100-200', '200-500', '500+'],
        budget: ['Under ¥300', '¥300-600', '¥600-1,000', '¥1,000-2,000', 'Above ¥2,000', 'Not decided yet'],
        type: ['Team building', 'Annual meeting', 'Product launch', 'Client appreciation', 'Workshop / salon', 'Content shoot', 'Family day', 'Study tour / party building', 'Other'],
        day: ['1 day (day trip)', '2 days, 1 night', '3 days, 2 nights', '4 days or more'],
    },
    fr: {
        people: ["Jusqu'à 10", '10-30', '30-50', '50-100', '100-200', '200-500', 'Plus de 500'],
        budget: ['Moins de 300 ¥', '300-600 ¥', '600-1 000 ¥', '1 000-2 000 ¥', 'Plus de 2 000 ¥', 'Pas encore décidé'],
        type: ['Team building', 'Réunion annuelle', 'Lancement produit', 'Journée clients', 'Séminaire / atelier', 'Tournage de contenus', 'Journée famille', "Voyage d'étude", 'Autre'],
        day: ['1 jour (aller-retour)', '2 jours, 1 nuit', '3 jours, 2 nuits', '4 jours et plus'],
    },
    es: {
        people: ['Hasta 10', '10-30', '30-50', '50-100', '100-200', '200-500', 'Más de 500'],
        budget: ['Menos de ¥300', '¥300-600', '¥600-1.000', '¥1.000-2.000', 'Más de ¥2.000', 'Aún no decidido'],
        type: ['Team building', 'Reunión anual', 'Lanzamiento de producto', 'Evento de clientes', 'Taller / salón', 'Rodaje de contenido', 'Día familiar', 'Viaje de estudios', 'Otro'],
        day: ['1 día (ida y vuelta)', '2 días, 1 noche', '3 días, 2 noches', '4 días o más'],
    },
    ru: {
        people: ['До 10', '10-30', '30-50', '50-100', '100-200', '200-500', 'Более 500'],
        budget: ['До ¥300', '¥300-600', '¥600-1000', '¥1000-2000', 'Свыше ¥2000', 'Ещё не решили'],
        type: ['Тимбилдинг', 'Годовое совещание', 'Презентация продукта', 'Мероприятие для клиентов', 'Воркшоп / салон', 'Съёмка контента', 'Семейный день', 'Учебная поездка', 'Другое'],
        day: ['1 день (без ночёвки)', '2 дня, 1 ночь', '3 дня, 2 ночи', '4 дня и более'],
    },
    ar: {
        // 用「من … إلى …」而不是「50-100」：RTL 上下文里连字符区间会被 bidi 反转成 100-50
        people: ['حتى ١٠', 'من ١٠ إلى ٣٠', 'من ٣٠ إلى ٥٠', 'من ٥٠ إلى ١٠٠', 'من ١٠٠ إلى ٢٠٠', 'من ٢٠٠ إلى ٥٠٠', 'أكثر من ٥٠٠'],
        budget: ['أقل من ¥٣٠٠', 'من ¥٣٠٠ إلى ٦٠٠', 'من ¥٦٠٠ إلى ١٠٠٠', 'من ¥١٠٠٠ إلى ٢٠٠٠', 'أكثر من ¥٢٠٠٠', 'لم يُحدد بعد'],
        type: ['بناء الفريق', 'الاجتماع السنوي', 'إطلاق منتج', 'تكريم العملاء', 'ورشة / صالون', 'تصوير محتوى', 'يوم العائلة', 'رحلة دراسية', 'أخرى'],
        day: ['يوم واحد (ذهاب وعودة)', 'يومان وليلة', '٣ أيام وليلتان', '٤ أيام أو أكثر'],
    },
    id: {
        people: ['Hingga 10', '10-30', '30-50', '50-100', '100-200', '200-500', 'Lebih dari 500'],
        budget: ['Di bawah ¥300', '¥300-600', '¥600-1.000', '¥1.000-2.000', 'Di atas ¥2.000', 'Belum diputuskan'],
        type: ['Team building', 'Rapat tahunan', 'Peluncuran produk', 'Apresiasi klien', 'Lokakarya / salon', 'Syuting konten', 'Hari keluarga', 'Wisata edukasi', 'Lainnya'],
        day: ['1 hari (pulang pergi)', '2 hari 1 malam', '3 hari 2 malam', '4 hari atau lebih'],
    },
    mn: {
        people: ['10 хүртэл', '10-30', '30-50', '50-100', '100-200', '200-500', '500-аас дээш'],
        budget: ['¥300-аас доош', '¥300-600', '¥600-1000', '¥1000-2000', '¥2000-аас дээш', 'Хараахан шийдээгүй'],
        type: ['Багийн бүрдүүлэлт', 'Жилийн уулзалт', 'Бүтээгдэхүүний нээлт', 'Харилцагчид талархах', 'Сургалт / салон', 'Контент зураг авалт', 'Гэр бүлийн өдөр', 'Сургалт аялал', 'Бусад'],
        day: ['1 өдөр (очиж ирэх)', '2 өдөр 1 шөнө', '3 өдөр 2 шөнө', '4 ба түүнээс дээш өдөр'],
    },
};

// 后端返回的中文值 → 当前语言文案。找不到就原样返回，不丢信息。
function zhToLabel(kind, zhValue) {
    const table = ENUM.zh[kind];
    if (!table) return zhValue;
    const idx = table.indexOf(zhValue);
    if (idx < 0) return zhValue;
    const mine = (ENUM[cur] && ENUM[cur][kind]) || table;
    return mine[idx] || zhValue;
}

// 当前语言的选项数组（picker / tab 用）
function enumList(kind) {
    return ((ENUM[cur] && ENUM[cur][kind]) || ENUM.zh[kind] || []).slice();
}

// 当前语言选项 → 中文提交值（下标一一对应，永不越界）
function enumToZh(kind, idx) {
    const table = ENUM.zh[kind] || [];
    return table[Number(idx) || 0] || table[0] || '';
}

// ---------- 区域 ----------
// 顺序即首页排布；zh 为后端字段值，tone 为配色

const CLUSTER_DEF = [
    { zh: '长三角', labelKey: 'c_yrd', descKey: 'cd_yrd', tone: 'c1' },
    { zh: '珠三角', labelKey: 'c_prd', descKey: 'cd_prd', tone: 'c3' },
    { zh: '京津冀', labelKey: 'c_bth', descKey: 'cd_bth', tone: 'c2' },
    { zh: '成渝', labelKey: 'c_cy', descKey: 'cd_cy', tone: 'c4' },
    { zh: '其他区域', labelKey: 'c_other', descKey: 'cd_other', tone: 'c5' },
];

function clusters() {
    return CLUSTER_DEF.map(function (c) {
        return { key: c.zh, label: t(c.labelKey), desc: t(c.descKey), tone: c.tone, count: 0 };
    });
}

function clusterLabel(zhValue) {
    for (let i = 0; i < CLUSTER_DEF.length; i++) {
        if (CLUSTER_DEF[i].zh === zhValue) return t(CLUSTER_DEF[i].labelKey);
    }
    return zhValue;
}

// 列表页顶部区域 tab：{v: 后端值, label: 显示}
function clusterTabs() {
    const out = [{ v: '全部', label: t('c_all') }];
    CLUSTER_DEF.forEach(function (c) {
        out.push({ v: c.zh, label: t(c.labelKey) });
    });
    return out;
}

// 按后端 cluster 值取配色，不随语言变
function toneOf(cluster) {
    for (let i = 0; i < CLUSTER_DEF.length; i++) {
        if (CLUSTER_DEF[i].zh === cluster) return CLUSTER_DEF[i].tone;
    }
    return 'c5';
}

// ---------- 月份 ----------
// 提交值保持「YYYY 年 M 月」不变（后端与后台都按这个口径存），只本地化显示

function monthOptions(count) {
    const n = count || 8;
    const now = new Date();
    const out = [];
    for (let i = 0; i < n; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
        const y = d.getFullYear();
        const m = d.getMonth() + 1;
        out.push({
            v: y + ' 年 ' + m + ' 月',
            label: cur === 'zh' ? (y + ' 年 ' + m + ' 月') : t('mon_fmt', { y: y, m: m < 10 ? '0' + m : m }),
        });
    }
    out.push({ v: '时间未定', label: t('mon_undecided') });
    return out;
}

function monthLabel(zhValue) {
    if (!zhValue) return '';
    if (cur === 'zh') return zhValue;
    if (zhValue === '时间未定') return t('mon_undecided');
    const m = /(\d{4})\s*年\s*(\d{1,2})\s*月/.exec(zhValue);
    if (!m) return zhValue;
    return t('mon_fmt', { y: m[1], m: m[2].length < 2 ? '0' + m[2] : m[2] });
}

module.exports = {
    LANGS: LANGS,
    getLang: getLang,
    setLang: setLang,
    restore: restore,
    persist: persist,
    isRTL: isRTL,
    langMeta: langMeta,
    t: t,
    page: page,
    enumList: enumList,
    enumToZh: enumToZh,
    zhToLabel: zhToLabel,
    clusters: clusters,
    clusterLabel: clusterLabel,
    clusterTabs: clusterTabs,
    toneOf: toneOf,
    monthOptions: monthOptions,
    monthLabel: monthLabel,
};
