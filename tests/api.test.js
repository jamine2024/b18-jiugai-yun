'use strict';

// B18 演示后端 API 自测：零依赖，Node ≥ 22.5（node:sqlite + fetch）。
// 运行：node tests/api.test.js
// 覆盖：登录会话 → 客户下单预约 → 业务员确定预约 → 管家现场确认 → 业务员生成合同并签乙方 →
//       客户签甲方 → 管家 12 道工序 / 施工项 / 采购 / 竣工验收 → 管理员只读 → 动态流水 → 持久化 → 退出。
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const seed = require('../server/seed');
const { createServer } = require('../server/server');

let assertions = 0;
let passed = 0;
const failures = [];
const tests = [];
function ok(v, m) { assertions += 1; assert.ok(v, m); }
function eq(a, b, m) { assertions += 1; assert.strictEqual(a, b, m); }
function deep(a, b, m) { assertions += 1; assert.deepStrictEqual(a, b, m); }
function test(name, fn) { tests.push([name, fn]); }

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b18-api-'));
const dbFile = path.join(tmpDir, 'api-test.db');
let db = null;
let server = null;
let base = '';

async function api(method, p, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers['Cookie'] = cookie;
  const res = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (err) { json = null; }
  return { status: res.status, body: json, text, setCookie: cookies };
}
async function login(username, password) {
  const r = await api('POST', '/api/auth/login', { username, password: password === undefined ? 'b18demo' : password });
  const raw = r.setCookie && r.setCookie[0] ? r.setCookie[0] : '';
  return { r, cookie: raw.split(';')[0] };
}
// 以某个会话执行 /api/actions（服务端权威执行）；HTTP 必须是 200，业务结果看 body.ok
async function act(cookie, id, action, args) {
  const r = await api('POST', '/api/actions', { id, action, args: args || [] }, cookie);
  eq(r.status, 200, 'POST /api/actions ' + action + ' → 200');
  return r;
}
const findP = (st, pid) => st.build.purchase.find((p) => p.id === pid);

const ctx = { customer: '', sales: '', manager: '', admin: '', id: 0 };
let state = null; // 最近一次动作返回的服务端权威 state

test('健康检查 + 登录：4 个演示账号（密码 b18demo），错误密码 401，未登录 401', async () => {
  const h = await api('GET', '/api/health');
  eq(h.status, 200); eq(h.body.ok, true); eq(h.body.name, 'b18-jiugai-yun'); eq(h.body.version, '1.6.0');
  const bad = await api('POST', '/api/auth/login', { username: 'customer', password: 'wrong' });
  eq(bad.status, 401); eq(bad.body.ok, false);
  eq((await api('POST', '/api/auth/login', { username: 'nobody', password: 'b18demo' })).status, 401);
  eq((await api('GET', '/api/auth/me')).status, 401, '未登录 /api/auth/me 401');
  eq((await api('GET', '/api/summary')).status, 401, '未登录 /api/summary 401');
  eq((await api('GET', '/api/state')).status, 401, '未登录 /api/state 401');
  eq((await api('POST', '/api/actions', { action: 'selectScheme', args: ['cream'] })).status, 401, '未登录 /api/actions 401');
  for (const u of ['customer', 'sales', 'manager', 'admin']) {
    const { r, cookie } = await login(u);
    eq(r.status, 200, '登录 ' + u);
    eq(r.body.user.username, u);
    ok(/^b18_sid=[0-9a-f]{48}$/.test(cookie), '下发会话 Cookie');
    ok(/HttpOnly/.test(r.setCookie[0]) && /SameSite=Lax/.test(r.setCookie[0]), 'Cookie 带 HttpOnly / SameSite=Lax');
    const me = await api('GET', '/api/auth/me', undefined, cookie);
    eq(me.status, 200); eq(me.body.user.username, u);
    if (u === 'customer') ctx.customer = cookie; else ctx[u] = cookie;
  }
});

test('客户系统：/api/state 初始订单 → 选色 / 暂估 / 预约 / 下单（越权 403 不改状态）', async () => {
  const st = await api('GET', '/api/state', undefined, ctx.customer);
  eq(st.status, 200); eq(st.body.ok, true);
  eq(st.body.owner, true, '客户取自己的订单');
  ctx.id = st.body.id;
  eq(st.body.state.version, 5);
  eq(st.body.state.step, 'inquiry');
  eq(st.body.state.contract, null);
  eq(st.body.state.build, null);
  eq(st.body.undo.depth, 0);
  // 客户不能用管理系统接口
  eq((await api('GET', '/api/summary', undefined, ctx.customer)).status, 403);
  eq((await api('GET', '/api/orders', undefined, ctx.customer)).status, 403);
  eq((await api('GET', '/api/accounts', undefined, ctx.customer)).status, 403);
  eq((await api('GET', '/api/events', undefined, ctx.customer)).status, 403);
  // 客户不能做员工动作：403 + 角色文案 + 不写库
  const deny = await api('POST', '/api/actions', { id: ctx.id, action: 'confirmOnsite', args: [] }, ctx.customer);
  eq(deny.status, 403);
  ok(/需由「工程管家」完成（当前角色：客户）/.test(deny.body.error), deny.body.error);
  const deny2 = await api('POST', '/api/actions', { id: ctx.id, action: 'confirmAppointment', args: [] }, ctx.customer);
  eq(deny2.status, 403);
  ok(/需由「装修业务员」完成/.test(deny2.body.error));
  eq((await api('GET', '/api/state', undefined, ctx.customer)).body.state.onsiteConfirmed, false);

  let r = await act(ctx.customer, ctx.id, 'selectScheme', ['cream']);
  eq(r.body.ok, true);
  eq(r.body.state.scheme, 'cream');
  eq((await api('GET', '/api/state', undefined, ctx.customer)).body.state.scheme, 'cream', '动作结果已落库');
  r = await act(ctx.customer, ctx.id, 'generateEstimate', []);
  eq(r.body.ok, true);
  r = await act(ctx.customer, ctx.id, 'bookAppointment', [{ date: '2026-12-29', slot: '上午 9:00–12:00', address: '昆明市五华区演示地址', contact: '王女士', note: '保留木地板' }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.appointment.status, 'pending');
  ok(/^YY-\d{8}-\d{4}$/.test(state.appointment.code), '预约编号 YY-YYYYMMDD-NNNN');
  eq(state.step, 'appointment');
  r = await act(ctx.customer, ctx.id, 'placeOrder', []);
  eq(r.body.ok, true);
  state = r.body.state;
  ok(/^DD-\d{8}-\d{4}$/.test(state.order.code), '订单号 DD-YYYYMMDD-NNNN');
  eq(state.order.total, 960, '下单金额按当前暂估 960 冻结');
  ok(state.history.some((e) => e.type === 'order_placed'));
});

test('/api/sync：客户本地先算 → 服务端按角色复核 + normalize 后落库；越权 403', async () => {
  const cur = (await api('GET', '/api/state', undefined, ctx.customer)).body;
  // 合法：客户 sync selectScheme，把 scheme 改成 grey
  const next = JSON.parse(JSON.stringify(cur.state));
  next.scheme = 'grey';
  const okSync = await api('POST', '/api/sync', { id: ctx.id, action: 'selectScheme', state: next, undo: JSON.stringify({ stack: [] }) }, ctx.customer);
  eq(okSync.status, 200); eq(okSync.body.ok, true);
  eq((await api('GET', '/api/state', undefined, ctx.customer)).body.state.scheme, 'grey', 'sync 已写入数据库');
  // 归一化：改回 cream，同时塞入未知字段与旧版本号
  next.scheme = 'cream'; next.evil = 'x'; next.version = 1;
  eq((await api('POST', '/api/sync', { id: ctx.id, action: 'selectScheme', state: next }, ctx.customer)).status, 200);
  const back = (await api('GET', '/api/state', undefined, ctx.customer)).body.state;
  eq(back.scheme, 'cream'); eq(back.version, 5); ok(!('evil' in back));
  // 越权：客户 sync confirmOnsite → 403，不落库
  const badState = JSON.parse(JSON.stringify(back));
  badState.onsiteConfirmed = true;
  const deny = await api('POST', '/api/sync', { id: ctx.id, action: 'confirmOnsite', state: badState }, ctx.customer);
  eq(deny.status, 403);
  ok(/需由「工程管家」完成/.test(deny.body.error));
  eq((await api('GET', '/api/state', undefined, ctx.customer)).body.state.onsiteConfirmed, false, '越权 sync 不改数据库');
  // 未知动作不允许（roles.can 对未列出动作默认放行，接口层单独拦）
  eq((await api('POST', '/api/sync', { id: ctx.id, action: 'dropTable', state: back }, ctx.customer)).status, 403);
  // 员工也可以走 /api/sync 提交自己有权执行的前端动作（这里只验证放行，预约状态不变）
  eq((await api('POST', '/api/sync', { id: ctx.id, action: 'confirmAppointment', state: back }, ctx.sales)).status, 200);
  eq((await api('GET', '/api/state?id=' + ctx.id, undefined, ctx.sales)).body.state.appointment.status, 'pending');
});

test('管理系统 · 预约确认：业务员确定预约；角色越权 403；未现场确认不能生成合同', async () => {
  const sum = await api('GET', '/api/summary', undefined, ctx.sales);
  eq(sum.status, 200);
  eq(sum.body.summary.orders, 1);
  eq(sum.body.summary.pendingAppointments, 1, '客户提交的预约待业务员确认');
  eq(sum.body.summary.pendingContracts, 0);
  const orders = await api('GET', '/api/orders', undefined, ctx.sales);
  eq(orders.status, 200); eq(orders.body.orders.length, 1);
  eq(orders.body.orders[0].id, ctx.id);
  eq(orders.body.orders[0].customer, '王女士');
  eq(orders.body.orders[0].appointment.status, 'pending');
  // 角色拒绝：业务员不能现场确认 / 不能做施工动作 / 不能看账号
  const deny = await api('POST', '/api/actions', { id: ctx.id, action: 'confirmOnsite', args: [] }, ctx.sales);
  eq(deny.status, 403);
  ok(/需由「工程管家」完成（当前角色：装修业务员）/.test(deny.body.error), deny.body.error);
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'startNode', args: ['kickoff'] }, ctx.sales)).status, 403);
  eq((await api('GET', '/api/accounts', undefined, ctx.sales)).status, 403);
  // 现场核查前不能生成合同（动作允许，但业务校验失败 → HTTP 200 + ok:false）
  const early = await act(ctx.sales, ctx.id, 'createContract', []);
  eq(early.body.ok, false);
  eq(early.body.error, '现场核查确认后才能生成合同。');
  // 业务员确定预约（幂等）
  const r = await act(ctx.sales, ctx.id, 'confirmAppointment', []);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.appointment.status, 'confirmed');
  eq(state.appointment.confirmedBy, '装修业务员', 'engine.runAction 的沙箱里没有登录用户的名字，回落为角色默认签名');
  ok(state.appointment.confirmedAt > 0);
  const at = state.appointment.confirmedAt;
  eq((await act(ctx.sales, ctx.id, 'confirmAppointment', [])).body.state.appointment.confirmedAt, at, '重复确定幂等');
  eq((await api('GET', '/api/summary', undefined, ctx.sales)).body.summary.pendingAppointments, 0, '确认后待确认预约清零');
  const ev = await api('GET', '/api/events', undefined, ctx.sales);
  eq(ev.body.events[0].action, 'confirmAppointment', '动态流水记下确定预约');
  eq(ev.body.events[0].actor, 'sales');
  eq(ev.body.events[0].role, 'sales');
});

test('管理系统 · 现场核查：工程管家确认后施工单有 12 道标准工序 + 2 个采购项', async () => {
  const deny = await api('POST', '/api/actions', { id: ctx.id, action: 'confirmAppointment', args: [] }, ctx.manager);
  eq(deny.status, 403);
  ok(/需由「装修业务员」完成（当前角色：工程管家）/.test(deny.body.error));
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'createContract', args: [] }, ctx.manager)).status, 403);

  const r = await act(ctx.manager, ctx.id, 'confirmOnsite', []);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.onsiteConfirmed, true);
  eq(state.step, 'onsite');
  eq(state.build.nodes.length, 12);
  deep(state.build.nodes.map((n) => n.id), ['kickoff', 'protect', 'demolish', 'mep', 'waterproof', 'masonry', 'wood', 'paint', 'cabinet', 'install', 'clean', 'final']);
  deep(state.build.nodes.map((n) => n.name), ['开工交底', '成品保护', '主体拆改', '水电改造', '防水工程', '泥瓦铺贴', '木工工程', '墙面施工', '定制安装', '主材安装', '开荒保洁', '竣工验收']);
  ok(state.build.nodes.every((n) => n.status === 'todo' && Array.isArray(n.doneItems)), '12 道工序初始 todo，带 doneItems');
  deep(state.build.purchase.map((p) => p.id), ['mat-paint', 'mat-repair']);
  eq(state.order.total, 960, '已下单金额冻结，不回写');
  eq(state.contract, null, '现场确认后还没有合同');

  const sum = await api('GET', '/api/summary', undefined, ctx.manager);
  eq(sum.body.summary.pendingContracts, 1, '现场确认后待签合同 1');
  eq(sum.body.summary.inProgress, 0, '合同未生效不算在建');
  const detail = await api('GET', '/api/orders/' + ctx.id, undefined, ctx.manager);
  eq(detail.status, 200);
  eq(detail.body.id, ctx.id);
  eq(detail.body.state.build.nodes.length, 12);
  eq(detail.body.summary.onsiteConfirmed, true);
  eq(detail.body.summary.contract, null);
  eq(detail.body.summary.build.total, 12);
  eq(detail.body.summary.build.pct, 0);
  eq(detail.body.summary.build.current, '开工交底');
  eq(detail.body.summary.build.purchaseTotal, 2);
  eq(detail.body.summary.build.purchaseAccepted, 0);
  eq((await api('GET', '/api/events', undefined, ctx.manager)).body.events[0].action, 'confirmOnsite', '动态流水记下现场确认');
  eq((await api('GET', '/api/orders/999999', undefined, ctx.manager)).status, 404);
  eq((await api('GET', '/api/orders/abc', undefined, ctx.manager)).status, 404);
});

test('管理系统 · 合同：业务员生成并签乙方 → 客户在客户系统签甲方 → 生效进施工', async () => {
  let r = await act(ctx.sales, ctx.id, 'createContract', []);
  eq(r.body.ok, true);
  state = r.body.state;
  const c = state.contract;
  ok(/^HT-\d{8}-\d{4}$/.test(c.code), '合同号 HT-YYYYMMDD-NNNN');
  eq(c.amount, 960, '合同金额 = 下单冻结金额 960');
  eq(c.amountUpper, '玖佰陆拾元整');
  eq(c.partyA, '王女士');
  eq(c.partyB, '旧改云南家居科技有限公司');
  eq(c.pendingCount, 3, '3 项待核查随合同提示');
  eq(c.status, 'draft');
  eq(c.signA, null); eq(c.signB, null);
  eq(c.days, 26, '12 道工序标准工期 26 天');
  eq(c.startDate, state.build.nodes[0].planStart);
  eq(c.endDate, state.build.nodes[11].planEnd);
  deep(c.payPlan.map((p) => p.amount), [288, 288, 288, 96], '30/30/30/10，尾款补差');
  eq(c.rows.length, 2);
  eq(state.step, 'onsite', '合同未生效，流程仍在现场核查');
  // 重复生成幂等
  r = await act(ctx.sales, ctx.id, 'createContract', []);
  eq(r.body.state.contract.code, c.code);
  // 业务员签乙方：只有一方签字不生效
  r = await act(ctx.sales, ctx.id, 'signContract', ['sales', { name: '李顾问' }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.contract.signB.name, '李顾问');
  eq(state.contract.status, 'draft');
  eq(state.step, 'onsite');
  // 业务员不能签甲方；客户签甲方必须同意条款
  eq((await act(ctx.sales, ctx.id, 'signContract', ['owner', { name: '王女士', agree: true }])).body.ok, false);
  eq((await act(ctx.customer, ctx.id, 'signContract', ['owner', { name: '王女士' }])).body.ok, false, '未勾选同意不能签');
  eq((await act(ctx.customer, ctx.id, 'signContract', ['sales', { name: '李顾问' }])).body.ok, false, '客户不能签乙方');
  r = await act(ctx.customer, ctx.id, 'signContract', ['owner', { name: '王女士', agree: true }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.contract.signA.name, '王女士');
  eq(state.contract.status, 'signed', '两方签完合同生效');
  ok(state.contract.signedAt > 0);
  eq(state.step, 'updated', '合同生效后进入施工阶段');
  const ev = await api('GET', '/api/events', undefined, ctx.sales);
  eq(ev.body.events[0].action, 'signContract', '动态流水记下甲方签字');
  eq(ev.body.events[0].actor, 'customer');
  eq(ev.body.events[0].role, 'customer');
  // 已生效不能重复签
  eq((await act(ctx.sales, ctx.id, 'signContract', ['sales', { name: '李顾问' }])).body.ok, false);
  const sum = await api('GET', '/api/summary', undefined, ctx.sales);
  eq(sum.body.summary.pendingContracts, 0);
  eq(sum.body.summary.inProgress, 1, '合同生效后进入在建');
  eq(sum.body.orders[0].contract.status, 'signed');
});

test('管理系统 · 施工：12 道工序门禁、施工项勾选、采购进场、竣工验收全程走 /api/actions', async () => {
  let r = await act(ctx.manager, ctx.id, 'startNode', ['paint']);
  eq(r.body.ok, false, '前序未完成不能开始墙面施工');
  ok(/还不能开始/.test(r.body.error), r.body.error);
  eq((await act(ctx.manager, ctx.id, 'toggleWorkItem', ['kickoff', 'site'])).body.ok, false, '未开始不能勾施工项');

  r = await act(ctx.manager, ctx.id, 'startNode', ['kickoff']);
  eq(r.body.ok, true);
  r = await act(ctx.manager, ctx.id, 'toggleWorkItem', ['kickoff', 'site']);
  eq(r.body.ok, true); eq(r.body.result.done, true);
  state = r.body.state;
  deep(state.build.nodes[0].doneItems, ['site']);
  eq((await api('GET', '/api/events', undefined, ctx.manager)).body.events[0].action, 'toggleWorkItem', '动态流水记下施工项勾选');
  eq((await act(ctx.manager, ctx.id, 'toggleWorkItem', ['kickoff', 'nope'])).body.ok, false, '不存在的施工项被拒绝');
  r = await act(ctx.manager, ctx.id, 'finishNode', ['kickoff']);
  eq(r.body.ok, true);
  eq(r.body.state.build.nodes[0].status, 'done');
  let sum = await api('GET', '/api/summary', undefined, ctx.manager);
  eq(sum.body.orders[0].build.pct, 8, '完成 1 / 12 → 8%');
  eq(sum.body.orders[0].build.done, 1);
  eq(sum.body.orders[0].build.current, '成品保护');

  // 采购两项：下单 → 到货 → 验收入场
  for (const pid of ['mat-paint', 'mat-repair']) {
    eq((await act(ctx.manager, ctx.id, 'acceptPurchase', [pid])).body.ok, false, '未到货不能验收入场');
    r = await act(ctx.manager, ctx.id, 'orderPurchase', [pid]);
    eq(r.body.ok, true, '采购下单 ' + pid);
    eq(findP(r.body.state, pid).status, 'ordered');
    r = await act(ctx.manager, ctx.id, 'receivePurchase', [pid]);
    eq(r.body.ok, true, '登记到货 ' + pid);
    eq(findP(r.body.state, pid).status, 'arrived');
    r = await act(ctx.manager, ctx.id, 'acceptPurchase', [pid]);
    eq(r.body.ok, true, '验收入场 ' + pid);
    eq(findP(r.body.state, pid).status, 'accepted');
  }
  for (const id of ['protect', 'demolish', 'mep', 'waterproof', 'masonry', 'wood', 'paint', 'cabinet', 'install', 'clean']) {
    r = await act(ctx.manager, ctx.id, 'startNode', [id]);
    eq(r.body.ok, true, '开始 ' + id);
    r = await act(ctx.manager, ctx.id, 'finishNode', [id]);
    eq(r.body.ok, true, '完成 ' + id);
  }
  eq((await act(ctx.manager, ctx.id, 'acceptBuild', [{ by: '张工' }])).body.ok, false, '最后一道工序未完成不能验收');
  r = await act(ctx.manager, ctx.id, 'startNode', ['final']);
  eq(r.body.ok, true);
  r = await act(ctx.manager, ctx.id, 'finishNode', ['final']);
  eq(r.body.ok, true);
  state = r.body.state;
  ok(state.build.nodes.every((n) => n.status === 'done'), '12 道工序全部完成');
  ok(state.build.finishedAt > 0, '全部完成写入完工时间');
  sum = await api('GET', '/api/summary', undefined, ctx.manager);
  eq(sum.body.summary.inProgress, 1, '完工未验收仍算在建');
  eq(sum.body.summary.accepted, 0);
  eq(sum.body.orders[0].build.pct, 100);
  eq(sum.body.orders[0].build.done, 12);
  eq(sum.body.orders[0].build.total, 12);
  eq(sum.body.orders[0].build.purchaseAccepted, 2);
  eq(sum.body.orders[0].build.acceptedAt, 0);
  // 竣工验收：验收人必填
  eq((await act(ctx.manager, ctx.id, 'acceptBuild', [{ by: '  ' }])).body.ok, false);
  r = await act(ctx.manager, ctx.id, 'acceptBuild', [{ by: '张工', note: '无遗留问题' }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.build.acceptBy, '张工');
  eq(state.build.acceptNote, '无遗留问题');
  ok(state.build.acceptedAt > 0);
  sum = await api('GET', '/api/summary', undefined, ctx.manager);
  eq(sum.body.summary.accepted, 1);
  eq(sum.body.summary.inProgress, 0);
  const detail = await api('GET', '/api/orders/' + ctx.id, undefined, ctx.manager);
  eq(detail.body.summary.build.acceptedAt > 0, true);
  eq(detail.body.summary.cost.budget, 960);
  eq(detail.body.state.order.code, detail.body.code);
  ok(detail.body.undo.depth > 0, '服务端保留 undo 栈');
});

test('管理员只读：汇总 / 订单 / 账号；任何业务动作 403；动态流水记录每一步', async () => {
  const sum = await api('GET', '/api/summary', undefined, ctx.admin);
  eq(sum.status, 200);
  eq(sum.body.summary.orders, 1);
  eq(sum.body.summary.accepted, 1);
  eq(sum.body.summary.inProgress, 0);
  eq(sum.body.summary.pendingAppointments, 0);
  eq(sum.body.summary.pendingContracts, 0);
  eq(sum.body.summary.totalAmount, 960);
  eq((await api('GET', '/api/orders', undefined, ctx.admin)).status, 200);
  eq((await api('GET', '/api/orders/' + ctx.id, undefined, ctx.admin)).status, 200);
  const acc = await api('GET', '/api/accounts', undefined, ctx.admin);
  eq(acc.status, 200);
  eq(acc.body.accounts.length, 4);
  deep(acc.body.accounts.map((a) => a.username), ['customer', 'sales', 'manager', 'admin']);
  deep(acc.body.accounts.map((a) => a.role), ['customer', 'sales', 'manager', 'admin']);
  ok(acc.body.accounts.every((a) => a.name && !('password_hash' in a) && !('salt' in a)), '账号列表不含密码散列与盐');
  const probes = [
    ['confirmAppointment', []], ['createContract', []], ['confirmOnsite', []], ['startNode', ['kickoff']],
    ['toggleWorkItem', ['kickoff', 'site']], ['orderPurchase', ['mat-paint']], ['acceptBuild', [{ by: 'x' }]]
  ];
  for (const p of probes) {
    const r = await api('POST', '/api/actions', { id: ctx.id, action: p[0], args: p[1] }, ctx.admin);
    eq(r.status, 403, '管理员不能执行 ' + p[0]);
  }
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'noSuchAction', args: [] }, ctx.admin)).status, 403);
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'noSuchAction', args: [] }, ctx.manager)).status, 403, '未知动作 403');
  eq((await api('GET', '/api/accounts', undefined, ctx.manager)).status, 403, '管家不能看账号');
  const ev = await api('GET', '/api/events', undefined, ctx.sales);
  eq(ev.status, 200);
  ok(ev.body.events.length >= 25, '动作都写入动态流水');
  eq(ev.body.events[0].action, 'acceptBuild');
  eq(ev.body.events[0].actor, 'manager');
  eq(ev.body.events[0].role, 'manager');
  ok(/^DD-\d{8}-\d{4}$/.test(ev.body.events[0].code || ''), '动态带订单号');
  const names = ev.body.events.slice(0, 30).map((e) => e.action);
  for (const a of ['acceptBuild', 'finishNode', 'startNode', 'orderPurchase', 'receivePurchase', 'acceptPurchase']) {
    ok(names.indexOf(a) >= 0, '最近 30 条动态包含 ' + a);
  }
});

test('持久化：同一个 SQLite 文件用新服务实例读取，订单状态与合同仍在', async () => {
  const db2 = open(dbFile);
  const srv2 = createServer(db2);
  await new Promise((res) => srv2.listen(0, '127.0.0.1', res));
  const b2 = 'http://127.0.0.1:' + srv2.address().port;
  const res = await fetch(b2 + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'customer', password: 'b18demo' }) });
  eq(res.status, 200);
  const cookie2 = res.headers.getSetCookie()[0].split(';')[0];
  const st2 = await (await fetch(b2 + '/api/state', { headers: { Cookie: cookie2 } })).json();
  eq(st2.ok, true);
  eq(st2.state.contract.status, 'signed');
  eq(st2.state.contract.amount, 960);
  ok(st2.state.build.acceptedAt > 0);
  eq(st2.state.build.nodes.length, 12);
  eq(st2.state.build.acceptBy, '张工');
  eq(st2.state.step, 'updated');
  await new Promise((res2) => srv2.close(res2));
  db2.close();
});

test('退出登录：logout 清 Cookie 并删会话，旧 Cookie 立即失效；静态托管 admin.html 且拒绝目录穿越', async () => {
  const html = await api('GET', '/admin.html');
  eq(html.status, 200);
  ok(html.text.includes('旧改云 · 管理系统') && html.text.includes('assets/js/admin.js'));
  eq((await api('GET', '/assets/js/admin.js')).status, 200);
  eq((await api('GET', '/assets/css/admin.css')).status, 200);
  eq((await api('GET', '/assets/js/roles.js')).status, 200);
  // %2e%2e%2f 不会被 URL 解析器折叠成普通路径，解出来是 ../server/db.js，必须被静态托管拒绝
  const trav = await api('GET', '/%2e%2e%2fserver%2fdb.js');
  ok(trav.status === 403 || trav.status === 404, '拒绝目录穿越：' + trav.status);
  ok(trav.text.indexOf('DatabaseSync') < 0, '越界文件内容不外泄');
  const { r, cookie } = await login('sales');
  eq(r.status, 200);
  eq((await api('GET', '/api/auth/me', undefined, cookie)).status, 200);
  const lo = await api('POST', '/api/auth/logout', {}, cookie);
  eq(lo.status, 200); eq(lo.body.ok, true);
  ok(/Max-Age=0/.test(lo.setCookie[0] || ''), 'logout 清 Cookie');
  eq((await api('GET', '/api/auth/me', undefined, cookie)).status, 401, '旧 Cookie 退出后立即失效');
  eq((await api('GET', '/api/summary', undefined, cookie)).status, 401);
  eq((await api('GET', '/api/summary', undefined, ctx.sales)).status, 200, '其他会话不受影响');
});

async function main() {
  db = open(dbFile);
  seed.seed(db);
  server = createServer(db);
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  base = 'http://127.0.0.1:' + server.address().port;
  for (const [name, fn] of tests) {
    try {
      await fn();
      passed += 1;
      console.log('  ok - ' + name);
    } catch (err) {
      if (process.env.B18_DEBUG) console.error(err);
      const msg = String((err && err.message) || err).split('\n')[0];
      failures.push(name + ' :: ' + msg);
      console.log('  FAIL - ' + name + ' :: ' + msg);
    }
  }
  await new Promise((res) => server.close(res));
  try { db.close(); } catch (err) {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (err) {}
  console.log('\n' + passed + ' api test groups passed, ' + assertions + ' assertions.');
  if (failures.length) {
    console.error('\nFAILED ' + failures.length + ' group(s):');
    failures.forEach((x) => console.error('  - ' + x));
    process.exit(1);
  }
}
main().catch((err) => { console.error(err); process.exit(1); });
