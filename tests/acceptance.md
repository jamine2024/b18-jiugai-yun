# B18 演示原型验收记录

验收人：总控（root）  
验收日期：2026-12-28  
验收对象：`F:\ai现代商贸比赛\b18-jiugai-yun`（main `2ca1a8a` / tag `v1.0`）  
结论：**功能、发布、提交物验收通过；巡审反馈与最终提交按赛程在次日 10:00 / 12:00 前完成。**

## G0 骨架（通过）

- [x] 公开仓库 `jamine2024/b18-jiugai-yun` 建立，`main` 首次推送 `ba040bb`
- [x] 契约、公共样式、六个占位屏、路由、步骤条可运行，控制台无报错
- [x] 六条 worktree / 分支：`feat/data`、`feat/design`、`feat/quote`、`feat/onsite`

## G1 分线验收（通过）

| 线 | 提交 | 实际改动文件 | 结果 |
|---|---|---|---|
| A 数据与状态 | `2133460` | `calc.js`、`store.js`、`actions.js`、`tests/calc.test.js` | 143 条断言通过；并入 main `3a1717f` |
| B 咨询与配色 | `e09d567` | `screens/knowledge.js`、`design.js`、`knowledge.css`、`design.css` | 6 题切换、配色 `scheme=cream`、按钮跳转实测；并入 main `f4c217a` |
| C 暂估与预约 | `fa7ec13` | `screens/quote.js`、`appointment.js`、`quote.css`、`appointment.css` | 960 / 3 项待核查、空表单拦截、预约成功卡、A4 打印实测；并入 main `67a7349` |
| D 现场与进度 | `c6b2409` | `screens/onsite.js`、`progress.js`、`onsite.css`、`progress.css` | 960→1,080、采购 2 项、登记施工、幂等实测；并入 main `3dba0ee` |

每线合并前核对：只改独占文件、主按钮产生状态变化、375px 无整页横向滚动、控制台无报错。

## G2 全链路验收（通过）

执行：`node tests/calc.test.js` → `16 test groups passed, 143 assertions.`  
执行：`node tests/e2e.mjs` → `51 checks, 0 failed`（2026-12-28 实测）
执行：`B18_E2E_URL=https://jamine2024.github.io/b18-jiugai-yun/ node tests/e2e.mjs` → `51 checks, 0 failed`（线上版、无痕 profile 实测）

- [x] `#/reset-demo` 重置后 step=inquiry、scheme=null
- [x] 知识问答 6 题；第 6 题切到「最终报价」口径
- [x] 选米白后 scheme=cream，暂估单 960 元、3 项 `.is-pending`，表格无 `¥0`
- [x] 预约空提交被拦截（≥3 条字段错误、状态未改）；填完整后生成预约记录
- [x] 现场确认后合计 1,080，pending 仍为 3；重复 `confirmOnsite()` 仍 1,080、进度不重复
- [x] 采购清单 2 行（墙面涂料 / 基层修补材料），均「未采购」，不含规格与单价
- [x] 登记开始施工后进度到「施工中」，重复 `startConstruction()` 不重复追加
- [x] 刷新后 `onsiteConfirmed`、1,080、施工中均保留
- [x] 更新后的暂估单 1,080、3 项待核查、无 `¥0`
- [x] 375px：六个屏初始态 + 完成态（quote/onsite/progress 等）均 `scrollWidth == innerWidth`
- [x] Network 无外部请求；Console 零错误
- [x] `Page.printToPDF`：更新后的暂估单 A4 **1 页**（`.tmp-e2e/quote-updated.pdf`，已修复原草稿 2 页问题：打印时隐藏重复的待核查清单卡）

## G3 发布（通过）

- [x] GitHub Pages：<https://jamine2024.github.io/b18-jiugai-yun/> 返回 200；首页 HTML + 22 个静态资源全部 200（2026-12-28 实测）
- [x] 线上版 51 条全链路检查通过（含 375px 无横向滚动、控制台零错误、站外请求 0）
- [x] README 含在线地址、运行步骤、演示路径、数据口径、AI 能力边界、测试命令
- [x] 一页落地说明：`docs/one-page.html`（单文件、内联样式、离线可开）
- [x] 3 分钟备份视频：`deliverables/b18-demo-3min.mp4`（180.00s，1440×900，H.264 + AAC，含中文旁白，4.5 MB）
- [x] tag `v1.0-draft` → `v1.0`（提交后打标并推送）

## G4 封版（按赛程执行）

- [ ] 12-29 10:00 前巡审反馈：只改文案与脚本，功能冻结
- [ ] 如文案改动影响视频，按最终版重录 3 分钟视频
- [ ] tag `v1.0` 与提交物最终核对；11:30 前提交，12:00 前缓冲

## 口径与红线复核

- [x] 唯一数据来源为组委会 7 条模拟记录；960 / 120 / 1,080 / 3 项待核查与 CSV 一致
- [x] 页面页脚均含「组委会模拟数据 · 仅作演示」；配色图标「预置配色示意 · 非实拍」
- [x] 未使用「云南第一家 / 唯一 / 最先进 / 最低价 / 保证不超预算 / 按暂估价结算 / 周五前一定完工」等表述
- [x] 未把「计划 2027 年线上运营」写成已上线；未编造真实订单/客户/材料品牌/规格
- [x] 演示中的人工智能能力如实标注：规则检索、规则暂估、规则推导、预置配色、人工进度登记；未接大模型/实时监控

## 交付物清单

| 交付物 | 位置 | 状态 |
|---|---|---|
| 可运行作品 | 仓库根目录 `index.html` | 已交 |
| 在线体验 | https://jamine2024.github.io/b18-jiugai-yun/ | 已发布 |
| 仓库链接与封版版本 | https://github.com/jamine2024/b18-jiugai-yun `v1.0` | 已交 |
| 一页落地说明 | `docs/one-page.html` | 已交 |
| 3 分钟备份视频 | `deliverables/b18-demo-3min.mp4` | 已交 |
| 测试与验收证据 | `tests/calc.test.js`、`tests/e2e.mjs`、`tests/acceptance.md` | 已交 |
