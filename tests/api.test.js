'use strict';

// B18 演示后端 API 自测：零依赖，Node ≥ 22.5（node:sqlite + fetch）。
// 运行：node tests/api.test.js
// 覆盖（v1.7）：员工登录会话 → 共用访客免登录（/api/guest/state / sync / actions）→ 业务员确定预约 → 管家现场确认 →
//       业务员生成合同并签乙方 → 访客签甲方 → 管家 12 道工序 / 施工项 / 采购 / 竣工验收 → 管理员只读 → 动态流水 →
//       持久化 → v1.6 旧库迁移 → 退出。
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

const ctx = { sales: '', manager: '', admin: '', id: 0 };
let state = null; // 最近一次动作返回的服务端权威 state

// v1.7：客户系统是免登录的共用访客。GET 共用订单 / POST 本地算好的 state（/api/guest/sync）/ 服务端动作（/api/guest/actions）。
async function guestState() {
  const r = await api('GET', '/api/guest/state');
  eq(r.status, 200, 'GET /api/guest/state → 200');
  return r;
}
// 访客的服务端权威动作（相当于 v1.6 里客户账号调 /api/actions）；HTTP 必须是 200，业务结果看 body.ok
async function guestAct(action, args) {
  const r = await api('POST', '/api/guest/actions', { action, args: args || [] });
  eq(r.status, 200, 'POST /api/guest/actions ' + action + ' → 200');
  return r;
}

test('健康检查 + 登录：只有 3 个独立员工账号（密码 b18demo）；旧 customer 与访客不能登录；未登录 401', async () => {
  const h = await api('GET', '/api/health');
  eq(h.status, 200); eq(h.body.ok, true); eq(h.body.name, 'b18-jiugai-yun'); eq(h.body.version, '1.9.0');
  eq((await api('POST', '/api/auth/login', { username: 'customer', password: 'b18demo' })).status, 401, 'v1.6 的 customer 账号已不存在');
  eq((await api('POST', '/api/auth/login', { username: 'guest', password: 'b18demo' })).status, 401, '访客不能登录管理系统');
  eq((await api('POST', '/api/auth/login', { username: 'sales', password: 'wrong' })).status, 401);
  eq((await api('POST', '/api/auth/login', { username: 'nobody', password: 'b18demo' })).status, 401);
  eq((await api('GET', '/api/auth/me')).status, 401, '未登录 /api/auth/me 401');
  eq((await api('GET', '/api/summary')).status, 401, '未登录 /api/summary 401');
  eq((await api('POST', '/api/actions', { action: 'selectScheme', args: ['cream'] })).status, 401, '未登录 /api/actions 401');
  for (const u of ['sales', 'manager', 'admin']) {
    const { r, cookie } = await login(u);
    eq(r.status, 200, '登录 ' + u);
    eq(r.body.user.username, u);
    ok(/^b18_sid=[0-9a-f]{48}$/.test(cookie), '下发会话 Cookie');
    ok(/HttpOnly/.test(r.setCookie[0]) && /SameSite=Lax/.test(r.setCookie[0]), 'Cookie 带 HttpOnly / SameSite=Lax');
    const me = await api('GET', '/api/auth/me', undefined, cookie);
    eq(me.status, 200); eq(me.body.user.username, u);
    ctx[u] = cookie;
  }
  // 账号表只有 3 个独立员工，不含访客
  const acc0 = await api('GET', '/api/accounts', undefined, ctx.admin);
  eq(acc0.status, 200);
  deep(acc0.body.accounts.map((a) => a.username), ['sales', 'manager', 'admin']);
  // v1.8：可派工上门人员（工程管家在前、装修业务员其次），需要员工登录；不含管理员 / 访客 / 密码
  eq((await api('GET', '/api/staff')).status, 401, '未登录 /api/staff 401');
  const stf = await api('GET', '/api/staff', undefined, ctx.sales);
  eq(stf.status, 200); eq(stf.body.ok, true);
  deep(stf.body.staff.map((x) => x.username), ['manager', 'sales']);
  deep(stf.body.staff.map((x) => x.role), ['manager', 'sales']);
  deep(stf.body.staff.map((x) => x.name), ['张工', '李顾问']);
  ok(stf.body.staff.every((x) => !('password_hash' in x) && !('salt' in x) && !('id' in x)), 'staff 只给 username / role / name');
  eq((await api('GET', '/api/staff', undefined, ctx.admin)).status, 200, '管理员也能读可派工人员');
});

test('客户系统（共用访客）：/api/guest/state 免登录 → 选色 / 暂估 / 预约 / 下单；只能做客户角色动作', async () => {
  const st = await guestState();
  eq(st.body.ok, true);
  eq(st.body.owner, true, '访客拿到的就是共用订单');
  ctx.id = st.body.id;
  eq(st.body.state.version, 5);
  eq(st.body.state.step, 'inquiry');
  eq(st.body.state.contract, null);
  eq(st.body.state.build, null);
  eq(st.body.undo.depth, 0);
  // 两个「浏览器」不带 Cookie 看到的是同一份共用订单
  eq((await guestState()).body.id, ctx.id, '共用访客：同一份订单');
  // 访客不能用管理接口（不带员工会话一律 401）
  eq((await api('GET', '/api/summary')).status, 401);
  eq((await api('GET', '/api/orders')).status, 401);
  eq((await api('GET', '/api/accounts')).status, 401);
  eq((await api('GET', '/api/events')).status, 401);
  // v1.6 的 /api/state 与 /api/sync 已删除：未登录 401，员工登录后 404
  eq((await api('GET', '/api/state')).status, 401);
  eq((await api('POST', '/api/sync', { action: 'selectScheme', state: st.body.state })).status, 401);
  eq((await api('GET', '/api/state?id=' + ctx.id, undefined, ctx.sales)).status, 404, '/api/state 已删除');
  eq((await api('POST', '/api/sync', { id: ctx.id, action: 'confirmAppointment', state: st.body.state }, ctx.sales)).status, 404, '/api/sync 已删除');
  // 访客不能做员工动作：403 + 角色文案 + 不写库
  const deny = await api('POST', '/api/guest/actions', { action: 'confirmOnsite', args: [] });
  eq(deny.status, 403);
  ok(/需由「工程管家」完成（当前角色：客户）/.test(deny.body.error), deny.body.error);
  const deny2 = await api('POST', '/api/guest/actions', { action: 'confirmAppointment', args: [] });
  eq(deny2.status, 403);
  ok(/需由「装修业务员 或 管理员」完成/.test(deny2.body.error));
  eq((await guestState()).body.state.onsiteConfirmed, false);

  let r = await guestAct('selectScheme', ['cream']);
  eq(r.body.ok, true);
  eq(r.body.state.scheme, 'cream');
  eq((await guestState()).body.state.scheme, 'cream', '动作结果已落库');
  r = await guestAct('generateEstimate', []);
  eq(r.body.ok, true);
  r = await guestAct('bookAppointment', [{ date: '2026-12-29', slot: '上午 9:00–12:00', address: '昆明市五华区演示地址', contact: '访客', note: '保留木地板' }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.appointment.status, 'pending');
  ok(/^YY-\d{8}-\d{4}$/.test(state.appointment.code), '预约编号 YY-YYYYMMDD-NNNN');
  eq(state.step, 'appointment');
  r = await guestAct('placeOrder', []);
  eq(r.body.ok, true);
  state = r.body.state;
  ok(/^DD-\d{8}-\d{4}$/.test(state.order.code), '订单号 DD-YYYYMMDD-NNNN');
  eq(state.order.total, 960, '下单金额按当前暂估 960 冻结');
  ok(state.history.some((e) => e.type === 'order_placed'));
  // 访客动作记在 guest 名下
  const ev0 = await api('GET', '/api/events', undefined, ctx.sales);
  eq(ev0.body.events[0].actor, 'guest');
  eq(ev0.body.events[0].role, 'customer');
});

test('/api/guest/sync：访客本地先算 → 服务端按客户角色复核 + normalize 后落库；越权 403；忽略员工 Cookie', async () => {
  const cur = (await guestState()).body;
  // 合法：访客 sync selectScheme，把 scheme 改成 grey
  const next = JSON.parse(JSON.stringify(cur.state));
  next.scheme = 'grey';
  const okSync = await api('POST', '/api/guest/sync', { action: 'selectScheme', state: next, undo: JSON.stringify({ stack: [] }) });
  eq(okSync.status, 200); eq(okSync.body.ok, true);
  eq((await guestState()).body.state.scheme, 'grey', 'sync 已写入数据库');
  // 归一化：改回 cream，同时塞入未知字段与旧版本号
  next.scheme = 'cream'; next.evil = 'x'; next.version = 1;
  eq((await api('POST', '/api/guest/sync', { action: 'selectScheme', state: next })).status, 200);
  const back = (await guestState()).body.state;
  eq(back.scheme, 'cream'); eq(back.version, 5); ok(!('evil' in back));
  // 越权：访客 sync confirmOnsite → 403，不落库
  const badState = JSON.parse(JSON.stringify(back));
  badState.onsiteConfirmed = true;
  const deny = await api('POST', '/api/guest/sync', { action: 'confirmOnsite', state: badState });
  eq(deny.status, 403);
  ok(/需由「工程管家」完成/.test(deny.body.error));
  eq((await guestState()).body.state.onsiteConfirmed, false, '越权 sync 不改数据库');
  // 未知动作不允许（roles.can 对未列出动作默认放行，接口层单独拦）
  eq((await api('POST', '/api/guest/sync', { action: 'dropTable', state: back })).status, 403);
  // 员工在同一浏览器登录了管理系统 → 带员工 Cookie 打访客接口仍按「客户」角色处理，不能借此提权
  const viaStaff = await api('POST', '/api/guest/sync', { action: 'confirmAppointment', state: back }, ctx.sales);
  eq(viaStaff.status, 403);
  ok(/当前角色：客户/.test(viaStaff.body.error), viaStaff.body.error);
  eq((await guestState()).body.state.appointment.status, 'pending');
  // 带员工 Cookie 读访客状态：拿到的仍是访客订单
  const gs = await api('GET', '/api/guest/state', undefined, ctx.sales);
  eq(gs.status, 200); eq(gs.body.owner, true); eq(gs.body.id, ctx.id);
});

test('管理系统 · 预约确认：确定预约 + 安排 / 改派上门人员（管理员与业务员）；角色越权 403；未现场确认不能生成合同', async () => {
  const sum = await api('GET', '/api/summary', undefined, ctx.sales);
  eq(sum.status, 200);
  eq(sum.body.summary.orders, 1);
  eq(sum.body.summary.pendingAppointments, 1, '客户提交的预约待确认');
  eq(sum.body.summary.pendingContracts, 0);
  const orders = await api('GET', '/api/orders', undefined, ctx.sales);
  eq(orders.status, 200); eq(orders.body.orders.length, 1);
  eq(orders.body.orders[0].id, ctx.id);
  eq(orders.body.orders[0].customer, '访客');
  eq(orders.body.orders[0].appointment.status, 'pending');
  eq(orders.body.orders[0].appointment.assignee, '', '还没安排上门人员');
  eq(orders.body.orders[0].appointment.assigneeRole, '');
  // 角色拒绝：业务员不能现场确认 / 不能做施工动作 / 不能看账号；工程管家不能确定预约或派工
  const deny = await api('POST', '/api/actions', { id: ctx.id, action: 'confirmOnsite', args: [] }, ctx.sales);
  eq(deny.status, 403);
  ok(/需由「工程管家」完成（当前角色：装修业务员）/.test(deny.body.error), deny.body.error);
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'startNode', args: ['kickoff'] }, ctx.sales)).status, 403);
  eq((await api('GET', '/api/accounts', undefined, ctx.sales)).status, 403);
  const denyMgr = await api('POST', '/api/actions', { id: ctx.id, action: 'confirmAppointment', args: [{ name: '张工', assignee: '张工', assigneeRole: 'manager' }] }, ctx.manager);
  eq(denyMgr.status, 403);
  ok(/需由「装修业务员 或 管理员」完成（当前角色：工程管家）/.test(denyMgr.body.error), denyMgr.body.error);
  // 现场核查前不能生成合同（动作允许，但业务校验失败 → HTTP 200 + ok:false）
  const early = await act(ctx.sales, ctx.id, 'createContract', []);
  eq(early.body.ok, false);
  eq(early.body.error, '现场核查确认后才能生成合同。');
  // 管理员一次完成「确定预约 + 安排张工（工程管家）」
  let r = await act(ctx.admin, ctx.id, 'confirmAppointment', [{ name: '管理员', assignee: '张工', assigneeRole: 'manager' }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.appointment.status, 'confirmed');
  eq(state.appointment.confirmedBy, '管理员', '管理员确认写入传入的登录人姓名');
  ok(state.appointment.confirmedAt > 0);
  eq(state.appointment.assignee, '张工');
  eq(state.appointment.assigneeRole, 'manager');
  eq(state.appointment.assignedBy, '管理员');
  ok(state.appointment.assignedAt > 0);
  const at = state.appointment.confirmedAt;
  const sum2 = await api('GET', '/api/summary', undefined, ctx.sales);
  eq(sum2.body.summary.pendingAppointments, 0, '确认后待确认预约清零');
  eq(sum2.body.orders[0].appointment.assignee, '张工', '摘要带出上门人员');
  eq(sum2.body.orders[0].appointment.assigneeRole, 'manager');
  // 装修业务员改派给李顾问（装修业务员）：不改确认时间与确认人
  r = await act(ctx.sales, ctx.id, 'confirmAppointment', [{ name: '李顾问', assignee: '李顾问', assigneeRole: 'sales' }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.appointment.confirmedAt, at, '改派不改确认时间');
  eq(state.appointment.confirmedBy, '管理员');
  eq(state.appointment.assignee, '李顾问');
  eq(state.appointment.assigneeRole, 'sales');
  eq(state.appointment.assignedBy, '李顾问');
  ok(state.appointment.assignedAt >= at);
  // 重复同一安排：状态幂等，不改安排 / 确认时间（/api/actions 每次成功仍写一条动态）
  const arrangedAt = state.appointment.assignedAt;
  r = await act(ctx.sales, ctx.id, 'confirmAppointment', [{ name: '李顾问', assignee: '李顾问', assigneeRole: 'sales' }]);
  eq(r.body.ok, true);
  eq(r.body.state.appointment.assignedAt, arrangedAt, '重复安排幂等：不改安排时间');
  eq(r.body.state.appointment.confirmedAt, at);
  // 非法角色 / 空姓名：HTTP 200 + ok:false，且不改状态
  r = await act(ctx.sales, ctx.id, 'confirmAppointment', [{ name: '李顾问', assignee: '张工', assigneeRole: 'admin' }]);
  eq(r.body.ok, false);
  ok(/上门人员角色/.test(r.body.error), r.body.error);
  r = await act(ctx.sales, ctx.id, 'confirmAppointment', [{ name: '李顾问', assignee: '  ', assigneeRole: 'manager' }]);
  eq(r.body.ok, false);
  eq((await api('GET', '/api/orders/' + ctx.id, undefined, ctx.sales)).body.state.appointment.assignee, '李顾问', '被拒绝的派工不改库');
  // 动态流水记下这次改派
  const ev = await api('GET', '/api/events', undefined, ctx.sales);
  eq(ev.body.events[0].action, 'confirmAppointment', '动态流水记下改派');
  eq(ev.body.events[0].actor, 'sales');
  eq(ev.body.events[0].role, 'sales');
});

test('管理系统 · 现场核查：出具核查单 → 双方确认 → 更新报价；施工单有 12 道标准工序 + 2 个采购项', async () => {
  const deny = await api('POST', '/api/actions', { id: ctx.id, action: 'confirmAppointment', args: [] }, ctx.manager);
  eq(deny.status, 403);
  ok(/需由「装修业务员 或 管理员」完成（当前角色：工程管家）/.test(deny.body.error));
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'createContract', args: [] }, ctx.manager)).status, 403);

  // v1.9：未填全核查表结论不能出具核查单
  let r = await act(ctx.manager, ctx.id, 'issueOnsiteReport', [{ by: '张工' }]);
  eq(r.body.ok, false);
  ok(/8 项核查表未记录结论/.test(r.body.error), r.body.error);
  eq(r.body.state.onsiteReport, null, '未填全不出具');
  // 客户系统访客不能出具核查单 / 确认并更新报价（403）
  eq((await api('POST', '/api/guest/actions', { action: 'issueOnsiteReport', args: [] })).status, 403);
  eq((await api('POST', '/api/guest/actions', { action: 'confirmOnsite', args: [] })).status, 403);
  // 工程管家逐项记录核查结论（8 行全部给出结论）
  for (const id of ['paint', 'repair', 'edge', 'floor', 'door', 'window', 'plumbing', 'electric']) {
    eq((await act(ctx.manager, ctx.id, 'setOnsiteCheck', [id, { status: 'ok' }])).body.ok, true, 'setOnsiteCheck ' + id);
  }
  // 第②步：出具核查单 → HC 单号、报价预览 960 → 1,080，但报价未变、不生成施工单
  r = await act(ctx.manager, ctx.id, 'issueOnsiteReport', [{ by: '张工' }]);
  eq(r.body.ok, true);
  state = r.body.state;
  ok(/^HC-\d{8}-\d{4}$/.test(state.onsiteReport.code), 'HC 单号 HC-YYYYMMDD-NNNN');
  eq(state.onsiteReport.issuedBy, '张工');
  eq(state.onsiteReport.quoteBefore, 960);
  eq(state.onsiteReport.quoteAfter, 1080);
  eq(state.onsiteConfirmed, false, '出具不等于确认');
  eq(state.build, null, '出具不生成施工单');
  eq(state.onsiteReport.checks.length, 8);
  let sumIssued = await api('GET', '/api/summary', undefined, ctx.manager);
  eq(sumIssued.body.orders[0].onsite.issued, true, '摘要：已出具核查单');
  eq(sumIssued.body.orders[0].onsite.reportCode, state.onsiteReport.code);
  eq(sumIssued.body.orders[0].onsite.ready, false, '摘要：还没双方确认完');
  // 未双方确认不能更新报价
  r = await act(ctx.manager, ctx.id, 'confirmOnsite', []);
  eq(r.body.ok, false);
  ok(/双方确认未完成/.test(r.body.error) && /待业主/.test(r.body.error), r.body.error);
  // 第③步：客户系统访客只能签业主与已说明，不能签现场核查人
  let g = await guestAct('setOnsiteSign', [{ inspector: '张工' }]);
  eq(g.body.ok, false, '访客不能签现场核查人');
  ok(/现场核查人由工程管家填写/.test(g.body.error), g.body.error);
  g = await guestAct('setOnsiteSign', [{ owner: '王女士', agreed: true }]);
  eq(g.body.ok, true);
  eq(g.body.state.onsiteSign.owner, '王女士');
  eq(g.body.state.onsiteSign.agreed, true);
  eq(g.body.state.onsiteSign.inspector, '', '访客签字不改核查人');
  // 还缺现场核查人 → 不能确认
  r = await act(ctx.manager, ctx.id, 'confirmOnsite', []);
  eq(r.body.ok, false);
  ok(/待现场核查人确认/.test(r.body.error), r.body.error);
  eq((await guestState()).body.state.onsiteConfirmed, false, '缺一方不改报价');
  // 工程管家签现场核查人
  r = await act(ctx.manager, ctx.id, 'setOnsiteSign', [{ inspector: '张工' }]);
  eq(r.body.ok, true);
  sumIssued = await api('GET', '/api/summary', undefined, ctx.manager);
  eq(sumIssued.body.orders[0].onsite.ownerSigned, true);
  eq(sumIssued.body.orders[0].onsite.inspectorSigned, true);
  eq(sumIssued.body.orders[0].onsite.agreed, true);
  eq(sumIssued.body.orders[0].onsite.ready, true, '摘要：双方确认已齐');
  eq(sumIssued.body.orders[0].onsite.confirmed, false);
  // 管理员只读：不能出具 / 撤回 / 确认（403）
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'issueOnsiteReport', args: [] }, ctx.admin)).status, 403);
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'revokeOnsiteReport', args: [] }, ctx.admin)).status, 403);
  eq((await api('POST', '/api/actions', { id: ctx.id, action: 'confirmOnsite', args: [] }, ctx.admin)).status, 403);
  // 工程管家：双方确认并更新报价
  r = await act(ctx.manager, ctx.id, 'confirmOnsite', []);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.onsiteConfirmed, true);
  eq(state.step, 'onsite');
  eq(state.onsiteReport.confirmedAt > 0, true);
  eq(state.onsiteReport.confirmedBy, '工程管家');
  eq(state.build.nodes.length, 12);
  deep(state.build.nodes.map((n) => n.id), ['kickoff', 'protect', 'demolish', 'mep', 'waterproof', 'masonry', 'wood', 'paint', 'cabinet', 'install', 'clean', 'final']);
  deep(state.build.nodes.map((n) => n.name), ['开工交底', '成品保护', '主体拆改', '水电改造', '防水工程', '泥瓦铺贴', '木工工程', '墙面施工', '定制安装', '主材安装', '开荒保洁', '竣工验收']);
  ok(state.build.nodes.every((n) => n.status === 'todo' && Array.isArray(n.doneItems)), '12 道工序初始 todo，带 doneItems');
  deep(state.build.purchase.map((p) => p.id), ['mat-paint', 'mat-repair']);
  eq(state.order.total, 960, '已下单金额冻结，不回写');
  eq(state.contract, null, '现场确认后还没有合同');
  deep(state.onsiteSign, { owner: '王女士', inspector: '张工', agreed: true, ownerAt: state.onsiteSign.ownerAt, inspectorAt: state.onsiteSign.inspectorAt }, '双方签字留在状态里');

  const sum = await api('GET', '/api/summary', undefined, ctx.manager);
  eq(sum.body.orders[0].onsite.confirmed, true, '摘要：已确认并更新报价');
  eq(sum.body.orders[0].onsite.ready, true);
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
  eq(c.partyA, '王女士', '甲方 = 现场核查单上的业主 / 委托人签字');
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
  eq((await guestAct('signContract', ['owner', { name: '访客' }])).body.ok, false, '未勾选同意不能签');
  eq((await guestAct('signContract', ['sales', { name: '李顾问' }])).body.ok, false, '访客不能签乙方');
  r = await guestAct('signContract', ['owner', { name: '访客', agree: true }]);
  eq(r.body.ok, true);
  state = r.body.state;
  eq(state.contract.signA.name, '访客');
  eq(state.contract.status, 'signed', '两方签完合同生效');
  ok(state.contract.signedAt > 0);
  eq(state.step, 'updated', '合同生效后进入施工阶段');
  const ev = await api('GET', '/api/events', undefined, ctx.sales);
  eq(ev.body.events[0].action, 'signContract', '动态流水记下甲方签字');
  eq(ev.body.events[0].actor, 'guest');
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

test('管理员权限：只读查看汇总 / 订单 / 账号，可确定预约与派工（已在预约组验证），其余业务动作 403；动态流水记录每一步', async () => {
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
  eq(acc.body.accounts.length, 3);
  deep(acc.body.accounts.map((a) => a.username), ['sales', 'manager', 'admin']);
  deep(acc.body.accounts.map((a) => a.role), ['sales', 'manager', 'admin']);
  ok(acc.body.accounts.every((a) => a.name && !('password_hash' in a) && !('salt' in a)), '账号列表不含密码散列与盐');
  const probes = [
    ['confirmOnsite', []], ['startNode', ['kickoff']], ['createContract', []],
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

test('持久化：同一个 SQLite 文件用新服务实例读取，共用访客的订单、合同与验收仍在', async () => {
  const db2 = open(dbFile);
  const srv2 = createServer(db2);
  await new Promise((res) => srv2.listen(0, '127.0.0.1', res));
  const b2 = 'http://127.0.0.1:' + srv2.address().port;
  const res = await fetch(b2 + '/api/guest/state');
  eq(res.status, 200);
  const st2 = await res.json();
  eq(st2.ok, true);
  eq(st2.id, ctx.id, '重启后还是同一张访客订单');
  eq(st2.state.contract.status, 'signed');
  eq(st2.state.contract.amount, 960);
  ok(st2.state.build.acceptedAt > 0);
  eq(st2.state.build.nodes.length, 12);
  eq(st2.state.build.acceptBy, '张工');
  eq(st2.state.step, 'updated');
  await new Promise((res2) => srv2.close(res2));
  db2.close();
});

test('v1.6 旧库迁移：customer / 王女士 → 共用访客 guest，订单保留；旧会话失效；两个账号都登不进', async () => {
  const crypto = require('node:crypto');
  const { hashPassword } = require('../server/auth');
  const oldFile = path.join(tmpDir, 'legacy-v16.db');
  const oldDb = open(oldFile);
  const now = Date.now();
  const salt = 'abcd1234';
  const ins = oldDb.prepare('INSERT INTO users(username, password_hash, salt, role, name, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const cid = Number(ins.run('customer', hashPassword(salt, 'b18demo'), salt, 'customer', '王女士', now).lastInsertRowid);
  ins.run('sales', hashPassword(salt, 'b18demo'), salt, 'sales', '李顾问', now);
  ins.run('manager', hashPassword(salt, 'b18demo'), salt, 'manager', '张工', now);
  ins.run('admin', hashPassword(salt, 'b18demo'), salt, 'admin', '管理员', now);
  const legacyState = JSON.stringify({ version: 5, step: 'estimate', scheme: 'cream', customItems: [], officialEdits: {} });
  const oid = Number(oldDb.prepare('INSERT INTO orders(code, owner_id, storage_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('DD-20261228-0001', cid, JSON.stringify({ state: legacyState, undo: null }), now, now).lastInsertRowid);
  oldDb.prepare('INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run('legacytoken', cid, now, now + 86400000);
  oldDb.prepare('INSERT INTO events(order_id, actor, role, action, at) VALUES (?, ?, ?, ?, ?)').run(oid, 'customer', 'customer', 'selectScheme', now);
  seed.seed(oldDb);
  const g = oldDb.prepare("SELECT * FROM users WHERE role = 'customer'").all();
  eq(g.length, 1, '只剩一个访客账号');
  eq(g[0].id, cid, '沿用原客户行 id');
  eq(g[0].username, 'guest');
  eq(g[0].name, '访客');
  eq(oldDb.prepare('SELECT COUNT(*) AS n FROM users WHERE username = ?').get('customer').n, 0, 'customer 账号已不存在');
  const ord = oldDb.prepare('SELECT * FROM orders WHERE id = ?').get(oid);
  eq(ord.owner_id, cid, '订单仍归访客');
  eq(JSON.parse(JSON.parse(ord.storage_json).state).scheme, 'cream', '订单状态原样保留');
  eq(oldDb.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(cid).n, 0, '旧客户会话清空');
  eq(oldDb.prepare('SELECT actor FROM events WHERE order_id = ?').get(oid).actor, 'guest', '旧事件 actor 改为 guest');
  eq(oldDb.prepare('SELECT COUNT(*) AS n FROM orders WHERE owner_id = ?').get(cid).n, 1, '只预置一张访客订单');
  // 再 seed 一次幂等
  seed.seed(oldDb);
  eq(oldDb.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'").get().n, 1);
  eq(oldDb.prepare('SELECT COUNT(*) AS n FROM users').get().n, 4, '员工 3 + 访客 1');
  // 起服务验证：访客接口直接拿到旧订单；customer / guest 都登不进
  const srv = createServer(oldDb);
  await new Promise((res) => srv.listen(0, '127.0.0.1', res));
  const b3 = 'http://127.0.0.1:' + srv.address().port;
  const gs = await (await fetch(b3 + '/api/guest/state')).json();
  eq(gs.id, oid); eq(gs.state.scheme, 'cream');
  const lg = await fetch(b3 + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'customer', password: 'b18demo' }) });
  eq(lg.status, 401);
  const lg2 = await fetch(b3 + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'guest', password: 'b18demo' }) });
  eq(lg2.status, 401);
  const meOld = await (await fetch(b3 + '/api/auth/me', { headers: { Cookie: 'b18_sid=legacytoken' } })).json();
  eq(meOld.ok, false, '旧 customer 会话 Cookie 失效');
  await new Promise((res) => srv.close(res));
  oldDb.close();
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
