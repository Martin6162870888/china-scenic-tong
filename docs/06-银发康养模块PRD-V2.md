# 06 · 银发康养模块 PRD V2.0（开发版）

> 源文档：`景区游玩通_银发康养模块PRD.docx`（V2.0，2026-12-06）
> 本文件是给开发直接照着做的工作版：页面、字段、接口、状态、验收都在这里，与 Word 版一一对应。

---

## 1. 为什么做这个模块

- **人口**：截至 2025 年底，60 岁及以上 3.2 亿人，占总人口 23.0%；银发经济规模约 7 万亿元（约占 GDP 6%），2035 年预计突破 30 万亿元。
- **政策**：2026 年 1 月国办《加快培育服务消费新增长点工作方案》把「旅居服务」列为 6 个重点领域之一。
- **缺口**：旅居市场潜在需求约 6 亿人次、规模近 3 万亿元，但景区侧的「适老化承载能力」几乎没有结构化数据。
- **我们的位置**：已有 1205 家景区 + 承载能力字段（会议室、床位、餐位、交通），只需增量补康养维度，就能把企业团建的 B 端能力复用到银发旅居。

**一句话**：把「这家景区接不接得住一群老人」变成可筛选、可核实、可交付的数据。

## 2. 三类用户与决策链

| 角色 | 画像 | 最在意 | 必须提供 |
|---|---|---|---|
| 子女代订 | 30–45 岁，异地 | 医疗半径、无障碍、可托付 | 医疗车程、无障碍等级、代订标记 |
| 活力老人自用 | 55–70 岁，退休 5 年内 | 气候、同伴、慢节奏、价格透明 | 大字号、语音/电话入口、包月价 |
| 机构组织者 | 老年大学、退休办、工会、商会 | 合规发票、医护、执行可控 | 团体单、名单导入、合同开票口径 |

## 3. 目标与非目标

- **目标**：入口 → 筛选 → 详情 → 需求单 → 顾问跟进，全链路可获客、可度量、可交付。
- **不做**：在线支付与实时库存、医疗建议、独立 App、以平台名义承接包价旅游业务。
- **边界**：平台交付「匹配 + 对接 + 方案」，接待由有资质的景区与地接社执行。

## 4. 页面清单（新增 2 个、改造 3 个）

| 页面 | 路径 | 类型 | 改造点 |
|---|---|---|---|
| 首页 | `pages/index/index` | 改造 | 首屏加康养入口卡片 |
| 康养聚合页 | `pages/wellness/index` | 新增 | 双 Tab + 筛选 + 列表（复用 list 卡片与分页） |
| 线路详情 | `pages/wellness/route` | 新增 | 行程、含/不含、档期（复用 detail 骨架） |
| 景区详情 | `pages/detail/detail` | 改造 | 插入康养参数卡片 |
| 需求单 | `pages/form/form` | 改造 | `mode=wellness` 分支，追加康养字段 |
| 我的需求 | `pages/mine/mine` | 改造 | 按需求大类分组显示 |
| 后台 | 认证 / 线路视图 | 新增 | 提报审核、线路发布 |

## 5. 功能清单与验收

| 编号 | 功能 | 优先级 | 验收标准 |
|---|---|---|---|
| FR-01 | 首页康养入口 | P0 | 首屏可见，点击进聚合页并上报埋点 |
| FR-02 | 聚合页双 Tab | P0 | 家庭/个人与团体切换后筛选状态保留 |
| FR-03 | 康养筛选器 | P0 | 场景/设施/医疗/长住四维可组合，结果数与后台一致 |
| FR-04 | 详情康养卡片 | P0 | 医疗车程、无障碍等级、长住支持外露 |
| FR-05 | 适老化需求单 | P0 | 三步内可提交；只填手机号也能提交 |
| FR-06 | 健康字段（选填） | P0 | 全部非必填，未填不阻断；落库即脱敏 |
| FR-07 | 一对一顾问 | P0 | 一键拨号可用，非工作时段给留言提示 |
| FR-08 | 认证审核 | P0 | 提报→初审→核验→通过全流程留痕 |
| FR-09 | 旅居线路 | P1 | 可发布，可带参进入需求单 |
| FR-10 | 机构团体单 | P1 | ≥20 人出现团体字段，可粘贴名单 |
| FR-11 | 渠道归因 | P0 | `scene` 落库 `source_channel`，后台可分组 |
| FR-12 | 红黑榜资料包 | P1 | 授权手机号后可查看，留资进线索池 |

## 6. 数据模型

### 6.1 `scenic_spots` 增量字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `is_wellness` | Boolean | 是否康养认证景区 |
| `wellness_tags` | Array | 候鸟避暑 / 冬季避寒 / 温泉疗养 / 禅修太极 / 森林氧吧 |
| `hospital_minutes` | Integer | 到最近二级及以上医院车程（分钟） |
| `hospital_name` | String | 最近医院名称 |
| `accessibility_level` | Enum | 全程平缓无台阶 / 核心区无障碍 / 部分需步行 |
| `long_stay_support` | Boolean | 是否支持 7 天以上长住 |
| `monthly_price` | Integer | 包月参考价（元/人/月，可空） |
| `soft_meal` | Boolean | 是否可提供软食/低糖低盐餐 |
| `clinic` | Boolean | 是否有医务室或签约卫生院 |
| `wellness_cert_until` | Date | 认证有效期止 |

> 全部可空并有默认值；前端做存在性判断，不能假设字段一定返回。

### 6.2 需求单：真实表名是 `leads`

现有小程序写的是 `leads`，本文及 Word 版的「需求单」都指它（旧稿写 `demands`，开发按 `leads`）。

| 字段 | 类型 | 说明 |
|---|---|---|
| `demand_category` | Enum | 常规 B 端团建 / 银发康养定制 |
| `customer_role` | Enum | 本人出行 / 替父母预订 / 机构组织者 |
| `stay_duration` | Enum | 2–3 天短途 / 5–7 天深度 / 15 天以上旅居 |
| `special_care` | Array | 随团医护 / 低糖低盐餐 / 无障碍大巴 / 慢节奏不早起 |
| `health_notes` | String（选填） | 慢病照护或饮食禁忌，后台脱敏 |
| `source_channel` | String | 渠道码（scene 解析） |
| `route_id` | Integer | 意向线路（可空） |
| `org_name` `credit_code` `invoice_type` | String | 团体单专用，≥20 人时才出现 |

### 6.3 新增四张表

| 表 | 主要字段 |
|---|---|
| `wellness_routes` | id, scenic_id, name, days, nights, pickup, meal_standard, price_from, price_include, price_exclude, monthly_price, advance_days, months, status |
| `wellness_certs` | id, scenic_id, status, items, submitter, reviewer, reviewed_at, valid_until, reject_reason |
| `org_accounts` | id, org_name, credit_code, invoice_type, contact_name, contact_phone, owner, level |
| `wellness_assessments` | id, scenic_id, assessor, assessed_at, score, notes, photos |

**迁移注意**

- 新增字段必须带默认值；`admin/cloudsync.js` 与本地 `store.json` 的映射同步改，否则同步会丢字段。
- 权限沿用：小程序只读景区与线路、只写 `leads`；认证表与机构表仅后台可写。
- 索引：`scenic_spots(cluster, is_wellness)`、`scenic_spots(hospital_minutes)`、`wellness_routes(scenic_id, status)`、`leads(contact_phone, created_at)`。
- 回滚只下线入口，不删列。

## 7. 接口

小程序直连云数据库（读 `scenic_spots` / `wellness_routes`，写 `leads`），不走平台 REST；后台 REST 供运营使用。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/wellness/scenics` | 康养景区列表（page/size/status/cert） |
| POST | `/api/wellness/cert` | 提报认证 |
| POST | `/api/wellness/cert/:id/review` | 审核（approve/reject + reason） |
| GET | `/api/wellness/routes` | 线路列表 |
| POST | `/api/wellness/routes` | 新建/更新线路 |
| GET | `/api/leads?demand_category=wellness` | 康养线索 |
| POST | `/api/leads/:id/assign` | 派单 |

写接口沿用会话鉴权 + `logAudit`，新增动作必须写审计。

## 8. 状态与权限

- 需求单：`new → assigned → contacted → quoted → won`；任一状态可转 `lost`，转 lost 必须填原因。
- 认证：`draft → submitted → reviewing → approved / rejected → expired`；到期自动 `expired`，小程序同时去掉认证标识。

| 角色 | 查看 | 编辑 | 审核 | 导出 |
|---|---|---|---|---|
| 管理员 | 全部 | 全部 | 认证、账号 | 可 |
| 运营 | 景区/认证/线路/线索 | 景区/认证/线路 | 认证初审 | 可 |
| 机构顾问 | 本人名下团体单 | 跟进记录 | — | 仅本人 |
| 会务顾问 | 本人名下线索 | 跟进记录 | — | 仅本人 |

## 9. 适老化与多语种

- 正文 ≥16px，关键参数 ≥18px；对比度 ≥4.5:1；点击区 ≥44×44px；主流程 ≤3 步。
- 状态不能只靠颜色区分，须配图标或文字。
- 6 语种（中/英/法/俄/西/阿）沿用现有 dict；新增文案禁止硬编码；康养文案已补中英法，俄/西/阿暂回落英文，由运营复核后补齐。
- 提交值仍为中文原文（`enumToZh`），阿语 RTL 与数字方向按既有规则。

## 10. 埋点

`wellness_entry_click` / `wellness_tab_switch` / `wellness_filter_apply` / `wellness_detail_view` / `wellness_form_start` / `wellness_form_submit` / `wellness_call_click` / `lead_assign`

漏斗口径：曝光 → 点击 → 列表 → 详情（≥3s）→ 表单 → 提交（手机号去重，北极星）→ 首响 → 方案 → 成交。

## 11. 里程碑

| 阶段 | 时间 | 交付 |
|---|---|---|
| M1 | 第 1–2 周 | P0 功能完成，内部联调跑通全链路 |
| M2 | 第 3 周 | 200 家 P0 景区字段可用，灰度 10% |
| M3 | 第 4 周 | 灰度 50%，核对归因与首响 |
| M4 | 第 5–6 周 | 全量，团体单与线路上线 |

止损线：灰度期表单完成率 <35%，或首响 >2 小时，暂停放量先修链路。

## 12. 风险与待决策

| 风险 | 应对 |
|---|---|
| 健康信息属敏感个人信息 | 单独同意 + 最小必要 + 脱敏 + 留存期限 + 可删除 |
| 适老数据不实 | 双人核验 + 12 个月有效期 + 投诉即下架 |
| 有单无货 | 先做 200 家 P0 景区，线路锁档期再放量 |
| 机构合规 | 运营统一签约开票，前台不做承诺 |

待业务拍板：认证由谁审、健康信息留存期限、机构是否自助注册、线路是否自营（旅行社资质）、包月定价权归属。

## 13. 枚举字典

| 字段 | 中文提交值 | 英文键 |
|---|---|---|
| `customer_role` | 本人出行 / 替父母预订 / 机构组织者 | self / parent / org |
| `stay_duration` | 2–3 天短途 / 5–7 天深度 / 15 天以上旅居 | short / deep / long |
| `special_care` | 随团医护 / 低糖低盐餐 / 无障碍大巴 / 慢节奏不早起 | medic / diet / bus / slow |
| `wellness_tags` | 候鸟避暑 / 冬季避寒 / 温泉疗养 / 禅修太极 / 森林氧吧 | summer / winter / spa / zen / forest |
| `accessibility_level` | 全程平缓无台阶 / 核心区无障碍 / 部分需步行 | full / core / partial |
| `demand_category` | 常规 B 端团建 / 银发康养定制 | b2b / wellness |

## 14. 小程序审核与合规自查

提审前逐条过：

| 项 | 要求 |
|---|---|
| 服务类目 | 「旅游服务 / 景点门票」需与营业执照经营范围匹配；页面禁止医疗诊断、用药建议、疗效承诺 |
| 内容安全 | 备注、反馈、名单中的用户文字必须过 `security.msgSecCheck`（当前只有本地长度校验，需补服务端检测） |
| 诱导行为 | 红黑榜资料包只能「授权手机号查看」，不能「分享解锁」，否则按诱导分享驳回 |
| 隐私链路 | `app.json` 已开 `__usePrivacyCheck__`；确认首进弹窗、策略与实际采集项一致；健康字段单独说明用途与留存期限 |
| 订阅消息 | 进度提醒需先申请模板，并 `wx.requestSubscribeMessage` 征得同意，不得静默推送 |

风险补充：类目与资质不匹配（直接驳回）；用户输入未过内容安全（违规下架）。

## 15. 预填数据（2026-12-06 首轮）

- 口径：**只填有证据的字段**。标签取自库内简介/类别；长住取自住宿配套；到院时间取自地图周边检索，未查到的留空。
- 结果：12 家置 `is_wellness=true` 作内测样本，`wellness_certs` 同步写 12 条 `submitted`（待运营核验），其余 1201 家保持 false。
- 清单：`data/wellness-prefill-20261206.csv`（含每家证据与待核项）。
- 未填/待核：无障碍动线、软食餐标、医务室、24 小时紧急联系人——这四项无法从网络可靠判定，必须现场或电话核。
- 回滚：`UPDATE scenic_spots SET is_wellness=false WHERE id IN (...12 个)`

> 2026-12-06 补：云端新增 `scenic_spots.wellness_review text[]`，存「待核实项」清单（无障碍动线 / 软食餐标 / 医务室 / 紧急联系人 / 到院车程 / 长住配套）。前端卡片据此显示「N 项待核实」标记，运营核完一项删一项，数组清空即视为全核。

> 2026-12-06 补（T14 落地口径）：后台没有云库写权限（只有 publishable key），因此认证核验做成**只读同步 + 本地结论 + 导出 SQL**：后台读云端的 `wellness_cert_board` 视图（只暴露非敏感列），通过/驳回结论先落本地 `store.json` 并标 `push_pending`，再导出 UPDATE 语句由有写权限的一端执行，最后「同步云库」刷新状态。后续若接入服务端令牌，可把这一步改成直写。

> 2026-12-06 补（实跑后修订）：`scenic_spots` 增 `hospital_level text`（三级甲等/三级/二级甲等/二级/一级）。到院判定改四档：**A** ≤15 分钟且二级及以上；**B** ≤30 分钟且二级及以上；**C** >30 分钟或仅一级/卫生院（照实落数值，不作卖点）；**D** 未查到（留 `wellness_review` 显「待核实」）。**查到不达标属 C，不属于 D**——古北水镇 60 分钟到密云区医院即 C 档，不再挂待核。

> 2026-12-06 补（口径落地到前端）：到院筛选从「分钟数达标」改为「**分钟数 + 等级**双条件」。筛「15 分钟内」「30 分钟内」时，`hospital_level` 必须属于 三级甲等/三级/二级甲等/二级，否则不入选（阿那亚、三亚南山因等级未核实，不再出现在该筛选项下，但仍在默认列表里带「等级待核实」标签）。详情页六项核对里，有分钟数无等级时显示「N 分钟 · 医院名 · 等级待核实」。

> 2026-12-06 补（等级补齐）：阿那亚·北戴河 → `秦皇岛潘纳茜医院 / 二级 / 10 分钟 / A 档`（北戴河新区管委会 2022-01-27 恢复二级综合资质 + 冀卫医函〔2017〕39 号）；三亚南山 → `三亚崖州湾科技城医院 / 三级甲等 / 20 分钟 / B 档`（上海交大仁济医院三亚医院）。E 档清零，剩余 7 家为 D 档（车程未查）。

> 2026-12-06 补（12 家全清）：A 档 2（阿那亚 10 分钟二级、青城山·都江堰 15 分钟三级）／B 档 7（莫干山 25、千岛湖 30、拈花湾 25、崇礼 20、峨眉山 30、三亚南山 20、亚龙湾 20）／C 档 3（古北水镇 60、安吉云上草原 35、仙女山 35）。D、E 档清零。多片区取值一律取保守侧并写入 `capacity_note`（千岛湖按远端 30 分钟、崇礼按雪场 20 分钟）。筛「15 分钟内」现为 2 家，「30 分钟内」为 9 家。
