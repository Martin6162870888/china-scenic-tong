-- ============================================================
-- 银发康养模块 V2.0 · 云数据库迁移
-- 目标：WorkBuddy 云服务 PostgreSQL（应用 wbapp_pginZrpciCGEaj7IwmxbEq）
-- 日期：2026-12-06
-- 原则：只加不删；新增列全部带默认值；语句可重复执行（IF NOT EXISTS）
-- 执行方式：workbuddy_cloudservice_db_exec_sql，mode=migrate，一次一条
-- ============================================================

-- ── 1. 景区表：康养增量字段（实测表结构：scenic_spots，RLS 已开）──────
ALTER TABLE scenic_spots
  ADD COLUMN IF NOT EXISTS is_wellness         boolean  NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wellness_tags       text[]   NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS hospital_minutes    integer,
  ADD COLUMN IF NOT EXISTS hospital_name       text,
  ADD COLUMN IF NOT EXISTS accessibility_level text,
  ADD COLUMN IF NOT EXISTS long_stay_support   boolean  NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS monthly_price       integer,
  ADD COLUMN IF NOT EXISTS soft_meal           boolean  NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS clinic              boolean  NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wellness_cert_until date;

-- ── 2. 需求单：康养增量字段（实测表结构：leads，RLS 已开）────────────
ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS demand_category text    NOT NULL DEFAULT '常规 B 端团建',
  ADD COLUMN IF NOT EXISTS customer_role   text,
  ADD COLUMN IF NOT EXISTS stay_duration   text,
  ADD COLUMN IF NOT EXISTS special_care    text[]  NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS health_notes    text,
  ADD COLUMN IF NOT EXISTS companion_type  text,
  ADD COLUMN IF NOT EXISTS mobility        text,
  ADD COLUMN IF NOT EXISTS route_id        bigint,
  ADD COLUMN IF NOT EXISTS source_channel  text,
  ADD COLUMN IF NOT EXISTS org_name        text,
  ADD COLUMN IF NOT EXISTS credit_code     text,
  ADD COLUMN IF NOT EXISTS invoice_type    text;

-- ── 3. 旅居线路（小程序可读，客户端不可写）──────────────────────────
CREATE TABLE IF NOT EXISTS wellness_routes (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scenic_id      bigint NOT NULL,
  name           text   NOT NULL,
  days           integer NOT NULL DEFAULT 1,
  nights         integer NOT NULL DEFAULT 0,
  pickup         text,
  meal_standard  text,
  price_from     integer,
  price_include  text,
  price_exclude  text,
  monthly_price  integer,
  advance_days   integer NOT NULL DEFAULT 7,
  months         text,
  status         text   NOT NULL DEFAULT 'draft',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- ── 4. 康养认证（仅后台，server-only）──────────────────────────────
CREATE TABLE IF NOT EXISTS wellness_certs (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scenic_id     bigint NOT NULL,
  status        text   NOT NULL DEFAULT 'draft',
  items         jsonb  NOT NULL DEFAULT '{}',
  submitter     text,
  reviewer      text,
  reviewed_at   timestamptz,
  valid_until   date,
  reject_reason text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── 5. 机构客户（仅后台，server-only）─────────────────────────────
CREATE TABLE IF NOT EXISTS org_accounts (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_name      text NOT NULL,
  credit_code   text,
  invoice_type  text,
  contact_name  text,
  contact_phone text,
  owner         text,
  level         text NOT NULL DEFAULT 'C',
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── 6. 核验记录（仅后台，server-only）─────────────────────────────
CREATE TABLE IF NOT EXISTS wellness_assessments (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scenic_id   bigint NOT NULL,
  assessor    text,
  assessed_at timestamptz NOT NULL DEFAULT now(),
  score       integer,
  notes       text,
  photos      text[] NOT NULL DEFAULT '{}'
);

-- ── 7. 索引 ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_scenic_wellness ON scenic_spots (cluster, is_wellness);
CREATE INDEX IF NOT EXISTS idx_scenic_hospital ON scenic_spots (hospital_minutes);
CREATE INDEX IF NOT EXISTS idx_leads_category  ON leads (demand_category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_routes_scenic   ON wellness_routes (scenic_id, status);

-- ── 8. 权限与 RLS ─────────────────────────────────────────────
-- 8.1 线路：小程序只读（公开目录型），只放已上架的行
ALTER TABLE wellness_routes ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.wellness_routes TO authenticated, anon;
DROP POLICY IF EXISTS wellness_routes_read_all ON wellness_routes;
CREATE POLICY wellness_routes_read_all ON wellness_routes FOR SELECT TO authenticated, anon USING (status = 'online');

-- 8.2 其余三张：server-only，只开 RLS、不建策略、不授权
ALTER TABLE wellness_certs ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE wellness_assessments ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 回滚（默认不执行；删列会丢数据，需先全量备份）
-- ALTER TABLE leads DROP COLUMN IF EXISTS health_notes;
-- ALTER TABLE scenic_spots DROP COLUMN IF EXISTS wellness_cert_until;
-- DROP TABLE IF EXISTS wellness_assessments, org_accounts, wellness_certs, wellness_routes;
-- ============================================================
