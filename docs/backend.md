# 旧改云 v1.6 · 演示后端与管理系统说明

演示后端在 `server/`，零 npm 依赖，需要 **Node ≥ 22.5**（`node:sqlite`）。它同时托管仓库根目录的静态文件和 `/api/*`：

```powershell
node server/server.js        # 或 npm start
# 客户系统  http://127.0.0.1:8787/
# 管理系统  http://127.0.0.1:8787/admin.html
```

环境变量：`PORT`（默认 8787）、`HOST`（默认 127.0.0.1）、`B18_DB`（默认 `server/data/b18.db`；`server/data/*.db*` 已加入 `.gitignore`）。

## 演示账号

密码统一 **`b18demo`**（`server/seed.js` 的 `DEMO_PASSWORD`，登录卡上直接写出）。

| 账号 | 姓名 | 角色 | 登录入口 | 能做什么 |
|---|---|---|---|---|
| `customer` | 王女士 | 客户 | 客户系统 `/` | 咨询 → 范围 → 风格配色 → 暂估 → 下单 → 预约提交 → 合同甲方签字 |
| `sales` | 李顾问 | 装修业务员 | 管理系统 `/admin.html` | 确定预约 / 生成合同 / 合同乙方签字；看全部订单、汇总、动态 |
| `manager` | 张工 | 工程管家 | 管理系统 `/admin.html` | 现场核查 / 采购 / 12 道工序与施工项 / 进度 / 日报 / 材料 / 单价 / 竣工验收；看全部订单、汇总、动态 |
| `admin` | 管理员 | 管理员 | 管理系统 `/admin.html` | 只读：汇总、订单、工地详情、材料与成本、动态、账号列表 |

`seed(db)` 幂等：4 个账号不存在才插入；给 `customer` 预置一张空订单（未下单时 `code` 为 null）。
`customer` 在管理系统登录会看到「当前登录的是客户账号」提示卡；`sales / manager / admin` 在客户系统登录会被告知去 `/admin.html`。

## 文件

| 文件 | 作用 |
|---|---|
| `server/server.js` | 入口：静态托管仓库根目录 + `/api/*`；`createServer(db)` 供测试复用 |
| `server/db.js` | `open(file)` → `node:sqlite` `DatabaseSync`，WAL，建 4 张表 |
| `server/auth.js` | `hashPassword(salt, pw) = sha256(salt + ':' + pw)`；`login / userByToken / logout`；`b18_sid` Cookie（HttpOnly / SameSite=Lax / 7 天） |
| `server/seed.js` | `DEMO_PASSWORD`、`USERS`、`seed(db)` |
| `server/engine.js` | `node:vm` 同构引擎：`boot / runAction / normalize / analyze / can / deny` |
| `server/api.js` | `createApi(db).handle(req, res, url)`：全部 `/api/*` 路由 |

## 数据表

```sql
users   (id, username UNIQUE, password_hash, salt, role, name, created_at)
sessions(token PK, user_id, created_at, expires_at)
orders  (id, code, owner_id, storage_json, created_at, updated_at)
events  (id, order_id, actor, role, action, at)
```

- `orders.storage_json` = `{"state":"<B18 state 的 JSON 字符串>","undo":"<undo 栈原样 JSON>|null"}`，与浏览器 `localStorage` 的两个键（`b18.demo.v1` / `b18.demo.v1.undo`）同构；换句话说是把「一份订单 = 一个 localStorage」放进一行。
- `events` 是动态流水：`/api/sync` 与 `/api/actions` 每次成功都写一条（`actor` = 用户名，`role`，`action`，`at`），`/api/events` 取最近 30 条并带上订单号 `orders.code`。
- `orders.code` 跟 `state.order.code` 同步写回（`DD-YYYYMMDD-NNNN` 或 null），汇总列表用。

## 接口

所有响应都是 JSON `{ ok, ... }`；未登录一律 `401 { ok:false, error:'未登录。' }`。

| 方法 | 路径 | 谁可以 | 说明 |
|---|---|---|---|
| GET | `/api/health` | 匿名 | `{ ok:true, name:'b18-jiugai-yun', version:'1.6.0' }`；客户系统 `api.js` 用它判断是否联机 |
| POST | `/api/auth/login` | 匿名 | `{ username, password }` → `{ ok, user }` + `Set-Cookie: b18_sid=…`；账号或密码不对 401 |
| POST | `/api/auth/logout` | 匿名 | 删除会话 + 清 Cookie（`Max-Age=0`）；旧 Cookie 立刻失效 |
| GET | `/api/auth/me` | 已登录 | `{ ok, user:{ id, username, role, name } }` |
| GET | `/api/state[?id=]` | 已登录 | 客户只取自己的订单；员工必须带 `?id=`。返回 `{ ok, id, owner, code, state, undo:{depth,label} }` |
| POST | `/api/sync` | 已登录 | `{ id?, action, state, undo? }`：客户端本地先算好的完整 state。服务端先 `engine.can(role, action)`（403 + 越权文案），再 `normalize(state)` 后落库并记事件；`undo` 原样保存（字符串或对象） |
| POST | `/api/actions` | 已登录 | `{ id, action, args }`：**服务端权威执行**。角色不允许 403；业务校验失败 HTTP 200 + `{ ok:false, error }`；成功返回 `{ ok:true, result, state, undo, id }` 并写 events |
| GET | `/api/orders` | 员工 | 全部订单摘要数组（见下） |
| GET | `/api/orders/:id` | 员工 | `{ ok, id, owner, code, state, undo, summary }` |
| GET | `/api/summary` | 员工 | `{ ok, summary:{ orders, pendingAppointments, pendingContracts, inProgress, accepted, lateNodes, totalAmount }, orders }` |
| GET | `/api/accounts` | 仅 `admin` | `{ ok, accounts:[{ id, username, role, name, created_at }] }`（不含 `password_hash` / `salt`）；其他角色 403 |
| GET | `/api/events` | 员工 | 最近 30 条动态：`{ id, order_id, actor, role, action, at, code }` |

未知 `/api/*` → 404 `{ ok:false, error:'没有这个接口。' }`；客户调员工接口 → 403 `{ ok:false, error:'仅员工账号可用。' }`。
静态托管只允许仓库根目录内的文件（`path.normalize` 后必须仍在 `ROOT` 下，否则 403）。

### 订单摘要 `summary`（`engine.analyze()` 派生）

```text
code, step, amount, updatedAt
appointment: { code, status, date, slot, address, contact } | null
contract:    { code, status, amount, days, hasA, hasB } | null
onsiteConfirmed: boolean
build: { code, pct, done, total, current, late, finishedAt, acceptedAt, purchaseAccepted, purchaseTotal } | null
cost:  { budget, totalCost, materialCost, laborCost, equipmentCost } | null
```

工作台 KPI 口径：`pendingAppointments` = 已提交预约且未确认且未现场确认；`pendingContracts` = 已现场确认且合同未生效；`inProgress` = 合同生效、有施工单、未验收；`accepted` = 已竣工验收；`lateNodes` = 各订单逾期节点数之和；`totalAmount` = 各订单下单金额之和。

## 同构引擎（`server/engine.js`）

后端不重写业务规则，而是用 `node:vm` 把前端同一套脚本装进沙箱：

```
assets/js/catalog.js → contract.js → roles.js → data.js → calc.js → store.js → actions.js
```

- 沙箱里 `window = sandbox`，`localStorage` 用内存对象模拟（`getItem / setItem / removeItem`），读写的是该订单 `storage_json` 里的 `state` 与 `undo` 两个键。
- `runAction(storageJson, role, action, args)`：boot 沙箱 → `B18.session.role = role` → 调 `B18.actions[action](...args)` → 返回 `{ ok, result, error, state, undo, storage }`。越权与业务校验都由前端同一段代码给出，`api.js` 再把 403 / 200 包装成 HTTP。
- `normalize(state)`：boot 沙箱 → 写入 state → 再 boot 让 `store.read()` 走 `normalize` → 返回清洗后的 state 与订单号（`/api/sync` 用）。
- `analyze(storageJson)`：boot 沙箱 → `store.get()` + `calc.build.view(state)` + `calc.totals(state)` → 得 `{ state, undo, view, totals, summary }`。
- `can(role, action)`：先用 `knownAction` 确认 `action` 是 `actions.js` 真实导出的名字（`roles.can()` 对未列出的动作默认放行，供 `undo / resetDemo` 使用；接口层不能把拼错或伪造的动作名放进来），再查 `roles.can()`。
- 沙箱里 **没有** `window.B18.session.name` 之类的登录用户信息：`confirmAppointment()` 的 `confirmedBy` 会回落成「装修业务员」，`signContract('sales', { name })` 需要调用方（管理系统）把登录人姓名放进 `args`（`admin.js` 传 `{ name: S.user.name }`）。合同与预约的其余字段（时间、签字、金额）都由引擎写入。

## 角色 × 动作矩阵（`assets/js/roles.js` 的 `ACTIONS`）

| 动作 | 客户 | 装修业务员 | 工程管家 | 管理员 |
|---|---|---|---|---|
| `selectScheme` `setPrimaryColor` `toggleCompareColor` `toggleFavorite` `selectStyle` `applyScope` `saveConsult` `markLearned` `generateEstimate` `switchTemplate` `restoreOfficialSample` `addLibraryItem` `updateItem` `updateCustomItem` `resetOfficialItem` `removeCustomItem` `placeOrder` `bookAppointment` `cancelAppointment` `toggleApptPrep` | ✓ | — | — | — |
| `confirmAppointment` `createContract` | — | ✓ | — | — |
| `signContract`（`side='owner'` 仅客户且必须 `agree:true`；`side='sales'` 仅业务员） | ✓ | ✓ | — | — |
| `confirmOnsite` `setOnsiteInfo` `setOnsiteCheck` `addSiteMeasure` `removeSiteMeasure` `addSiteIssue` `setSiteIssueStatus` `removeSiteIssue` `setOnsiteSign` `orderPurchase` `receivePurchase` `acceptPurchase` `startNode` `finishNode` `toggleWorkItem` `addJournal` `reportNodeProgress` `setNodePlan` `addDailyReport` `removeDailyReport` `addMaterialUse` `removeMaterialUse` `setBuildRates` `acceptBuild` | — | — | ✓ | — |
| `undo` `resetDemo`（未列入 `ACTIONS`，所有角色可用） | ✓ | ✓ | ✓ | ✓ |

越权文案：`此操作需由「<need>」完成（当前角色：<label>）`（`roles.deny(action)`）；`need` 取该动作允许角色名用「 或 」连接。
`admin` 不在任何业务动作的允许列表里 → 管理系统对管理员只读；`engine.deny` 对未知动作名返回 `没有这个动作：<action>`。

## 客户端双模式（`assets/js/api.js`）

1. **探测**：只有 `http(s)` 页面才 `GET /api/health`（1.5 秒超时）。失败 / `file://` → `B18.api.mode = 'local'`，直接开始渲染（零网络请求，`tests/e2e.mjs` 走这条）。
2. **联机模式**（`mode = 'server'`）：
   - `GET /api/auth/me` → 未登录或非客户 → 登录卡（表单 + 3 个演示账号快捷按钮，密码写死 `b18demo`）；非 customer 登录 → 提示去 `/admin.html`；customer → `GET /api/state` → `B18.store.applyServer(state, undo)`。
   - `wrapActions()` 给 `B18.actions` 的每个方法包一层：原方法返回 `ok !== false` 时 150ms 防抖 `POST /api/sync { id, action, state, undo }`（`undo` 直接读 `localStorage['<STORAGE_KEY>.undo']` 原样上传）。
   - 403 → toast 服务端文案 + `reloadState()`；401/404 → 提示会话失效回登录卡；网络错误 → toast。
   - 页头 `#role-bar` 在联机模式只显示「当前登录 姓名 · 角色」，不提供切换。
3. **本地模式**：`#role-bar` 显示 3 个 `[data-role]` 按钮，点击 `B18.setRole(id)`（写 `<STORAGE_KEY>.role`，只改会话不写 state，触发重渲染）。

## 测试

```powershell
node tests/api.test.js       # 10 组 / 350 条断言：临时 SQLite + 随机端口 + fetch（不依赖 Chrome）
node tests/admin.e2e.mjs     # 72 条检查：临时 SQLite + 本机 Chrome headless + CDP（真后端跑 /admin.html 与客户系统联机模式）
node tests/calc.test.js      # 78 组 / 1680 条断言：角色矩阵、合同、施工项、12 道工序等纯 Node 断言
node tests/e2e.mjs           # 433 条检查：file:// 本地模式的客户系统全链路
```

## 参考工程（前期在 GitHub 上检索到的同类项目，仅作对照）

- `DecorationEngineeringManagementSystem`：装修工程管理（预算报价 / 进度图文记录 / 装饰材料数量与金额）——v1.2 起就对照过它的交互结构。
- `shuanglong`、`construction_cos`、`zhuangxiu-system`：装修 / 施工管理类工程，只用于流程与字段命名的对照（预约 → 现场 → 合同 → 采购 → 工序 → 进度 → 验收）。
- `wangshifu-repair`：计价口径的公开参考（`REF_RANGES` 只读文字，不进合计）。

本仓库没有复制任何参考工程的代码：后端（4 张表、`/api/actions` 同构引擎、角色白名单、合同快照、12 道标准工序 + 55 个施工项）都是按本仓库前端的 `roles.js / catalog.js / actions.js` 自写的。
