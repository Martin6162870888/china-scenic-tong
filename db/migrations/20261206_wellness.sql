-- ============================================================
-- 银发康养模块 V2.0 · 数据结构迁移
-- 目标库：WorkBuddy 云数据库（PostgreSQL 兼容）
-- 日期：2026-12-06
-- 原则：只加不删；全部字段带默认值；脚本可重复执行
-- ============================================================

-- ── 1. 景区表：康养增量字段 ─────────────────────────────────
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS is_wellness        boolean      NOT NULL DEFAULT false;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS wellness_tags      text[]       NOT NULL DEFAULT '{}';
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS hospital_minutes   integer      DEFAULT NULL;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS hospital_name      text         DEFAULT NULL;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS accessibility_level text        DEFAULT NULL;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS long_stay_support  boolean      NOT NULL DEFAULT false;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS monthly_price      integer      DEFAULT NULL;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS soft_meal          boolean      NOT NULL DEFAULT false;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS clinic             boolean      NOT NULL DEFAULT false;
ALTER TABLE scenic_spots ADD COLUMN IF NOT EXISTS wellness_cert_until date        DEFAULT NULL;

COMMENT ON COLUMN scenic_spots.is_wellness IS '是否康养认证景区，用于专区过滤';
COMMENT ON COLUMN scenic_spots.wellness_tags IS '候鸟避暑/冬季避寒/温泉疗养/禅修太极/森林氧吧';
COMMENT ON COLUMN scenic_spots.hospital_minutes IS '到最近二级及以上医院车程（分钟），筛选阈值 15/30';
COMMENT ON COLUMN scenic_spots.accessibility_level IS '全程平缓无台阶/核心区无障碍/部分需步行';
COMMENT ON COLUMN scenic_spots.wellness_cert_until IS '认证有效期止，过期不展示认证标识';

-- ── 2. 需求单表：康养增量字段 ───────────────────────────────
-- 注意：真实表名为 leads（旧文档写的 demands 已作废）
ALTER TABLE leads ADD COLUMN IF NOT EXISTS demand_category text        NOT NULL DEFAULT '常规 B 端团建';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS customer_role   text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS stay_duration   text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS special_care    text[]      NOT NULL DEFAULT '{}';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS health_notes    text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS companion_type  text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS mobility        text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS route_id        integer     DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS source_channel  text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS org_name        text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS credit_code     text        DEFAULT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS invoice_type    text        DEFAULT NULL;

COMMENT ON COLUMN leads.health_notes IS '敏感个人信息：慢病/用药/饮食禁忌，落库即脱敏，仅专属顾问可见';
COMMENT ON COLUMN leads.source_channel IS '渠道码，取自小程序码 scene 的 wy_<code>_<batch>';

-- ── 3. 旅居线路 ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wellness_routes (
  id             serial PRIMARY KEY,
  scenic_id      integer NOT NULL,
  name           text    NOT NULL,
  days           integer NOT NULL DEFAULT 1,
  nights         integer NOT NULL DEFAULT 0,
  pickup         text    DEFAULT NULL,
  meal_standard  text    DEFAULT NULL,
  price_from     integer DEFAULT NULL,
  price_include  text    DEFAULT NULL,
  price_exclude  text    DEFAULT NULL,
  monthly_price  integer DEFAULT NULL,
  advance_days   integer NOT NULL DEFAULT 7,
  months         text    DEFAULT NULL,
  status         text    NOT NULL DEFAULT 'draft',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_routes_scenic ON wellness_routes (scenic_id, status);

-- ── 4. 康养认证 ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wellness_certs (
  id             serial PRIMARY KEY,
  scenic_id      integer NOT NULL,
  status         text    NOT NULL DEFAULT 'draft',  -- draft/submitted/reviewing/approved/rejected/expired
  items          jsonb   NOT NULL DEFAULT '{}',     -- 六项指标：{"flat":true,"wheelchair":true,...}
  submitter      text    DEFAULT NULL,
  reviewer       text    DEFAULT NULL,
  reviewed_at    timestamptz DEFAULT NULL,
  valid_until    date    DEFAULT NULL,
  reject_reason  text    DEFAULT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_certs_scenic ON wellness_certs (scenic_id, status);

-- ── 5. 机构客户 ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS org_accounts (
  id             serial PRIMARY KEY,
  org_name       text NOT NULL,
  credit_code    text DEFAULT NULL,
  invoice_type   text DEFAULT NULL,
  contact_name   text DEFAULT NULL,
  contact_phone  text DEFAULT NULL,
  owner          text DEFAULT NULL,
  level          text NOT NULL DEFAULT 'C',
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_org_credit ON org_accounts (credit_code) WHERE credit_code IS NOT NULL;

-- ── 6. 核验记录 ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wellness_assessments (
  id             serial PRIMARY KEY,
  scenic_id      integer NOT NULL,
  assessor       text DEFAULT NULL,
  assessed_at    timestamptz NOT NULL DEFAULT now(),
  score          integer DEFAULT NULL,
  notes          text DEFAULT NULL,
  photos         text[] NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_assess_scenic ON wellness_assessments (scenic_id, assessed_at DESC);

-- ── 7. 建议索引 ────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_scenic_wellness ON scenic_spots (cluster, is_wellness);
CREATE INDEX IF NOT EXISTS idx_scenic_hospital ON scenic_spots (hospital_minutes);
CREATE INDEX IF NOT EXISTS idx_leads_phone    ON leads (contact_phone, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_category ON leads (demand_category, created_at DESC);

-- ============================================================
-- 回滚（仅在必须时手工执行；默认回滚方式是下线入口，不动数据）
-- 注意：删列会丢数据，执行前必须全量备份。
--
-- ALTER TABLE leads DROP COLUMN IF EXISTS health_notes;
-- ALTER TABLE scenic_spots DROP COLUMN IF EXISTS wellness_cert_until;
-- DROP TABLE IF EXISTS wellness_assessments, org_accounts, wellness_certs, wellness_routes;
-- ============================================================
