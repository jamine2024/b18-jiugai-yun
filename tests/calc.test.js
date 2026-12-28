'use strict';

// 纯 Node 自测：不引入任何 npm 依赖，用 vm 把浏览器脚本装进带假 localStorage 的沙箱。
// 运行：node tests/calc.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const scripts = [
  'assets/js/catalog.js',
  'assets/js/contract.js',
  'assets/js/data.js',
  'assets/js/calc.js',
  'assets/js/store.js',
  'assets/js/actions.js'
];

let assertions = 0;
let passed = 0;

function makeStorage(seed) {
  const data = Object.assign({}, seed || {});
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; },
    keys() { return Object.keys(data); }
  };
}

function boot(storage) {
  const sandbox = { console, localStorage: storage };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of scripts) {
    const full = path.join(root, file);
    new vm.Script(fs.readFileSync(full, 'utf8'), { filename: file }).runInContext(sandbox);
  }
  return sandbox.window.B18;
}

function ok(value, message) { assertions += 1; assert.ok(value, message); }
function eq(actual, expected, message) { assertions += 1; assert.strictEqual(actual, expected, message); }
function deep(actual, expected, message) {
  assertions += 1;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, message);
}
function test(name, fn) {
  B18.actions.resetDemo();
  fn();
  passed += 1;
  console.log('  ok - ' + name);
}

const storage = makeStorage();
const B18 = boot(storage);
const key = B18.STORAGE_KEY;
const ids = (rows) => rows.map((r) => r.id);
const byId = (rows, id) => rows.find((r) => r.id === id);
const buildView = (state) => B18.quote.build.view(state);
const purchaseById = (view, id) => view.purchase.find((p) => p.id === id);
const nodeById = (view, id) => view.nodes.find((n) => n.id === id);
const rowCount = (state) => B18.quote.rows(state).length;

function officialReady() {
  B18.actions.selectScheme('cream');
  B18.actions.generateEstimate();
  B18.actions.bookAppointment({ date: '2026-12-29', slot: '上午 9:00–12:00', address: '昆明市五华区演示地址', contact: '王女士', note: '保留木地板' });
}

test('目录：16 色 / 4 族 / 5 类 25 项 / 6 方案模板 + 1 隐藏范围模板 / 11 单位', () => {
  const c = B18.catalog;
  eq(c.COLORS.length, 16);
  eq(c.COLORS.filter((x) => x.official).length, 2);
  eq(c.COLORS.filter((x) => !x.official).length, 14);
  eq(c.COLOR_FAMILIES.length, 4);
  eq(c.CATEGORIES.length, 5);
  eq(c.LIBRARY.length, 25);
  eq(c.TEMPLATES.filter((t) => !t.hidden).length, 6);
  eq(c.TEMPLATES.filter((t) => t.hidden).length, 1);
  eq(c.TEMPLATE_BY_ID.scope.hidden, true);
  eq(c.TEMPLATES.filter((t) => t.isOfficial).length, 1);
  eq(c.UNITS.length, 11);
  ok(c.UNITS.indexOf('间') >= 0, 'UNITS 增加「间」');
  ok(c.LIBRARY.every((it) => it.materialName && it.defaultUnit && Array.isArray(it.tags)), '每个项目都要有单位、标签与 materialName');
  ok(c.COLORS.filter((x) => !x.official).every((x) => x.family && x.img), '每个演示色都要有分组与图片路径');
  ok(c.TEMPLATES.filter((t) => !t.isOfficial).every((t) => t.scope.length >= 0), '扩展模板要有范围定义');
});

test('模拟数据保留组委会 7 条原始记录', () => {
  eq(B18.data.records.length, 7);
  eq(B18.data.records[0].item, '墙面涂刷');
  eq(B18.data.records[0].qty, 32);
  eq(B18.data.records[0].price, 30);
  eq(B18.data.records[5].item, '基层局部修补');
  eq(B18.data.records[5].qty, 3);
  eq(B18.data.records[5].price, 40);
  eq(B18.data.records[6].note, '已完成现场检查，未采购');
  ok(/组委会模拟资料/.test(B18.data.source));
});

test('初始状态与官方初始暂估：960 元，3 项待核查，无扩展', () => {
  const s = B18.store.get();
  eq(s.version, 4);
  eq(s.templateId, 'official');
  eq(s.step, 'inquiry');
  eq(s.scheme, null);
  eq(s.appointment, null);
  eq(s.onsiteConfirmed, false);
  eq(s.progress, undefined);
  eq(s.procurement, undefined);
  eq(s.order, null);
  eq(s.build, null);
  eq(s.customItems.length, 0);
  deep(ids(B18.quote.rows(s)), ['paint', 'edge', 'floor', 'date']);
  const t = B18.quote.totals(s);
  eq(t.officialTotal, 960); eq(t.customTotal, 0); eq(t.total, 960);
  eq(t.officialPending, 3); eq(t.pendingCount, 3);
  eq(t.hasCustom, false); eq(t.hasPriced, false);
  eq(B18.quote.procurement(s).length, 0);
});

test('待核查行不出现 0 元或空金额，官方行锁定', () => {
  const rows = B18.quote.rows(B18.store.get());
  for (const id of ['edge', 'floor', 'date']) {
    const row = byId(rows, id);
    eq(row.status, 'pending');
    ok(row.amount == null && row.price == null && row.qty == null, id + ' 不应有金额/单价/数量');
    ok(row.source === 'official' && row.locked === true, id + ' 应为官方锁定行');
  }
  eq(byId(rows, 'paint').locked, true);
  eq(byId(rows, 'paint').source, 'official');
});

test('16 色都能选为主色；非法配色被拒绝；主色写入历史', () => {
  for (const bad of ['toString', 'constructor', '__proto__', '', null, 'pink']) {
    const res = B18.actions.selectScheme(bad);
    eq(res.ok, false, '非法配色应被拒绝: ' + String(bad));
    eq(B18.store.get().scheme, null);
  }
  for (const c of B18.catalog.COLORS) {
    eq(B18.actions.selectScheme(c.id).ok, true, '合法色应可选: ' + c.id);
    eq(B18.store.get().scheme, c.id);
  }
  eq(B18.actions.selectScheme('peak_green').ok, false);
  eq(B18.actions.selectScheme('pea_green').ok, true);
  eq(B18.store.get().scheme, 'pea_green');
  eq(B18.store.get().step, 'design');
  ok(B18.store.get().history.some((e) => e.type === 'color_primary' && /豆绿/.test(e.text)));
  eq(JSON.parse(storage.getItem(key)).scheme, 'pea_green');
});

test('对比色：默认官方两色，最多 3 个，至少保留 1 个', () => {
  const s = B18.store.get();
  deep(s.compareColors, ['cream', 'grey']);
  eq(B18.actions.toggleCompareColor('pea_green').ok, true);
  deep(B18.store.get().compareColors, ['cream', 'grey', 'pea_green']);
  const full = B18.actions.toggleCompareColor('mist_blue');
  eq(full.ok, false);
  deep(B18.store.get().compareColors, ['cream', 'grey', 'pea_green']);
  eq(B18.actions.toggleCompareColor('grey').ok, true);
  deep(B18.store.get().compareColors, ['cream', 'pea_green']);
  eq(B18.actions.toggleCompareColor('cream').ok, true);
  deep(B18.store.get().compareColors, ['pea_green']);
  const last = B18.actions.toggleCompareColor('pea_green');
  eq(last.ok, false);
  deep(B18.store.get().compareColors, ['pea_green']);
});

test('未选配色不能生成暂估单；选色后可生成', () => {
  const res = B18.actions.generateEstimate();
  eq(res.ok, false);
  ok(typeof res.error === 'string' && res.error.length > 0);
  eq(B18.store.get().step, 'inquiry');
  eq(B18.actions.selectScheme('cream').ok, true);
  eq(B18.actions.generateEstimate().ok, true);
  eq(B18.store.get().step, 'estimate');
  ok(B18.store.get().history.some((e) => e.type === 'estimate_created'));
});

test('预约表单校验与保存', () => {
  eq(B18.actions.bookAppointment({}).ok, false);
  eq(B18.actions.bookAppointment({ date: '2026-12-29', slot: '上午 9:00–12:00', address: '昆明市五华区演示地址' }).ok, false);
  eq(B18.store.get().step, 'inquiry');
  const res = B18.actions.bookAppointment({
    date: ' 2026-12-29 ', slot: ' 上午 9:00–12:00 ', address: ' 昆明市五华区演示地址 ',
    contact: ' 王女士 ', note: ' 保留木地板，下午联系 '
  });
  eq(res.ok, true);
  const a = B18.store.get().appointment;
  eq(a.date, '2026-12-29');
  eq(a.slot, '上午 9:00–12:00');
  eq(a.address, '昆明市五华区演示地址');
  eq(a.contact, '王女士');
  eq(a.note, '保留木地板，下午联系');
  ok(typeof a.createdAt === 'number' && a.createdAt > 0);
  eq(B18.store.get().step, 'appointment');
  ok(B18.store.get().history.some((e) => e.type === 'appointment_booked'));
});

test('无施工单时：采购 / 节点 / 日志动作全部被拒绝', () => {
  eq(B18.actions.orderPurchase('mat-paint').ok, false);
  eq(B18.actions.receivePurchase('mat-paint', 32).ok, false);
  eq(B18.actions.acceptPurchase('mat-paint').ok, false);
  eq(B18.actions.startNode('protect').ok, false);
  eq(B18.actions.finishNode('protect').ok, false);
  eq(B18.actions.addJournal('还没确认现场').ok, false);
  eq(B18.store.get().onsiteConfirmed, false);
  eq(B18.store.get().build, null);
  eq(B18.store.get().order, null);
});

test('官方现场确认：1,080 元、3 项待核查、2 行采购、1 条历史', () => {
  officialReady();
  eq(B18.actions.confirmOnsite().ok, true);
  const s = B18.store.get();
  eq(s.onsiteConfirmed, true);
  eq(s.step, 'updated');
  const t = B18.quote.totals(s);
  eq(t.officialTotal, 1080); eq(t.total, 1080); eq(t.officialPending, 3); eq(t.pendingCount, 3);
  deep(ids(B18.quote.rows(s)), ['paint', 'repair', 'edge', 'floor', 'date']);
  const repair = byId(B18.quote.rows(s), 'repair');
  eq(repair.qty, 3); eq(repair.price, 40); eq(repair.amount, 120); eq(repair.status, 'confirmed');
  const list = B18.quote.procurement(s);
  eq(list.length, 2);
  eq(list[0].id, 'mat-paint'); eq(list[0].material, '墙面涂料'); eq(list[0].qty, 32); eq(list[0].unit, '平方米'); eq(list[0].nodeId, 'paint'); eq(list[0].source, '墙面涂刷');
  eq(list[1].id, 'mat-repair'); eq(list[1].material, '基层修补材料'); eq(list[1].qty, 3); eq(list[1].unit, '平方米'); eq(list[1].nodeId, 'paint'); eq(list[1].source, '基层局部修补');
  ok(list.every((p) => !('price' in p) && !('brand' in p) && !('status' in p)), '采购项只描述物料、数量与所属节点');
  // 现场确认同时生成订单（缺省自动补 DD 单）与施工单（3 节点 + 2 采购项待采购）
  ok(/^DD-\d{8}-\d{4}$/.test(s.order.code), '订单号 DD-YYYYMMDD-NNNN');
  eq(s.order.total, 1080);
  ok(/^SG-\d{8}-\d{4}$/.test(s.build.code), '施工单号 SG-YYYYMMDD-NNNN');
  eq(s.build.orderCode, s.order.code);
  ok(s.build.at >= s.order.at && s.order.at > 0, '施工单时间晚于等于下单时间');
  deep(s.build.nodes.map((n) => n.id), ['protect', 'paint', 'final']);
  deep(s.build.nodes.map((n) => n.name), ['成品保护', '墙面施工', '竣工验收']);
  deep(s.build.purchase.map((p) => p.id), ['mat-paint', 'mat-repair']);
  ok(s.build.purchase.every((p) => p.status === 'todo' && p.qty > 0 && p.orderedAt === 0 && p.acceptedAt === 0));
  const v = buildView(s);
  eq(v.done, 0); eq(v.total, 3); eq(v.pct, 0); eq(v.accepted, 0); eq(v.purchaseTotal, 2);
  eq(nodeById(v, 'protect').ready, true, '成品保护没有采购项，可以直接开工');
  eq(nodeById(v, 'paint').ready, false);
  deep(nodeById(v, 'paint').reasons, ['等「成品保护」完成', '等 墙面涂料、基层修补材料 进场']);
  deep(nodeById(v, 'final').reasons, ['等「墙面施工」完成']);
  ok(s.history.some((e) => e.type === 'onsite_confirmed' && /120/.test(e.text)));
});

test('重复确认幂等：金额、订单、施工单只生成一次', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const first = JSON.stringify({ build: B18.store.get().build, order: B18.store.get().order });
  B18.actions.confirmOnsite();
  B18.actions.confirmOnsite();
  const s = B18.store.get();
  eq(B18.quote.totals(s).officialTotal, 1080);
  eq(JSON.stringify({ build: s.build, order: s.order }), first, '重复确认不改单号、节点或采购状态');
  eq(s.history.filter((e) => e.type === 'onsite_confirmed').length, 1);
  eq(s.step, 'updated');
});

test('step 只前进不回退，现场确认不回退', () => {
  officialReady();
  B18.actions.confirmOnsite();
  B18.store.patch({ step: 'design' });
  eq(B18.store.get().step, 'updated');
  B18.store.patch({ step: 'not-a-step' });
  eq(B18.store.get().step, 'updated');
  B18.store.patch({ onsiteConfirmed: false });
  eq(B18.store.get().onsiteConfirmed, true);
  eq(B18.quote.totals(B18.store.get()).total, 1080);
});

test('未知字段不进入状态；version=4；无变化的 patch 不通知；subscribe 可取消', () => {
  let calls = 0;
  const off = B18.store.subscribe(() => { calls += 1; });
  B18.store.patch({ evil: 'x', extra: 1 });
  eq(calls, 0, '只含未知字段的 patch：清洗后状态不变，不通知');
  ok(!('evil' in B18.store.get()) && !('extra' in B18.store.get()));
  eq(B18.store.get().version, 4);
  B18.store.patch({ scheme: 'grey' });
  eq(calls, 1);
  off();
  B18.store.patch({ scheme: 'cream' });
  eq(calls, 1);
});

test('官方待核查行可编辑：填数量+单价进入官方合计，可清空、可还原', () => {
  const res = B18.actions.updateItem('edge', { qty: 2, price: 50 });
  eq(res.ok, true);
  let s = B18.store.get();
  ok(s.officialEdits.edge && s.officialEdits.edge.qty === 2 && s.officialEdits.edge.price === 50);
  let row = byId(B18.quote.rows(s), 'edge');
  eq(row.status, 'estimated'); eq(row.amount, 100); eq(row.edited, true); eq(row.qty, 2); eq(row.price, 50);
  let t = B18.quote.totals(s);
  eq(t.officialTotal, 1060); eq(t.officialPending, 2); eq(t.pendingCount, 2); eq(t.hasOfficialEdits, true);
  ok(s.history.some((e) => e.type === 'item_updated' && /官方样例/.test(e.text) && /窗边起皮/.test(e.text)));

  eq(B18.actions.updateItem('edge', { price: '' }).ok, true);
  s = B18.store.get();
  row = byId(B18.quote.rows(s), 'edge');
  eq(row.status, 'pending'); eq(row.amount, null);
  t = B18.quote.totals(s);
  eq(t.officialTotal, 960); eq(t.officialPending, 3);

  eq(B18.actions.updateItem('edge', { price: 50 }).ok, true);
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1060);
  eq(B18.actions.resetOfficialItem('edge').ok, true);
  s = B18.store.get();
  eq(s.officialEdits.edge, undefined);
  t = B18.quote.totals(s);
  eq(t.officialTotal, 960); eq(t.officialPending, 3); eq(t.hasOfficialEdits, false);
  ok(s.history.some((e) => e.type === 'official_reset' && /窗边起皮/.test(e.text)));
});

test('官方已计价行/现场行/日期行可编辑规则；采购按改后数量推导', () => {
  eq(B18.actions.updateItem('paint', { qty: 40 }).ok, true);
  let s = B18.store.get();
  eq(byId(B18.quote.rows(s), 'paint').amount, 1200);
  eq(B18.quote.totals(s).officialTotal, 1200);
  eq(B18.actions.updateItem('edge', { qty: -2 }).ok, false);
  eq(B18.actions.updateItem('edge', { price: 'abc' }).ok, false);
  eq(B18.actions.updateItem('date', { price: 10 }).ok, false);
  eq(B18.actions.updateItem('date', { note: '周六上午再确认' }).ok, true);
  s = B18.store.get();
  eq(byId(B18.quote.rows(s), 'date').note, '周六上午再确认');
  eq(B18.quote.totals(s).officialTotal, 1200);
  eq(B18.actions.updateItem('repair', { price: 50 }).ok, false, '未确认现场不可编辑基层修补');
  officialReady();
  B18.actions.updateItem('paint', { qty: 40 });
  B18.actions.confirmOnsite();
  s = B18.store.get();
  eq(B18.quote.totals(s).officialTotal, 1320);
  let list = B18.quote.procurement(s);
  eq(list.length, 2);
  eq(list[0].qty, 40); eq(list[0].unit, '平方米');
  eq(list[1].qty, 3); eq(list[1].unit, '平方米');
  eq(s.build.purchase[0].qty, 40, '施工单里的采购量按确认时的报价行冻结');
  eq(B18.actions.updateItem('repair', { price: 50 }).ok, true);
  s = B18.store.get();
  eq(byId(B18.quote.rows(s), 'repair').amount, 150);
  eq(B18.quote.totals(s).officialTotal, 1350);
  eq(B18.actions.resetOfficialItem('paint').ok, true);
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1110);
});

test('官方样例加项：默认待核价，不改官方小计', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const before = B18.quote.totals(B18.store.get());
  eq(before.officialTotal, 1080);
  const res = B18.actions.addLibraryItem('grout', { from: 'quote' });
  eq(res.ok, true);
  const s = B18.store.get();
  eq(s.customItems.length, 1);
  const row = B18.quote.rows(s).find((r) => r.itemId === 'grout');
  ok(row && row.status === 'pending' && row.amount === null && row.source === 'library' && row.locked === false);
  const t = B18.quote.totals(s);
  eq(t.officialTotal, 1080); eq(t.customTotal, 0); eq(t.total, 1080);
  eq(t.officialPending, 3); eq(t.pendingCount, 4); eq(t.hasCustom, true); eq(t.hasPriced, false);
  eq(B18.quote.procurement(s).length, 2, '待核价的扩展项不生成采购行');
  ok(s.history.some((e) => e.type === 'item_added' && /美缝/.test(e.text)));
});

test('扩展项填写：数量和单价同时为正才进演示小计；非法值被拒绝', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const id = B18.actions.addLibraryItem('grout').id;
  eq(B18.actions.updateCustomItem(id, { qty: -1 }).ok, false);
  eq(B18.actions.updateCustomItem(id, { qty: 'abc' }).ok, false);
  eq(B18.actions.updateCustomItem(id, { price: 0 }).ok, false);
  eq(B18.actions.updateCustomItem(id, { price: -5 }).ok, false);
  eq(B18.actions.updateCustomItem(id, { qty: 12 }).ok, true);
  let t = B18.quote.totals(B18.store.get());
  eq(t.customTotal, 0); eq(t.pendingCount, 4); eq(t.hasPriced, false);
  eq(B18.actions.updateCustomItem(id, { price: 15 }).ok, true);
  const row = B18.quote.rows(B18.store.get()).find((r) => r.id === id);
  eq(row.status, 'estimated'); eq(row.amount, 180); eq(row.qty, 12); eq(row.price, 15);
  t = B18.quote.totals(B18.store.get());
  eq(t.officialTotal, 1080); eq(t.customTotal, 180); eq(t.total, 1260);
  eq(t.pendingCount, 3); eq(t.hasPriced, true);
  ok(B18.store.get().customItems[0].id === id);
  ok(B18.store.get().history.some((e) => e.type === 'item_updated'));
  eq(B18.actions.updateCustomItem(id, { qty: '' }).ok, true);
  t = B18.quote.totals(B18.store.get());
  eq(t.customTotal, 0); eq(t.pendingCount, 4); eq(t.total, 1080);
  eq(B18.actions.removeCustomItem(id).ok, true);
  t = B18.quote.totals(B18.store.get());
  eq(t.customTotal, 0); eq(t.pendingCount, 3); eq(t.total, 1080); eq(t.hasCustom, false);
  eq(B18.actions.removeCustomItem(id).ok, false);
});

test('切换扩展模板：清空流程、模板项全部待核、官方小计为 0', () => {
  officialReady();
  B18.actions.confirmOnsite();
  eq(B18.actions.switchTemplate('kitchen').ok, true);
  let s = B18.store.get();
  eq(s.templateId, 'kitchen');
  eq(s.step, 'design');
  eq(s.onsiteConfirmed, false);
  eq(s.build, null);
  eq(s.order, null);
  eq(s.appointment, null);
  eq(s.customItems.length, 8);
  const rows = B18.quote.rows(s);
  eq(rows.length, 8);
  ok(rows.every((r) => r.source === 'library' && r.status === 'pending' && r.price === null && r.amount === null));
  let t = B18.quote.totals(s);
  eq(t.officialTotal, 0); eq(t.customTotal, 0); eq(t.total, 0);
  eq(t.officialPending, 0); eq(t.pendingCount, 8); eq(t.hasCustom, true); eq(t.hasPriced, false);
  ok(s.history.some((e) => e.type === 'template_switched' && /厨房局部翻新/.test(e.text)));
  eq(B18.actions.switchTemplate('no-such').ok, false);
});

test('扩展模板：填价进入演示小计；确认不自动注入官方 3㎡×40；采购按 materialName 推导', () => {
  B18.actions.selectScheme('sage');
  B18.actions.switchTemplate('kitchen');
  let s = B18.store.get();
  const wall = s.customItems.find((x) => x.itemId === 'wall_paint');
  eq(B18.actions.updateCustomItem(wall.id, { price: 50 }).ok, true);
  s = B18.store.get();
  let t = B18.quote.totals(s);
  eq(t.officialTotal, 0); eq(t.customTotal, 900); eq(t.total, 900);
  eq(t.pendingCount, 7); eq(t.hasPriced, true);
  eq(B18.actions.confirmOnsite().ok, true);
  s = B18.store.get();
  eq(s.customItems.length, 8, '确认不应自动添加官方修补行');
  t = B18.quote.totals(s);
  eq(t.total, 900); eq(t.pendingCount, 7);
  const list = B18.quote.procurement(s);
  eq(list.length, 1);
  eq(list[0].material, '墙面涂料');
  eq(list[0].qty, 18); eq(list[0].unit, '平方米'); eq(list[0].nodeId, 'paint');
  eq(list[0].source, '墙面涂刷');
  ok(s.history.some((e) => e.type === 'onsite_confirmed'));
  // 扩展模板：只生成有采购项的工种节点 + 成品保护 + 竣工验收；待核价项不进采购、不生成对应节点
  deep(s.build.nodes.map((n) => n.id), ['protect', 'paint', 'final']);
  eq(s.build.purchase.length, 1);
  eq(s.build.purchase[0].qty, 18);
  eq(s.build.purchase[0].status, 'todo');
  eq(s.order.total, 900);
  const v = buildView(s);
  eq(v.pct, 0); eq(v.total, 3);
  eq(v.accepted, 0); eq(v.purchaseTotal, 1);
  deep(v.nodes.map((n) => n.name), ['成品保护', '墙面施工', '竣工验收']);
});

test('切换回官方 / 恢复官方样例', () => {
  B18.actions.selectScheme('pea_green');
  B18.actions.switchTemplate('bath');
  eq(B18.store.get().templateId, 'bath');
  eq(B18.store.get().customItems.length, 7);
  eq(B18.actions.switchTemplate('official').ok, true);
  let s = B18.store.get();
  eq(s.templateId, 'official');
  eq(s.customItems.length, 0);
  eq(s.onsiteConfirmed, false);
  let t = B18.quote.totals(s);
  eq(t.officialTotal, 960); eq(t.pendingCount, 3); eq(t.total, 960);
  eq(B18.actions.restoreOfficialSample().ok, true);
  s = B18.store.get();
  eq(s.templateId, 'official'); eq(s.scheme, null); eq(s.customItems.length, 0);
  deep(s.compareColors, ['cream', 'grey']);
  eq(B18.quote.totals(s).total, 960);
  ok(s.history.length >= 1 && s.history[s.history.length - 1].type === 'template_switched' && /恢复官方样例/.test(s.history[s.history.length - 1].text));
});

test('v1 旧状态迁移到 v2 官方样例，不丢已选配色与现场状态', () => {
  const seed = {
    version: 1, step: 'updated', scheme: 'grey', appointment: { date: '2026-12-29', slot: '上午 9:00–12:00', address: '旧地址', contact: '王女士', note: '', createdAt: 1 },
    onsiteConfirmed: true, progress: [{ phase: '已核查', at: 1, note: '旧记录' }], updatedAt: 1
  };
  const B = boot(makeStorage({ [key]: JSON.stringify(seed) }));
  const s = B.store.get();
  eq(s.version, 4); eq(s.templateId, 'official'); eq(s.scheme, 'grey');
  eq(s.onsiteConfirmed, true); eq(s.customItems.length, 0); eq(s.history.length, 0);
  eq(B.quote.totals(s).officialTotal, 1080);
  deep(s.compareColors, ['cream', 'grey']);
  // 旧 progress / procurement 丢弃；已现场确认的旧状态按新规则重建订单与施工单
  eq(s.progress, undefined); eq(s.procurement, undefined);
  ok(/^DD-\d{8}-\d{4}$/.test(s.order.code)); eq(s.order.total, 1080);
  eq(s.build.orderCode, s.order.code);
  deep(s.build.nodes.map((n) => n.id), ['protect', 'paint', 'final']);
  deep(s.build.purchase.map((p) => p.material), ['墙面涂料', '基层修补材料']);
  ok(s.build.purchase.every((p) => p.status === 'todo'));
});

test('损坏的 localStorage 不阻塞启动', () => {
  const B = boot(makeStorage({ [key]: '{not-json' }));
  const s = B.store.get();
  eq(s.step, 'inquiry'); eq(s.scheme, null); eq(s.templateId, 'official');
  eq(B.quote.totals(s).total, 960);
});

test('刷新后从 localStorage 恢复扩展状态；重置回到初始', () => {
  B18.actions.selectScheme('cream');
  B18.actions.generateEstimate();
  B18.actions.addLibraryItem('light_replace');
  const id = B18.store.get().customItems[0].id;
  B18.actions.updateCustomItem(id, { qty: 2, price: 88 });
  const B = boot(storage);
  let s = B.store.get();
  eq(s.templateId, 'official'); eq(s.scheme, 'cream'); eq(s.customItems.length, 1);
  eq(s.customItems[0].qty, 2); eq(s.customItems[0].price, 88);
  eq(B.quote.totals(s).customTotal, 176); eq(B.quote.totals(s).officialTotal, 960);
  eq(B.actions.resetDemo().ok, true);
  s = B.store.get();
  eq(s.step, 'inquiry'); eq(s.scheme, null); eq(s.appointment, null);
  eq(s.onsiteConfirmed, false); eq(s.build, null); eq(s.order, null); eq(s.customItems.length, 0); eq(s.history.length, 0);
  eq(storage.getItem(key), null);
  eq(B.quote.totals(s).total, 960);
});

/* ---------- v1.2 五屏增强：咨询 / 配色 / 预约 / 现场核查 / 更新 ---------- */

test('咨询需求采集：只接受固定选项，可清除，未知值不写入', () => {
  eq(B18.actions.saveConsult({ residents: 'yes' }).ok, true);
  eq(B18.actions.saveConsult({ floor: 'keep', deadline: 'friday' }).ok, true);
  let s = B18.store.get();
  eq(s.consult.answers.residents, 'yes');
  eq(s.consult.answers.floor, 'keep');
  eq(s.consult.answers.deadline, 'friday');
  ok(s.consult.at > 0, '记录采集时间');
  eq(B18.actions.saveConsult({ residents: 'maybe', hack: 'x' }).ok, true);
  s = B18.store.get();
  eq(s.consult.answers.residents, 'yes');
  ok(!('hack' in s.consult.answers), '未知键不进入状态');
  B18.actions.saveConsult({ deadline: null });
  eq(B18.store.get().consult.answers.deadline, undefined);
  eq(B18.actions.saveConsult({ residents: '' }).ok, true);
  eq(Object.keys(B18.store.get().consult.answers).length, 1); // 只剩 floor
});

test('问答已读进度：0..11 合法、去重、越界忽略、刷新保留', () => {
  B18.actions.saveConsult({ floor: 'keep' });
  eq(B18.actions.markLearned(3).ok, true);
  eq(B18.actions.markLearned(3).ok, true);
  eq(B18.actions.markLearned(11).ok, true);
  eq(B18.actions.markLearned(-1).ok, false);
  eq(B18.actions.markLearned(12).ok, false);
  eq(B18.actions.markLearned(1.5).ok, false);
  deep(B18.store.get().learned, [3, 11]);
  const B = boot(storage);
  deep(B.store.get().learned, [3, 11]);
  eq(B.store.get().consult.answers.floor, 'keep');
});

test('配色收藏：收藏 / 取消 / 非法色 id 拒绝，刷新后保留', () => {
  eq(B18.actions.toggleFavorite('pea_green').ok, true);
  eq(B18.actions.toggleFavorite('ink_green').ok, true);
  deep(B18.store.get().favorites, ['pea_green', 'ink_green']);
  eq(B18.actions.toggleFavorite('no_such_color').ok, false);
  B18.actions.toggleFavorite('pea_green');
  deep(B18.store.get().favorites, ['ink_green']);
  const B = boot(storage);
  deep(B.store.get().favorites, ['ink_green']);
  eq(B.store.get().scheme, null);
});

test('预约增强：预约编号、房屋情况与手机号校验；修改保留编号与创建时间', () => {
  const r1 = B18.actions.bookAppointment({
    date: '2026-12-29', slot: '上午 9:00–12:00', address: '昆明市五华区演示地址', contact: '王女士',
    note: '', phone: '138 0013 8000', houseType: 'living', area: '60', residents: 'yes', keepFloor: true, deadline: 'friday'
  });
  eq(r1.ok, true);
  ok(/^YY-20261229-\d{4}$/.test(r1.code), '预约编号格式 YY-YYYYMMDD-NNNN');
  let a = B18.store.get().appointment;
  eq(a.code, r1.code);
  eq(a.phone, '138 0013 8000'.replace(/[\s-]/g, ''));
  eq(a.houseType, 'living');
  eq(a.area, 60);
  eq(a.residents, 'yes');
  eq(a.keepFloor, true);
  eq(a.deadline, 'friday');
  const created = a.createdAt;
  ok(created > 0, 'createdAt 写入');

  const badPhone = B18.actions.bookAppointment({ date: '2026-12-30', slot: '下午 14:00–17:00', address: '地址', contact: '李先生', phone: '12345' });
  eq(badPhone.ok, false);
  const badArea = B18.actions.bookAppointment({ date: '2026-12-30', slot: '下午 14:00–17:00', address: '地址', contact: '李先生', area: '0' });
  eq(badArea.ok, false);
  eq(B18.store.get().appointment.date, '2026-12-29');

  const r2 = B18.actions.bookAppointment({ date: '2026-12-30', slot: '下午 14:00–17:00', address: '新地址', contact: '王女士', note: '改期' });
  eq(r2.ok, true);
  a = B18.store.get().appointment;
  eq(a.code, r1.code, '修改保留原预约编号');
  eq(a.createdAt, created, '修改保留创建时间');
  eq(a.date, '2026-12-30');
  ok(a.houseType === '' && a.area === null && a.keepFloor === false, '未提交的选填项按空值处理');
});

test('预约：上门前准备清单勾选、取消预约清空', () => {
  B18.actions.bookAppointment({ date: '2026-12-29', slot: '上午 9:00–12:00', address: '地址', contact: '王女士' });
  eq(B18.actions.toggleApptPrep('floor').ok, true);
  eq(B18.actions.toggleApptPrep('window').ok, true);
  deep(B18.store.get().apptPrep, ['floor', 'window']);
  eq(B18.actions.toggleApptPrep('nope').ok, false);
  B18.actions.toggleApptPrep('floor');
  deep(B18.store.get().apptPrep, ['window']);
  eq(B18.actions.cancelAppointment().ok, true);
  eq(B18.store.get().appointment, null);
  deep(B18.store.get().apptPrep, []);
});

test('现场核查：实测面积 4㎡ × 50 元 → 1,160 元，写入官方改写并保留补充备注', () => {
  eq(B18.actions.confirmOnsite({ repairQty: '4', repairPrice: '50', note: '窗边受潮，先铲除再修补' }).ok, true);
  let s = B18.store.get();
  eq(B18.quote.totals(s).officialTotal, 1160); // 960 + 4×50
  eq(B18.quote.totals(s).officialPending, 3);
  eq(s.officialEdits.repair.qty, 4);
  eq(s.officialEdits.repair.price, 50);
  eq(s.onsiteNote, '窗边受潮，先铲除再修补');
  ok(s.history.some((e) => e.type === 'onsite_confirmed' && e.text.includes('4㎡ × 50 元 = 200 元')), '确认记录按实测口径');
  eq(s.onsiteNote, '窗边受潮，先铲除再修补');
  eq(s.build.purchase[1].material, '基层修补材料');
  eq(s.build.purchase[1].qty, 4, '施工单采购量跟随现场实测面积');
  eq(s.order.total, 1160);
  // 幂等：再次确认不改数字
  eq(B18.actions.confirmOnsite({ repairQty: '9', repairPrice: '9' }).ok, true);
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1160);
  // 还原官方样例后回到 3×40 的 1,080 默认口径
  B18.actions.restoreOfficialSample();
  B18.actions.confirmOnsite();
  s = B18.store.get();
  eq(B18.quote.totals(s).officialTotal, 1080);
  eq(s.officialEdits.repair, undefined);
  eq(s.onsiteNote, '');
});

test('现场核查：实测输入非法时拒绝且不写状态', () => {
  eq(B18.actions.confirmOnsite({ repairQty: '0', repairPrice: '40' }).ok, false);
  eq(B18.actions.confirmOnsite({ repairQty: '3', repairPrice: '-1' }).ok, false);
  eq(B18.actions.confirmOnsite({ repairQty: 'abc', repairPrice: '40' }).ok, false);
  const s = B18.store.get();
  eq(s.onsiteConfirmed, false);
  eq(B18.quote.totals(s).officialTotal, 960);
});

test('v1.4 采购项：待采购 → 已下单 → 已到货 → 已进场，越级与非法数量被拒绝', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const id = 'mat-paint';
  let v = buildView(B18.store.get());
  eq(purchaseById(v, id).status, 'todo');
  eq(B18.actions.acceptPurchase(id).ok, false, '待采购不能直接验收');
  eq(B18.actions.receivePurchase(id).ok, false, '待采购不能直接登记到货');
  eq(B18.actions.orderPurchase('no-such').ok, false);
  eq(B18.actions.orderPurchase(id).ok, true);
  let p = purchaseById(buildView(B18.store.get()), id);
  eq(p.status, 'ordered'); ok(p.orderedAt > 0); eq(p.arrivedAt, 0); eq(p.arrivedQty, null);
  eq(B18.actions.orderPurchase(id).ok, false, '重复下单被拒绝');
  eq(purchaseById(buildView(B18.store.get()), id).status, 'ordered', '被拒动作不改状态');
  eq(B18.actions.acceptPurchase(id).ok, false, '未到货不能验收');
  for (const bad of [0, -3, 'abc', 33]) eq(B18.actions.receivePurchase(id, bad).ok, false, '非法到货数量被拒绝: ' + bad);
  eq(purchaseById(buildView(B18.store.get()), id).status, 'ordered', '非法数量不改状态');
  eq(B18.actions.receivePurchase(id, 32).ok, true);
  p = purchaseById(buildView(B18.store.get()), id);
  eq(p.status, 'arrived'); eq(p.arrivedQty, 32); eq(p.shortfall, 0); ok(p.arrivedAt > 0);
  eq(B18.actions.receivePurchase(id).ok, false, '到齐后不能再补登记');
  eq(B18.actions.acceptPurchase(id).ok, true);
  p = purchaseById(buildView(B18.store.get()), id);
  eq(p.status, 'accepted'); ok(p.acceptedAt > 0);
  eq(B18.actions.acceptPurchase(id).ok, false, '重复验收被拒绝');
  eq(B18.actions.orderPurchase(id).ok, false, '已进场不能回退到下单');
  eq(purchaseById(buildView(B18.store.get()), 'mat-repair').status, 'todo', '另一条采购项不受影响');
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1080);
  eq(B18.quote.procurement(B18.store.get()).length, 2);
  eq(B18.store.get().history.filter((e) => e.type === 'purchase_ordered').length, 1);
  eq(B18.store.get().history.filter((e) => e.type === 'purchase_arrived').length, 1);
  eq(B18.store.get().history.filter((e) => e.type === 'purchase_accepted').length, 1);
});

test('v1.4 到货短少：标缺料并拒绝验收，补登记到货补足后才能进场', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const id = 'mat-repair';
  eq(B18.actions.orderPurchase(id).ok, true);
  eq(B18.actions.receivePurchase(id, 2).ok, true);
  let p = purchaseById(buildView(B18.store.get()), id);
  eq(p.status, 'arrived'); eq(p.qty, 3); eq(p.arrivedQty, 2); eq(p.shortfall, 1);
  const rej = B18.actions.acceptPurchase(id);
  eq(rej.ok, false);
  ok(/到货数量不足（缺 1 平方米）/.test(rej.error), '验收提示缺料数量与单位');
  eq(purchaseById(buildView(B18.store.get()), id).status, 'arrived', '被拒后仍为已到货');
  eq(B18.actions.receivePurchase(id).ok, false, '补登记必须填数量');
  eq(B18.actions.receivePurchase(id, 0).ok, false);
  eq(B18.actions.receivePurchase(id, 2).ok, false, '补到数量不能超过还差的 1 平方米');
  eq(purchaseById(buildView(B18.store.get()), id).arrivedQty, 2, '被拒不改到货数量');
  eq(B18.actions.receivePurchase(id, 1).ok, true, '补到 1 平方米');
  p = purchaseById(buildView(B18.store.get()), id);
  eq(p.status, 'arrived'); eq(p.arrivedQty, 3); eq(p.shortfall, 0);
  eq(B18.actions.receivePurchase(id, 1).ok, false, '到齐后不再接受补登记');
  eq(B18.actions.acceptPurchase(id).ok, true);
  eq(purchaseById(buildView(B18.store.get()), id).status, 'accepted');
});

test('v1.4 节点门禁：前序完成 + 本节点采购项全部进场才可开工；完成节点推进进度直到 100% 完工', () => {
  officialReady();
  B18.actions.confirmOnsite();
  let v = buildView(B18.store.get());
  eq(v.done, 0); eq(v.total, 3); eq(v.pct, 0);
  eq(B18.actions.finishNode('protect').ok, false, '未开始不能完成');
  eq(B18.actions.startNode('paint').ok, false, '前序未完成且采购未进场');
  ok(/还不能开始「墙面施工」/.test(B18.actions.startNode('paint').error));
  eq(B18.actions.startNode('final').ok, false, '竣工验收也受前序约束');
  eq(B18.actions.startNode('no-such').ok, false);
  ok(nodeById(v, 'protect').ready, '成品保护没有采购项，可以直接开工');
  eq(B18.actions.startNode('protect').ok, true);
  eq(B18.actions.startNode('protect').ok, false, '施工中不能重复开工');
  v = buildView(B18.store.get());
  eq(nodeById(v, 'protect').status, 'doing'); eq(v.pct, 0, '开工不推进进度，完成节点才推进');
  eq(B18.actions.finishNode('protect').ok, true);
  eq(B18.actions.finishNode('protect').ok, false, '已完成不能重复完成');
  v = buildView(B18.store.get());
  eq(v.done, 1); eq(v.pct, 33);
  deep(nodeById(v, 'paint').reasons, ['等 墙面涂料、基层修补材料 进场']);
  eq(nodeById(v, 'paint').ready, false);
  eq(B18.actions.startNode('paint').ok, false, '采购未进场不能开工');
  // 只进场一项仍不能开工
  B18.actions.orderPurchase('mat-paint');
  B18.actions.receivePurchase('mat-paint');
  B18.actions.acceptPurchase('mat-paint');
  v = buildView(B18.store.get());
  eq(nodeById(v, 'paint').ready, false);
  deep(nodeById(v, 'paint').reasons, ['等 基层修补材料 进场']);
  eq(B18.actions.startNode('paint').ok, false);
  B18.actions.orderPurchase('mat-repair');
  B18.actions.receivePurchase('mat-repair');
  B18.actions.acceptPurchase('mat-repair');
  v = buildView(B18.store.get());
  eq(v.accepted, 2); eq(v.purchaseTotal, 2);
  eq(nodeById(v, 'paint').ready, true);
  eq(nodeById(v, 'paint').reasons.length, 0);
  eq(nodeById(v, 'final').ready, false, '前一节点未完成，竣工验收不可开工');
  eq(B18.actions.startNode('paint').ok, true);
  eq(B18.actions.finishNode('paint').ok, true);
  v = buildView(B18.store.get());
  eq(v.pct, 67); eq(v.finishedAt, 0);
  eq(nodeById(v, 'final').ready, true);
  eq(B18.actions.startNode('final').ok, true);
  eq(B18.actions.finishNode('final').ok, true);
  v = buildView(B18.store.get());
  eq(v.done, 3); eq(v.pct, 100); ok(v.finishedAt > 0);
  ok(B18.store.get().build.finishedAt > 0, '完工时间写入施工单');
  eq(B18.actions.startNode('final').ok, false);
  eq(B18.actions.finishNode('protect').ok, false);
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1080, '施工推进不改报价');
});

test('v1.4 施工日志：必须现场确认，去掉首尾空白、≤200 字、最多 20 条', () => {
  eq(B18.actions.addJournal('还没确认现场').ok, false);
  officialReady();
  B18.actions.confirmOnsite();
  eq(B18.actions.addJournal('   ').ok, false);
  eq(B18.actions.addJournal('墙面基层清理完成').ok, true);
  eq(B18.actions.addJournal('明天开始涂刷').ok, true);
  eq(B18.store.get().journal.length, 2);
  eq(B18.store.get().journal[0].text, '墙面基层清理完成');
  ok(B18.store.get().journal[0].at > 0);
  eq(B18.actions.addJournal('字'.repeat(260)).ok, true);
  eq(B18.store.get().journal[2].text.length, 200);
  for (let i = 0; i < 25; i++) B18.actions.addJournal('日志 ' + i);
  eq(B18.store.get().journal.length, 20, '最多保留 20 条');
  eq(B18.store.get().journal[19].text, '日志 24');
});

test('新增字段的存储清洗：脏数据不污染状态', () => {
  const dirty = {
    version: 2, templateId: 'official', step: 'inquiry',
    consult: { answers: { residents: 'yes', floor: 'explode', deadline: 123 }, at: 'x' },
    learned: [1, 1, 2, 99, 'a', 3.5],
    favorites: ['cream', 'nope', 'cream', 5],
    apptPrep: ['floor', 'floor', 'nope'],
    order: { code: 'BAD', total: 5, at: 1 },
    build: { code: 'SG-1', nodes: [{ id: 'nope' }, null], purchase: [{ id: 'x', qty: -1 }] },
    journal: [{ at: 1, text: 'ok' }, { at: 2, text: '' }, null],
    onsiteNote: ' n '.repeat(300),
    appointment: { date: '2026-12-29', slot: '上午 9:00–12:00', address: '地址', contact: '王女士', phone: '138 0013 8000'.replace(/[\s-]/g, ''), area: 60, keepFloor: true, code: 'YY-20261229-1234', evil: 1 }
  };
  const B = boot(makeStorage({ [key]: JSON.stringify(dirty) }));
  const s = B.store.get();
  deep(s.consult.answers, { residents: 'yes' });
  eq(s.consult.at, 0);
  deep(s.learned, [1, 2]);
  deep(s.favorites, ['cream']);
  deep(s.apptPrep, ['floor']);
  eq(s.version, 4);
  eq(s.order, null, '非法订单号被丢弃');
  eq(s.build, null, '没有合法节点的施工单被丢弃');
  eq(s.procurement, undefined);
  eq(s.journal.length, 1);
  eq(s.journal[0].text, 'ok');
  eq(s.onsiteNote.length, 200);
  eq(s.appointment.phone.length, 11);
  eq(s.appointment.area, 60);
  eq(s.appointment.keepFloor, true);
  eq(s.appointment.code, 'YY-20261229-1234');
  ok(!('evil' in s.appointment), 'appointment 未知字段被丢弃');
});

test('新增字段随重置清空；切换扩展模板保留咨询 / 收藏 / 已读', () => {
  B18.actions.saveConsult({ residents: 'yes' });
  B18.actions.markLearned(2);
  B18.actions.toggleFavorite('sage');
  B18.actions.bookAppointment({ date: '2026-12-29', slot: '上午 9:00–12:00', address: '地址', contact: '王女士' });
  B18.actions.toggleApptPrep('floor');
  B18.actions.confirmOnsite();
  B18.actions.addJournal('日志');
  B18.actions.orderPurchase('mat-paint');
  B18.actions.startNode('protect');
  B18.actions.switchTemplate('kitchen');
  let s = B18.store.get();
  eq(s.consult.answers.residents, 'yes');
  deep(s.learned, [2]);
  deep(s.favorites, ['sage']);
  eq(s.appointment, null);
  deep(s.apptPrep, []);
  eq(s.build, null);
  eq(s.order, null);
  eq(s.journal.length, 0);
  eq(s.onsiteNote, '');
  B18.actions.resetDemo();
  s = B18.store.get();
  deep(s.consult.answers, {});
  deep(s.learned, []);
  deep(s.favorites, []);
  eq(s.build, null);
  eq(s.order, null);
  eq(s.journal.length, 0);
  eq(s.onsiteNote, '');
});

/* ================= v1.3：改造范围（整屋 / 局部·整间重做 / 只改一部分）+ 风格 → 配色 ================= */

test('v1.3 目录：6 风格覆盖 14 演示色，官方 2 色只在官方风格；8 条演示参考区间带来源', () => {
  const c = B18.catalog;
  eq(c.STYLES.length, 6);
  eq(c.STYLES[0].id, 'official');
  deep(c.STYLE_BY_ID.official.colors, ['cream', 'grey']);
  ok(c.STYLES.filter((s) => s.id !== 'official').every((s) => s.colors.length >= 3 && s.colors.length <= 5), '演示风格 3–5 色');
  const demo = c.STYLES.filter((s) => s.id !== 'official').reduce((m, s) => m.concat(s.colors), []);
  const demoIds = c.COLORS.filter((x) => !x.official).map((x) => x.id);
  ok(demoIds.every((id) => demo.indexOf(id) >= 0), '14 个演示色都落在至少一个演示风格里');
  ok(demo.indexOf('cream') < 0 && demo.indexOf('grey') < 0, '演示风格不含官方 2 色');
  ok(c.STYLES.every((s) => s.name && s.tagline && s.desc && s.fit), '风格有名称 / 卖点 / 说明 / 适配');
  eq(c.REF_RANGES.length, 8);
  ok(c.REF_RANGES.some((r) => r.id === 'whole_half' && r.value.indexOf('600–800') >= 0), '半包 600–800 元/㎡');
  ok(c.REF_RANGES.some((r) => r.id === 'whole_full' && r.value.indexOf('1000–1500') >= 0), '全包 1000–1500 元/㎡');
  ok(c.REF_RANGES.some((r) => r.id === 'kitchen_bath_redo' && r.value.indexOf('1.2 万–2 万') >= 0), '厨卫局改 1.2–2 万/间');
  ok(c.REF_RANGES.some((r) => r.id === 'mep_redo' && r.value.indexOf('8,000–15,000') >= 0), '水电全改 8000–15000');
  ok(c.REF_RANGE_SOURCE.indexOf('wangshifu-repair') >= 0 && c.REF_RANGE_SOURCE.indexOf('不参与合计') >= 0, '参考区间标注出处与不进合计');
  deep(Object.keys(c.PRICING_LABELS).sort(), ['area', 'item', 'room']);
  c.SCOPES.whole.levels.forEach((lv) => ok(lv.items.every((d) => d.code || c.ITEM_BY_ID[d.itemId]), '整屋 ' + lv.id + ' 项目都在项目库'));
  c.SCOPES.partial.rooms.forEach((r) => {
    ok(r.redo.items.every((d) => d.code || c.ITEM_BY_ID[d.itemId]), r.id + ' 整间重做项目都在项目库');
    ok(r.parts.length >= 5 && r.parts.every((p) => !!c.ITEM_BY_ID[p.id] && p.qty > 0), r.id + ' 只改一部分项目都在项目库且有示例数量');
  });
});

test('v1.4 七屏顺序：咨询 → 范围 → 风格配色 → 暂估 → 预约 → 现场核查 → 施工', () => {
  eq(B18.SCREEN_LIST.length, 7);
  deep(B18.SCREEN_LIST.map((x) => x.id), ['knowledge', 'scope', 'design', 'quote', 'appointment', 'onsite', 'build']);
  deep(B18.SCREEN_LIST.map((x) => x.step), ['inquiry', 'scope', 'design', 'estimate', 'appointment', 'onsite', 'updated']);
  eq(B18.SCREEN_LIST[1].label, '范围');
  eq(B18.SCREEN_LIST[2].label, '风格配色');
  eq(B18.SCREEN_LIST[2].title, '风格与配色');
  deep(B18.STEP_ORDER, ['inquiry', 'scope', 'design', 'estimate', 'appointment', 'onsite', 'updated']);
  eq(B18.STEP_LABELS.scope, '已定范围');
  eq(B18.version, '1.5.0');
  eq(B18.SCREEN_LIST[6].label, '施工');
  eq(B18.STEP_LABELS.updated, '已进施工');
  eq(B18.DEFAULT_STATE.version, 4);
  eq(B18.DEFAULT_STATE.order, null);
  eq(B18.DEFAULT_STATE.build, null);
  ok(!('progress' in B18.DEFAULT_STATE) && !('procurement' in B18.DEFAULT_STATE), '旧 progress / procurement 字段已移除');
  eq(B18.DEFAULT_STATE.styleId, null);
  eq(B18.DEFAULT_STATE.scope, null);
});

test('v1.3 风格 → 配色：先选风格再选色，官方风格只限官方模板；选色不改价格', () => {
  let s = B18.store.get();
  eq(B18.styleLabel(s), '官方样例');
  eq(B18.scopeLabel(s), '保留木地板的客厅');
  eq(s.styleId, null);
  eq(B18.actions.selectStyle('nope').ok, false);
  ok(B18.actions.selectStyle('cream_wood').ok, '官方模板也能先试演示风格');
  s = B18.store.get();
  eq(s.styleId, 'cream_wood');
  eq(s.step, 'design');
  deep(s.compareColors, ['warm_white', 'oatmeal', 'milk_coffee'], '对比条换成该风格前 3 色');
  eq(B18.styleLabel(s), '奶油原木');
  eq(B18.quote.totals(s).officialTotal, 960, '选风格不改官方暂估');
  eq(B18.quote.totals(s).officialPending, 3);
  eq(s.scheme, null);
  const h = s.history.length;
  ok(B18.actions.selectStyle('cream_wood').ok);
  eq(B18.store.get().history.length, h, '同一风格重复点不写历史');
  ok(B18.actions.selectStyle('official').ok);
  deep(B18.store.get().compareColors, ['cream', 'grey']);
  // 扩展模板不能选官方样例风格
  B18.actions.switchTemplate('kitchen');
  eq(B18.store.get().styleId, null);
  eq(B18.styleLabel(B18.store.get()), '');
  const bad = B18.actions.selectStyle('official');
  eq(bad.ok, false);
  ok(String(bad.error).indexOf('官方') >= 0, '官方风格只在官方模板下可选');
  eq(B18.store.get().styleId, null);
  ok(B18.actions.selectStyle('natural_nordic').ok);
  deep(B18.store.get().compareColors, ['pea_green', 'sage', 'warm_white']);
  eq(B18.styleLabel(B18.store.get()), '自然北欧');
});

test('v1.3 改造范围：整屋全改 轻改 / 标准 / 深度 × 半包 / 全包', () => {
  let r = B18.actions.applyScope({ kind: 'whole', level: 'light', pack: 'half' });
  ok(r.ok);
  eq(r.label, '整屋全改 · 轻改 · 半包');
  let s = B18.store.get();
  eq(s.templateId, 'scope');
  eq(s.step, 'scope');
  eq(s.scope.kind, 'whole');
  eq(s.scope.level, 'light');
  eq(s.scope.pack, 'half');
  eq(s.scope.label, '整屋全改 · 轻改 · 半包');
  eq(s.scope.pricing, 'area');
  deep(s.scope.refs, ['whole_half', 'whole_full']);
  eq(s.customItems.length, 8);
  ok(s.customItems.every((x) => x.price === null && x.origin === 'scope' && /^sc-/.test(x.id)), '单价留空、来源 scope');
  let rows = B18.quote.rows(s);
  eq(rows.length, 8);
  ok(rows.every((x) => x.status === 'pending' && x.amount === null), '全部待核价');
  let t = B18.quote.totals(s);
  eq(t.officialTotal, 0);
  eq(t.total, 0);
  eq(t.pendingCount, 8);
  eq(t.hasPriced, false);
  eq(B18.scopeLabel(s), '整屋全改 · 轻改 · 半包');
  const wall = s.customItems.find((x) => x.itemId === 'wall_paint');
  eq(wall.qty, 65);
  eq(wall.unit, '平方米');
  eq(s.history[s.history.length - 1].type, 'scope_applied');

  ok(B18.actions.applyScope({ kind: 'whole', level: 'standard', pack: 'full' }).ok);
  s = B18.store.get();
  eq(s.scope.label, '整屋全改 · 标准 · 全包');
  eq(s.customItems.length, 10);
  ok(s.customItems.some((x) => x.itemId === 'kitchen_redo' && x.unit === '间' && x.qty === 1), '厨房整间重做 1 间');
  ok(s.customItems.some((x) => x.itemId === 'bath_redo' && x.unit === '间'), '卫生间整间重做 1 间');
  deep(s.scope.refs, ['whole_half', 'whole_full', 'whole_total']);
  eq(B18.quote.totals(s).pendingCount, 10);

  ok(B18.actions.applyScope({ kind: 'whole', level: 'deep', pack: 'half' }).ok);
  s = B18.store.get();
  eq(s.customItems.length, 11);
  ok(s.customItems.some((x) => x.itemId === 'mep_full_redo' && x.qty === 1), '深度含水全改');
  ok(s.scope.refs.indexOf('mep_redo') >= 0);
  eq(B18.quote.totals(s).pendingCount, 11);
  // 再次应用同范围是重新生成，不累加
  ok(B18.actions.applyScope({ kind: 'whole', level: 'deep', pack: 'half' }).ok);
  eq(B18.store.get().customItems.length, 11);
});

test('v1.3 改造范围：局部改 · 整间重做（厨卫按间，卧室 / 客厅按项）', () => {
  ok(B18.actions.applyScope({ kind: 'partial', room: 'kitchen', extent: 'redo' }).ok);
  let s = B18.store.get();
  eq(s.scope.label, '局部改 · 厨房 · 整间重做');
  eq(s.scope.pricing, 'room');
  eq(B18.catalog.PRICING_LABELS[s.scope.pricing], '按间（元/间）');
  deep(s.scope.refs, ['kitchen_bath_redo', 'kitchen_6']);
  eq(s.customItems.length, 1);
  eq(s.customItems[0].itemId, 'kitchen_redo');
  eq(s.customItems[0].unit, '间');
  eq(s.customItems[0].qty, 1);
  eq(s.customItems[0].price, null);
  eq(B18.quote.rows(s)[0].status, 'pending');
  eq(B18.quote.rows(s)[0].amount, null);

  ok(B18.actions.applyScope({ kind: 'partial', room: 'bath', extent: 'redo' }).ok);
  s = B18.store.get();
  eq(s.scope.pricing, 'room');
  eq(s.customItems.length, 1);
  eq(s.customItems[0].itemId, 'bath_redo');

  ok(B18.actions.applyScope({ kind: 'partial', room: 'bedroom', extent: 'redo' }).ok);
  s = B18.store.get();
  eq(s.scope.pricing, 'item');
  eq(s.customItems.length, 6);
  ok(s.customItems.every((x) => x.price === null));
  deep(s.scope.refs, []);

  ok(B18.actions.applyScope({ kind: 'partial', room: 'living', extent: 'redo' }).ok);
  s = B18.store.get();
  eq(s.customItems.length, 7);
  deep(s.scope.refs, ['wall_whole']);
  eq(s.scope.label, '局部改 · 客厅 · 整间重做');
});

test('v1.3 改造范围：局部改 · 只改一部分（至少 1 项、只认该空间的合法项）', () => {
  eq(B18.actions.applyScope({ kind: 'partial', room: 'kitchen', extent: 'part', parts: [] }).ok, false);
  eq(B18.store.get().templateId, 'official', '空勾选不生成');
  eq(B18.actions.applyScope({ kind: 'partial', room: 'kitchen', extent: 'part', parts: ['nope', 'wall_moisture'] }).ok, false, '别的空间的项不算');
  eq(B18.actions.applyScope({ kind: 'partial', room: 'kitchen', extent: 'part' }).ok, false);

  const r = B18.actions.applyScope({ kind: 'partial', room: 'kitchen', extent: 'part', parts: ['wall_paint', 'grout', 'wall_paint', 'bogus'] });
  ok(r.ok);
  let s = B18.store.get();
  eq(s.scope.label, '局部改 · 厨房 · 只改一部分（只刷墙面、只做美缝）');
  eq(s.scope.pricing, 'item');
  deep(s.scope.parts, ['wall_paint', 'grout']);
  deep(s.scope.refs, []);
  eq(s.customItems.length, 2);
  eq(s.customItems[0].name, '墙面涂刷');
  eq(s.customItems[0].qty, 18);
  eq(s.customItems[0].unit, '平方米');
  eq(s.customItems[1].name, '美缝');
  eq(s.customItems[1].qty, 12);
  eq(s.customItems[1].unit, '平方米');
  ok(s.customItems.every((x) => x.price === null && x.origin === 'scope'));
  eq(B18.quote.totals(s).pendingCount, 2);
  eq(B18.quote.totals(s).total, 0);

  ok(B18.actions.applyScope({ kind: 'partial', room: 'living', extent: 'part', parts: ['wall_paint', 'tile_repair', 'grout'] }).ok);
  s = B18.store.get();
  eq(s.scope.label, '局部改 · 客厅 · 只改一部分（只刷墙面、只补瓷砖 等 3 项）');
  eq(s.customItems.length, 3);
  eq(s.customItems.find((x) => x.itemId === 'tile_repair').unit, '处');
  eq(B18.quote.totals(s).pendingCount, 3);
});

test('v1.3 改造范围：非法选择被拒绝且不改状态', () => {
  const before = JSON.stringify(B18.store.get());
  eq(B18.actions.applyScope().ok, false);
  eq(B18.actions.applyScope({ kind: 'whatever' }).ok, false);
  eq(B18.actions.applyScope({ kind: 'whole', level: 'nope', pack: 'half' }).ok, false);
  eq(B18.actions.applyScope({ kind: 'whole', level: 'light', pack: 'nope' }).ok, false);
  eq(B18.actions.applyScope({ kind: 'partial', room: 'garage', extent: 'redo' }).ok, false);
  eq(B18.actions.applyScope({ kind: 'partial', room: 'kitchen', extent: 'half' }).ok, false);
  eq(JSON.stringify(B18.store.get()), before, '失败不改状态');
  eq(B18.store.get().templateId, 'official');
});

test('v1.3 改造范围：切范围清空流程与官方改写；官方入口回到 960 并仍可 1,080', () => {
  officialReady();
  B18.actions.confirmOnsite();
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1080);
  ok(B18.actions.selectStyle('official').ok);
  ok(B18.actions.applyScope({ kind: 'whole', level: 'light', pack: 'half' }).ok);
  let s = B18.store.get();
  eq(s.appointment, null);
  deep(s.apptPrep, []);
  eq(s.onsiteConfirmed, false);
  eq(s.build, null);
  eq(s.order, null);
  deep(s.journal, []);
  deep(s.officialEdits, {});
  eq(s.styleId, null, '官方风格不带到范围清单');
  eq(s.step, 'scope');
  eq(B18.quote.totals(s).officialTotal, 0);
  eq(B18.quote.totals(s).total, 0);

  // 选回官方样例（隐藏的 scope 模板 → official）
  ok(B18.actions.applyScope({ kind: 'official' }).ok);
  s = B18.store.get();
  eq(s.templateId, 'official');
  eq(s.scope, null);
  eq(s.styleId, null);
  eq(s.customItems.length, 0);
  eq(B18.quote.totals(s).officialTotal, 960);
  // 官方 960 → 1,080 回归（先选官方风格再选米白）
  B18.actions.resetDemo();
  ok(B18.actions.selectStyle('official').ok);
  officialReady();
  eq(B18.quote.totals(B18.store.get()).officialTotal, 960);
  eq(B18.actions.confirmOnsite().ok, true);
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1080);
  eq(B18.quote.totals(B18.store.get()).officialPending, 3);
});

test('v1.3 切模板清空范围与风格；恢复官方样例一并清空', () => {
  B18.actions.switchTemplate('kitchen');
  ok(B18.actions.selectStyle('modern_min').ok);
  ok(B18.actions.applyScope({ kind: 'partial', room: 'bath', extent: 'part', parts: ['grout', 'tile_repair'] }).ok);
  let s = B18.store.get();
  eq(s.styleId, 'modern_min', '演示风格在换范围时保留');
  eq(s.templateId, 'scope');
  B18.actions.switchTemplate('kitchen');
  s = B18.store.get();
  eq(s.templateId, 'kitchen');
  eq(s.scope, null);
  eq(s.styleId, null);
  ok(B18.actions.selectStyle('midcentury').ok);
  B18.actions.restoreOfficialSample();
  s = B18.store.get();
  eq(s.templateId, 'official');
  eq(s.scope, null);
  eq(s.styleId, null);
  eq(B18.quote.totals(s).officialTotal, 960);
});

test('v1.3 范围清单 → 选风格 → 主色 → 暂估：未填价合计仍为待核价', () => {
  ok(B18.actions.applyScope({ kind: 'whole', level: 'standard', pack: 'half' }).ok);
  ok(B18.actions.selectStyle('quiet_gray').ok);
  let s = B18.store.get();
  eq(s.step, 'design');
  deep(s.compareColors, ['graphite', 'gray_blue', 'oatmeal']);
  ok(B18.actions.selectScheme('graphite').ok);
  s = B18.store.get();
  eq(s.scheme, 'graphite');
  eq(s.step, 'design');
  ok(B18.actions.generateEstimate().ok);
  s = B18.store.get();
  eq(s.step, 'estimate');
  const t = B18.quote.totals(s);
  eq(t.officialTotal, 0);
  eq(t.total, 0);
  eq(t.hasPriced, false);
  eq(t.pendingCount, 10);
  ok(B18.quote.rows(s).every((r) => r.status === 'pending'));
  eq(B18.styleLabel(s), '静奢灰调');
  eq(B18.scopeLabel(s), '整屋全改 · 标准 · 半包');
});

test('v1.3 存储清洗：scope / styleId 白名单；scope 与模板不成对退回官方', () => {
  const scopeState = (extra) => Object.assign({
    version: 2, templateId: 'scope', step: 'scope', scheme: null, compareColors: ['cream', 'grey'], favorites: [],
    scope: { kind: 'whole', level: 'standard', pack: 'full', label: '<img onerror=1>', pricing: 'room', refs: ['whole_total', 'nope', 3, 'whole_total'], at: 5 },
    styleId: 'nope', customItems: [], history: [], updatedAt: 1
  }, extra || {});
  let B = boot(makeStorage({ [key]: JSON.stringify(scopeState()) }));
  let s = B.store.get();
  eq(s.templateId, 'scope');
  eq(s.scope.label, '整屋全改 · 标准 · 全包');
  eq(s.scope.pricing, 'area');
  deep(s.scope.refs, ['whole_half', 'whole_full', 'whole_total'], 'refs 由当前枚举重算，不吃外部列表');
  eq(s.scope.at, 5);
  eq(s.styleId, null);

  // 合法 styleId 保留
  B = boot(makeStorage({ [key]: JSON.stringify(scopeState({ styleId: 'cream_wood' })) }));
  eq(B.store.get().styleId, 'cream_wood');

  // scope 合法但 templateId 不是 scope → scope 清空
  B = boot(makeStorage({ [key]: JSON.stringify(scopeState({ templateId: 'official' })) }));
  eq(B.store.get().scope, null);
  eq(B.store.get().templateId, 'official');

  // templateId=scope 但 scope 非法 → 退回官方
  B = boot(makeStorage({ [key]: JSON.stringify(scopeState({ scope: { kind: 'partial', room: 'kitchen', extent: 'part', parts: ['nope'] } })) }));
  eq(B.store.get().templateId, 'official');
  eq(B.store.get().scope, null);
  B = boot(makeStorage({ [key]: JSON.stringify(scopeState({ scope: { kind: 'whole', level: 'deep', pack: 'nope' } })) }));
  eq(B.store.get().templateId, 'official');
  B = boot(makeStorage({ [key]: JSON.stringify(scopeState({ scope: { kind: 'partial', room: 'garage', extent: 'redo' } })) }));
  eq(B.store.get().templateId, 'official');
  B = boot(makeStorage({ [key]: JSON.stringify(scopeState({ scope: null })) }));
  eq(B.store.get().templateId, 'official');

  // 只改一部分：只保留该空间的合法枚举并去重
  B = boot(makeStorage({ [key]: JSON.stringify(scopeState({ scope: { kind: 'partial', room: 'kitchen', extent: 'part', parts: ['grout', 'grout', 'nope', 'wall_paint'] } })) }));
  s = B.store.get();
  eq(s.templateId, 'scope');
  deep(s.scope.parts, ['grout', 'wall_paint']);
  eq(s.scope.label, '局部改 · 厨房 · 只改一部分（只做美缝、只刷墙面）');
  eq(s.scope.pricing, 'item');
  deep(s.scope.refs, []);
});

/* ================= v1.4：客户下单 → 现场确认施工单 → 采购项进场 → 节点 → 进度 → 完工 ================= */

test('v1.4 下单：冻结单号与金额，幂等；下单本身不生成施工单', () => {
  eq(B18.actions.placeOrder().ok, true, '选配色前也能下单（金额按当前合计 960 冻结）');
  const first = B18.store.get().order;
  ok(/^DD-\d{8}-\d{4}$/.test(first.code));
  eq(first.total, 960);
  ok(first.at > 0);
  eq(B18.store.get().build, null, '下单还不是施工单，现场确认才生成');
  ok(B18.store.get().history.some((e) => e.type === 'order_placed'));
  // 下单后改价：订单金额冻结，暂估合计更新
  eq(B18.actions.updateItem('paint', { qty: 40 }).ok, true);
  eq(B18.quote.totals(B18.store.get()).total, 1200);
  eq(B18.store.get().order.total, 960, '已下单金额不随报价行后续编辑变动');
  // 幂等
  const again = B18.actions.placeOrder();
  eq(again.ok, true);
  eq(again.code, first.code);
  eq(B18.store.get().order.code, first.code);
  eq(B18.store.get().order.total, 960);
  eq(B18.store.get().history.filter((e) => e.type === 'order_placed').length, 1);
  // 现场确认：订单已在，不改单号；施工单按确认时的报价行生成（采购量 40 平方米）
  eq(B18.actions.confirmOnsite().ok, true);
  let s = B18.store.get();
  eq(s.order.code, first.code);
  eq(s.order.total, 960);
  eq(s.build.orderCode, first.code);
  eq(s.build.purchase[0].qty, 40);
  eq(s.build.purchase[0].status, 'todo');
  // 没有下单直接现场确认：自动补一张 DD 单，金额为确认后的合计
  B18.actions.resetDemo();
  officialReady();
  eq(B18.actions.confirmOnsite().ok, true);
  s = B18.store.get();
  ok(/^DD-\d{8}-\d{4}$/.test(s.order.code));
  eq(s.order.total, 1080);
  eq(s.build.orderCode, s.order.code);
});

test('v1.4 节点生成：成品保护 + 有采购项的工种节点（固定顺序）+ 竣工验收', () => {
  deep(B18.quote.build.nodesFor([]).map((n) => n.id), ['protect', 'final']);
  deep(B18.quote.build.nodesFor([{ nodeId: 'install' }, { nodeId: 'paint' }, { nodeId: 'masonry' }]).map((n) => n.id), ['protect', 'masonry', 'paint', 'install', 'final']);
  eq(B18.quote.build.view(B18.store.get()), null, '没有施工单时视图为空');
  ok(/^SG-\d{8}-\d{4}$/.test(B18.quote.build.newCode('SG', new Date(2026, 11, 28).getTime()).replace(/\d{4}$/, '1234')));
  const catalog = B18.catalog;
  ok(catalog.BUILD_NODE_ORDER.every((id) => catalog.BUILD_NODES[id] && catalog.BUILD_NODES[id].name), '每个节点都有名称');
  deep(catalog.BUILD_NODE_ORDER, ['protect', 'mep', 'redo', 'masonry', 'paint', 'install', 'final']);
  ok(catalog.LIBRARY.every((it) => typeof it.node === 'string'), '项目库每项都挂了节点');
  eq(catalog.nodeOfItem('wall_paint'), 'paint');
  eq(catalog.nodeOfItem('kitchen_redo'), 'redo');
  eq(catalog.nodeOfItem('mep_full_redo'), 'mep');
  eq(catalog.nodeOfItem('grout'), 'masonry');
  eq(catalog.nodeOfItem('nope'), '');
});

test('v1.4 扩展范围：只有已定价行生成采购项；节点按采购项归组', () => {
  // 整屋全改 · 标准 · 半包：只给部分项定价 → 只出现对应的工种节点
  ok(B18.actions.applyScope({ kind: 'whole', level: 'standard', pack: 'half' }).ok);
  let s = B18.store.get();
  const wall = s.customItems.find((x) => x.itemId === 'wall_paint');
  const floor = s.customItems.find((x) => x.itemId === 'floor_protection');
  eq(B18.actions.updateCustomItem(wall.id, { price: 50 }).ok, true);
  eq(B18.actions.updateCustomItem(floor.id, { price: 20 }).ok, true);
  eq(B18.actions.confirmOnsite().ok, true);
  s = B18.store.get();
  deep(s.build.nodes.map((n) => n.id), ['protect', 'paint', 'final']);
  deep(s.build.purchase.map((p) => p.nodeId), ['paint', 'protect']);
  ok(s.build.purchase.every((p) => p.status === 'todo'));
  eq(s.order.total, 65 * 50 + 50 * 20, '订单金额 = 已定价项合计');
  // 全部定价：节点覆盖 成品保护 → 整间重做 → 泥瓦 → 墙面 → 主材安装 → 竣工验收
  B18.actions.resetDemo();
  ok(B18.actions.applyScope({ kind: 'whole', level: 'standard', pack: 'half' }).ok);
  s = B18.store.get();
  for (const it of s.customItems) eq(B18.actions.updateCustomItem(it.id, { price: 10 }).ok, true);
  eq(B18.actions.confirmOnsite().ok, true);
  s = B18.store.get();
  deep(s.build.nodes.map((n) => n.id), ['protect', 'redo', 'masonry', 'paint', 'install', 'final']);
  eq(s.build.purchase.length, 10);
  eq(B18.quote.build.view(s).total, 6);
  // 深度：多出水改节点，排在最前（成品保护之后）
  B18.actions.resetDemo();
  ok(B18.actions.applyScope({ kind: 'whole', level: 'deep', pack: 'half' }).ok);
  s = B18.store.get();
  for (const it of s.customItems) eq(B18.actions.updateCustomItem(it.id, { price: 10 }).ok, true);
  eq(B18.actions.confirmOnsite().ok, true);
  s = B18.store.get();
  deep(s.build.nodes.map((n) => n.id), ['protect', 'mep', 'redo', 'masonry', 'paint', 'install', 'final']);
  ok(s.build.purchase.some((p) => p.material && p.nodeId === 'mep' && p.qty === 1), '水电全改 1 项进水电改造节点');
  // 只改一部分：厨房只刷墙面 + 美缝 → protect / masonry / paint / final
  B18.actions.resetDemo();
  ok(B18.actions.applyScope({ kind: 'partial', room: 'kitchen', extent: 'part', parts: ['wall_paint', 'grout'] }).ok);
  s = B18.store.get();
  for (const it of s.customItems) eq(B18.actions.updateCustomItem(it.id, { price: 10 }).ok, true);
  eq(B18.actions.confirmOnsite().ok, true);
  s = B18.store.get();
  deep(s.build.nodes.map((n) => n.id), ['protect', 'masonry', 'paint', 'final']);
  deep(s.build.purchase.map((p) => p.nodeId), ['paint', 'masonry']);
  eq(s.build.purchase[0].qty, 18);
  eq(s.build.purchase[1].qty, 12);
  eq(B18.quote.build.view(s).pct, 0);
});

test('v1.4 存储清洗：订单与施工单按白名单重建，未知节点 / 状态 / 字段丢弃', () => {
  const dirty = {
    version: 3, templateId: 'official', step: 'updated', scheme: 'cream', onsiteConfirmed: true,
    order: { code: 'DD-20261228-0001', at: 10, total: '1080.005', evil: 'x' },
    build: {
      code: 'SG-20261228-0002', at: 11, orderCode: 'DD-20261228-0001', finishedAt: 'x', evil: 1,
      nodes: [
        { id: 'protect', name: '<script>alert(1)</script>', status: 'done', startedAt: 1, doneAt: 2, evil: 1 },
        { id: 'protect', name: '重复', status: 'todo' },
        { id: 'nope', name: '未知节点', status: 'doing' },
        { id: 'paint', name: '外墙', status: 'hacking', startedAt: 'x', doneAt: null },
        null
      ],
      purchase: [
        { id: 'mat-paint', rowId: 'paint', material: '墙面涂料', qty: '32', unit: '平方米', nodeId: 'paint', source: '墙面涂刷', status: 'accepted', orderedAt: 1, arrivedAt: 2, acceptedAt: 3, arrivedQty: '30', evil: 1 },
        { id: 'mat-bad-qty', material: '负数', qty: -1, unit: '项', nodeId: 'paint', status: 'todo' },
        { id: 'mat-bad-node', material: '未知节点', qty: 1, unit: '项', nodeId: 'nope', status: 'todo' },
        { id: 'mat-paint', material: '重复 id', qty: 1, unit: '项', nodeId: 'paint', status: 'todo' },
        { id: 'mat-bad-status', material: '未知状态', qty: 2, unit: '桶', nodeId: 'paint', status: 'shipped', arrivedQty: 'abc' }
      ]
    },
    customItems: [], officialEdits: {}, history: []
  };
  const B = boot(makeStorage({ [key]: JSON.stringify(dirty) }));
  const s = B.store.get();
  eq(s.order.code, 'DD-20261228-0001');
  eq(s.order.total, 1080.01, '金额保留两位小数');
  ok(!('evil' in s.order), '订单未知字段丢弃');
  eq(s.build.code, 'SG-20261228-0002');
  eq(s.build.orderCode, 'DD-20261228-0001');
  eq(s.build.finishedAt, 0);
  ok(!('evil' in s.build));
  deep(s.build.nodes.map((n) => n.id), ['protect', 'paint'], '未知节点与重复节点丢弃');
  eq(s.build.nodes[0].name, '成品保护', '节点名称按目录重算，不信任外部字符串');
  eq(s.build.nodes[0].status, 'done');
  eq(s.build.nodes[1].name, '墙面施工');
  eq(s.build.nodes[1].status, 'todo', '非法状态回落为 todo');
  ok(!('evil' in s.build.nodes[0]));
  deep(s.build.purchase.map((p) => p.id), ['mat-paint', 'mat-bad-status'], '无效数量 / 未知节点 / 重复 id 的采购项丢弃');
  eq(s.build.purchase[0].qty, 32);
  eq(s.build.purchase[0].status, 'accepted');
  eq(s.build.purchase[0].arrivedQty, 30);
  ok(!('evil' in s.build.purchase[0]), '采购项未知字段丢弃');
  eq(s.build.purchase[1].status, 'todo');
  eq(s.build.purchase[1].arrivedQty, null, '非法到货数量清零');
  const v = B.quote.build.view(s);
  eq(v.pct, 50, '1 / 2 节点完成 = 50%');
  eq(v.accepted, 1);
  eq(v.total, 2);
  eq(v.purchaseTotal, 2);
  // 非法订单 / 施工单整体回退为 null
  const B2 = boot(makeStorage({ [key]: JSON.stringify({ version: 3, order: { code: 'DD-1', total: 1 }, build: { code: '', nodes: [] } }) }));
  eq(B2.store.get().order, null);
  eq(B2.store.get().build, null);

  // v2 → v3：已有合法订单时沿用单号；旧 progress / procurement 丢弃并按新规则补施工单
  const seed = {
    version: 2, templateId: 'official', step: 'updated', scheme: 'cream', onsiteConfirmed: true,
    order: { code: 'DD-20261227-0042', at: 5, total: 1080 },
    progress: [{ phase: '已核查', at: 1, note: '旧记录' }],
    procurement: { 'paint-material': { bought: true, at: 5 } },
    history: [], updatedAt: 9
  };
  const B3 = boot(makeStorage({ [key]: JSON.stringify(seed) }));
  const s3 = B3.store.get();
  eq(s3.version, 4);
  eq(s3.order.code, 'DD-20261227-0042');
  eq(s3.order.total, 1080);
  eq(s3.build.orderCode, 'DD-20261227-0042');
  deep(s3.build.nodes.map((n) => n.id), ['protect', 'paint', 'final']);
  eq(s3.build.purchase.length, 2);
  eq(s3.progress, undefined);
  eq(s3.procurement, undefined);
  // v2 但未现场确认：不生成订单与施工单
  const B4 = boot(makeStorage({ [key]: JSON.stringify({ version: 2, onsiteConfirmed: false, scheme: 'cream', progress: [] }) }));
  eq(B4.store.get().order, null);
  eq(B4.store.get().build, null);
});

/* ================= v1.5：全屏上一步 / 多步回退 + 现场核查扩展 + 施工进度扩展 ================= */

test('v1.5 版本与默认状态：version=4，新增现场核查与施工进度扩展字段', () => {
  eq(B18.version, '1.5.0');
  eq(B18.DEFAULT_STATE.version, 4);
  const s = B18.store.get();
  eq(s.version, 4);
  deep(s.onsiteInfo, { date: '', weather: '', people: '', startDate: '' });
  deep(s.onsiteChecks, {});
  deep(s.onsiteMeasures, []);
  deep(s.onsiteIssues, []);
  deep(s.onsiteSign, { owner: '', inspector: '', agreed: false });
  eq(B18.catalog.ONSITE_CHECKS.length, 8);
  eq(B18.catalog.ONSITE_CHECKS.filter((c) => c.officialOnly).length, 4);
  deep(B18.catalog.ONSITE_CHECKS.map((c) => c.id), ['paint', 'repair', 'edge', 'floor', 'door', 'window', 'plumbing', 'electric']);
  eq(B18.catalog.ONSITE_CHECK_STATUS.length, 4);
  eq(B18.catalog.ONSITE_WEATHER.length, 6);
  eq(B18.catalog.REPORT_WEATHER.length, 5);
  eq(B18.catalog.ISSUE_LEVELS.length, 3);
  deep(['protect', 'mep', 'redo', 'masonry', 'paint', 'install', 'final'].map((id) => B18.catalog.BUILD_NODES[id].days), [1, 4, 4, 3, 3, 2, 1]);
});

test('v1.5 回退：空栈报错、操作后深度增加、撤销还原状态', () => {
  eq(B18.store.undoInfo().depth, 0);
  eq(B18.store.undoInfo().label, '');
  const none = B18.actions.undo();
  eq(none.ok, false);
  ok(/没有可回退/.test(none.error));
  eq(B18.actions.selectScheme('cream').ok, true);
  eq(B18.store.undoInfo().depth, 1);
  ok(B18.store.undoInfo().label.length > 0);
  const r = B18.actions.undo();
  eq(r.ok, true);
  eq(r.remaining, 0);
  eq(B18.store.get().scheme, null);
  eq(B18.store.get().step, 'inquiry');
  eq(B18.store.undoInfo().depth, 0);
  eq(B18.actions.undo().ok, false);
});

test('v1.5 回退：同键 8 秒内合并为一步，不同键分开', () => {
  B18.actions.setOnsiteInfo({ people: '甲' });
  eq(B18.store.undoInfo().depth, 1);
  B18.actions.setOnsiteInfo({ people: '乙' });
  B18.actions.setOnsiteInfo({ people: '丙' });
  eq(B18.store.undoInfo().depth, 1, '同一字段连续修改合并为一步');
  eq(B18.store.undoInfo().label, '现场信息：在场人员');
  B18.actions.setOnsiteInfo({ weather: 'sunny' });
  eq(B18.store.undoInfo().depth, 2, '不同字段另起一步');
  B18.actions.setOnsiteCheck('paint', { status: 'ok' });
  B18.actions.setOnsiteCheck('paint', { note: '起皮' });
  eq(B18.store.undoInfo().depth, 3, '同一核查项连续修改合并为一步');
  eq(B18.store.undoInfo().label, '核查结论：墙面涂刷 → 正常', '合并时沿用该步第一次的标签');
  B18.actions.undo();
  eq(B18.store.get().onsiteChecks.paint, undefined, '一次撤销回到该核查项修改前');
  B18.actions.undo();
  eq(B18.store.get().onsiteInfo.weather, '');
  eq(B18.store.get().onsiteInfo.people, '丙');
  B18.actions.undo();
  eq(B18.store.get().onsiteInfo.people, '', '一次撤销回到首次修改前');
  eq(B18.store.undoInfo().depth, 0);
});

test('v1.5 回退：最多保留 20 步', () => {
  for (let i = 0; i < 25; i++) {
    if (i % 2 === 0) eq(B18.actions.setOnsiteInfo({ people: 'p' + i }).ok, true);
    else eq(B18.actions.setOnsiteInfo({ weather: ['sunny', 'cloudy', 'rain'][i % 3] }).ok, true);
  }
  eq(B18.store.undoInfo().depth, 20, '超过 20 步时丢弃最早的快照');
  let n = 0;
  while (B18.actions.undo().ok) n++;
  eq(n, 20);
  eq(B18.store.undoInfo().depth, 0);
  eq(B18.actions.undo().ok, false);
});

test('v1.5 回退：刷新（重新启动）后回退栈保留；reset 清空', () => {
  const st = makeStorage();
  const A = boot(st);
  A.actions.selectScheme('cream');
  eq(A.store.undoInfo().depth, 1);
  ok(st.getItem(key + '.undo') != null, '回退栈写入独立存储键');
  const B = boot(st);
  eq(B.store.get().scheme, 'cream');
  eq(B.store.undoInfo().depth, 1);
  eq(B.actions.undo().ok, true);
  eq(B.store.get().scheme, null);
  eq(B.store.undoInfo().depth, 0);
  eq(st.getItem(key + '.undo'), null, '栈空后移除存储键');
  const st2 = makeStorage();
  const C = boot(st2);
  C.actions.selectScheme('grey');
  eq(C.store.undoInfo().depth, 1);
  C.actions.resetDemo();
  eq(C.store.undoInfo().depth, 0);
  eq(st2.getItem(key + '.undo'), null);
  eq(C.store.get().scheme, null);
});

test('v1.5 回退：现场确认、应用范围、切换方案都能整步回退', () => {
  officialReady();
  eq(B18.actions.confirmOnsite().ok, true);
  let s = B18.store.get();
  eq(s.onsiteConfirmed, true);
  ok(s.build);
  ok(s.order);
  eq(s.step, 'updated');
  let r = B18.actions.undo();
  eq(r.ok, true);
  s = B18.store.get();
  eq(s.onsiteConfirmed, false);
  eq(s.build, null);
  eq(s.order, null);
  eq(s.step, 'appointment', 'step 随快照一起回退');
  eq(B18.actions.confirmOnsite().ok, true, '回退后可重新现场确认');
  ok(B18.store.get().build);

  B18.actions.resetDemo();
  ok(B18.actions.applyScope({ kind: 'whole', level: 'standard', pack: 'half' }).ok);
  s = B18.store.get();
  ok(s.scope && s.customItems.length > 0);
  r = B18.actions.undo();
  eq(r.ok, true);
  s = B18.store.get();
  eq(s.scope, null);
  eq(s.customItems.length, 0);
  eq(s.templateId, 'official');

  B18.actions.selectScheme('cream');
  const tpl = B18.catalog.TEMPLATES.find((t) => !t.isOfficial && !t.hidden).id;
  eq(B18.actions.switchTemplate(tpl).ok, true);
  s = B18.store.get();
  eq(s.templateId, tpl);
  eq(s.step, 'design');
  r = B18.actions.undo();
  eq(r.ok, true);
  s = B18.store.get();
  eq(s.templateId, 'official');
  eq(s.scheme, 'cream');
});

test('v1.5 现场核查：现场信息 / 核查表 / 实测 / 待整改 / 双方确认 校验', () => {
  eq(B18.actions.setOnsiteInfo({ date: '2026-12-28', weather: 'sunny', people: '  王女士  ', startDate: '2027-01-04' }).ok, true);
  let s = B18.store.get();
  deep(s.onsiteInfo, { date: '2026-12-28', weather: 'sunny', people: '王女士', startDate: '2027-01-04' });
  eq(B18.actions.setOnsiteInfo({ date: '2026-02-30' }).ok, false, '非法日期被拒绝');
  eq(B18.actions.setOnsiteInfo({ startDate: '2027-13-01' }).ok, false);
  eq(B18.actions.setOnsiteInfo({ weather: 'hail' }).ok, false);
  eq(B18.store.get().onsiteInfo.date, '2026-12-28', '被拒绝的输入不写状态');
  eq(B18.actions.setOnsiteInfo({ people: 'x'.repeat(60) }).ok, true);
  eq(B18.store.get().onsiteInfo.people.length, 40, '在场人员截断 40 字');

  eq(B18.actions.setOnsiteCheck('paint', { status: 'ok', note: ' 墙面干燥 ' }).ok, true);
  eq(B18.actions.setOnsiteCheck('door', { status: 'fix' }).ok, true);
  s = B18.store.get();
  deep(s.onsiteChecks.paint, { status: 'ok', note: '墙面干燥' });
  deep(s.onsiteChecks.door, { status: 'fix', note: '' });
  eq(B18.actions.setOnsiteCheck('nope', { status: 'ok' }).ok, false);
  eq(B18.actions.setOnsiteCheck('paint', { status: 'bad' }).ok, false);
  eq(B18.actions.setOnsiteCheck('paint', { status: '', note: '' }).ok, true);
  eq(B18.store.get().onsiteChecks.paint, undefined, '结论与备注都清空后移除该核查项');

  eq(B18.actions.addSiteMeasure({ name: ' 墙面 ', qty: '32.456', unit: '平方米', note: ' 距地 1.2m ' }).ok, true);
  eq(B18.actions.addSiteMeasure({ name: '门洞', qty: 2, unit: '光年' }).ok, true);
  s = B18.store.get();
  eq(s.onsiteMeasures.length, 2);
  eq(s.onsiteMeasures[0].name, '墙面');
  eq(s.onsiteMeasures[0].qty, 32.46);
  eq(s.onsiteMeasures[0].note, '距地 1.2m');
  eq(s.onsiteMeasures[1].unit, '项', '未知单位回落为「项」');
  ok(/^om-/.test(s.onsiteMeasures[0].id));
  eq(B18.actions.addSiteMeasure({ name: '', qty: 1 }).ok, false);
  eq(B18.actions.addSiteMeasure({ name: 'x', qty: 0 }).ok, false);
  eq(B18.actions.addSiteMeasure({ name: 'x', qty: 'abc' }).ok, false);
  eq(B18.actions.removeSiteMeasure(s.onsiteMeasures[0].id).ok, true);
  eq(B18.store.get().onsiteMeasures.length, 1);
  eq(B18.actions.removeSiteMeasure('nope').ok, false);

  eq(B18.actions.addSiteIssue({ title: ' 窗边起皮 ', place: '客厅', level: 'urgent', note: '铲到基层' }).ok, true);
  eq(B18.actions.addSiteIssue({ title: '地漏返味', level: 'weird' }).ok, true);
  s = B18.store.get();
  eq(s.onsiteIssues.length, 2);
  eq(s.onsiteIssues[0].title, '窗边起皮');
  eq(s.onsiteIssues[0].level, 'urgent');
  eq(s.onsiteIssues[0].status, 'open');
  eq(s.onsiteIssues[1].level, 'normal', '未知等级回落为一般');
  eq(B18.actions.addSiteIssue({ title: '' }).ok, false);
  const iid = s.onsiteIssues[0].id;
  eq(B18.actions.setSiteIssueStatus(iid, 'fixed').ok, true);
  ok(B18.store.get().onsiteIssues[0].fixedAt > 0);
  eq(B18.actions.setSiteIssueStatus(iid, 'done').ok, false);
  eq(B18.actions.setSiteIssueStatus(iid, 'open').ok, true);
  eq(B18.store.get().onsiteIssues[0].fixedAt, 0);
  eq(B18.actions.setSiteIssueStatus('nope', 'fixed').ok, false);
  eq(B18.actions.removeSiteIssue(iid).ok, true);
  eq(B18.store.get().onsiteIssues.length, 1);

  eq(B18.actions.setOnsiteSign({ owner: ' 王女士 ', inspector: '李工', agreed: 'yes' }).ok, true);
  s = B18.store.get();
  deep(s.onsiteSign, { owner: '王女士', inspector: '李工', agreed: false }, 'agreed 只认布尔 true');
  eq(B18.actions.setOnsiteSign({ agreed: true }).ok, true);
  eq(B18.store.get().onsiteSign.agreed, true);
});

test('v1.5 现场核查：实测 ≤12 条、待整改 ≤10 条', () => {
  for (let i = 0; i < 12; i++) eq(B18.actions.addSiteMeasure({ name: '项' + i, qty: 1, unit: '项' }).ok, true);
  const over = B18.actions.addSiteMeasure({ name: '多一条', qty: 1, unit: '项' });
  eq(over.ok, false);
  ok(/12/.test(over.error));
  eq(B18.store.get().onsiteMeasures.length, 12);
  for (let i = 0; i < 10; i++) eq(B18.actions.addSiteIssue({ title: '问题' + i }).ok, true);
  const over2 = B18.actions.addSiteIssue({ title: '多一条' });
  eq(over2.ok, false);
  ok(/10/.test(over2.error));
  eq(B18.store.get().onsiteIssues.length, 10);
  eq(B18.actions.removeSiteIssue(B18.store.get().onsiteIssues[0].id).ok, true);
  eq(B18.actions.addSiteIssue({ title: '腾出位置' }).ok, true, '删除后可再添加');
});

test('v1.5 现场核查：切范围清空扩展；现场确认后保留并决定默认计划起点', () => {
  B18.actions.setOnsiteInfo({ people: '王女士', startDate: '2027-01-04' });
  B18.actions.setOnsiteCheck('paint', { status: 'ok' });
  B18.actions.addSiteMeasure({ name: '墙面', qty: 32, unit: '平方米' });
  B18.actions.addSiteIssue({ title: '窗边起皮', level: 'important' });
  B18.actions.setOnsiteSign({ owner: '王女士', agreed: true });
  ok(B18.actions.applyScope({ kind: 'whole', level: 'standard', pack: 'half' }).ok);
  let s = B18.store.get();
  deep(s.onsiteInfo, { date: '', weather: '', people: '', startDate: '' });
  deep(s.onsiteChecks, {});
  eq(s.onsiteMeasures.length, 0);
  eq(s.onsiteIssues.length, 0);
  deep(s.onsiteSign, { owner: '', inspector: '', agreed: false });

  B18.actions.resetDemo();
  B18.actions.setOnsiteInfo({ people: '王女士', startDate: '2027-01-04' });
  B18.actions.setOnsiteCheck('paint', { status: 'ok' });
  B18.actions.addSiteMeasure({ name: '墙面', qty: 32, unit: '平方米' });
  B18.actions.addSiteIssue({ title: '窗边起皮', level: 'important' });
  B18.actions.setOnsiteSign({ owner: '王女士', agreed: true });
  officialReady();
  eq(B18.actions.confirmOnsite().ok, true);
  s = B18.store.get();
  eq(s.onsiteInfo.people, '王女士');
  eq(s.onsiteInfo.startDate, '2027-01-04');
  eq(s.onsiteChecks.paint.status, 'ok');
  eq(s.onsiteMeasures.length, 1);
  eq(s.onsiteIssues.length, 1);
  eq(s.onsiteSign.agreed, true);
  eq(s.build.nodes[0].planStart, '2027-01-04', '默认计划起点 = 可施工日期');
  deep(s.build.nodes.map((n) => n.planEnd), ['2027-01-04', '2027-01-07', '2027-01-08']);
});

test('v1.5 施工计划：默认按目录工期顺延；调整日期逐项校验', () => {
  officialReady();
  eq(B18.actions.confirmOnsite().ok, true);
  const today = B18.quote.build.ymd();
  const add = B18.quote.build.addDays;
  let s = B18.store.get();
  deep(s.build.nodes.map((n) => n.planStart), [today, add(today, 1), add(today, 4)]);
  deep(s.build.nodes.map((n) => n.planEnd), [today, add(today, 3), add(today, 4)]);
  ok(s.build.nodes.every((n) => n.progress === 0));
  deep(s.build.progressEntries, []);
  deep(s.build.reports, []);
  deep(s.build.materialUses, []);
  eq(s.build.rates.labor, null);
  eq(s.build.rates.equipment, null);
  deep(s.build.rates.material, {});
  eq(s.build.acceptedAt, 0);
  let v = B18.quote.build.view(s);
  eq(v.nodes[0].planDays, 1);
  eq(v.nodes[1].planDays, 3);
  eq(v.nodes[2].planDays, 1);

  eq(B18.actions.setNodePlan('paint', add(today, 3), add(today, 9)).ok, true);
  s = B18.store.get();
  eq(s.build.nodes[1].planStart, add(today, 3));
  eq(s.build.nodes[1].planEnd, add(today, 9));
  eq(B18.actions.setNodePlan('paint', add(today, 3), add(today, 2)).ok, false, '完成早于开始被拒绝');
  eq(B18.actions.setNodePlan('paint', add(today, 1), add(today, 95)).ok, false, '单节点 > 90 天被拒绝');
  eq(B18.actions.setNodePlan('paint', add(today, 130), add(today, 131)).ok, false, '超出 +120 天被拒绝');
  eq(B18.actions.setNodePlan('paint', add(today, -40), add(today, -39)).ok, false, '早于 −30 天被拒绝');
  eq(B18.actions.setNodePlan('nope', add(today, 1), add(today, 2)).ok, false);
  eq(B18.actions.setNodePlan('paint', '', '').ok, false);
  eq(B18.store.get().build.nodes[1].planEnd, add(today, 9), '被拒绝的调整不写状态');
});

test('v1.5 进度填报：只对施工中节点、1–99 整数；总进度 = 各节点 pct 平均', () => {
  officialReady();
  B18.actions.confirmOnsite();
  eq(B18.actions.reportNodeProgress('protect', 50, '').ok, false, '未开工节点不能填报');
  eq(B18.actions.startNode('protect').ok, true);
  ok(B18.store.get().build.nodes[0].status === 'doing');
  for (const bad of [0, 100, 60.5, 'x', '', null]) {
    eq(B18.actions.reportNodeProgress('protect', bad, '').ok, false, '非法进度 ' + String(bad));
  }
  eq(B18.store.get().build.nodes[0].progress, 0, '非法值不写状态');
  eq(B18.actions.reportNodeProgress('protect', 60, ' 基层清理 ').ok, true);
  let s = B18.store.get();
  eq(s.build.nodes[0].progress, 60);
  eq(s.build.progressEntries.length, 1);
  eq(s.build.progressEntries[0].note, '基层清理');
  let v = B18.quote.build.view(s);
  eq(v.nodes[0].pct, 60);
  eq(v.pct, 20, '60 / 3 = 20');
  ok(v.entries.some((e) => e.type === 'node_progress' && /60%/.test(e.text)));
  eq(B18.actions.finishNode('protect').ok, true);
  s = B18.store.get();
  eq(s.build.nodes[0].progress, 100);
  eq(B18.quote.build.view(s).pct, 33, '没有填报时与 done/total 一致');
  for (const id of ['mat-paint', 'mat-repair']) { B18.actions.orderPurchase(id); B18.actions.receivePurchase(id); B18.actions.acceptPurchase(id); }
  eq(B18.actions.startNode('paint').ok, true);
  eq(B18.actions.reportNodeProgress('paint', 60, '').ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.nodes[1].pct, 60);
  eq(v.pct, 53, '(100 + 60 + 0) / 3 = 53');
  eq(B18.actions.finishNode('paint').ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.pct, 67);
  eq(B18.actions.startNode('final').ok, true);
  eq(B18.actions.finishNode('final').ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.pct, 100);
  eq(v.done, 3);
  eq(v.total, 3);
  ok(v.finishedAt > 0);
  eq(B18.actions.reportNodeProgress('protect', 50, '').ok, false, '已完成节点不能再填报');
});

test('v1.5 节点延期：未完成按今天 vs 计划完成日，完成按完成日 vs 计划完成日', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const today = B18.quote.build.ymd();
  const add = B18.quote.build.addDays;
  eq(B18.actions.setNodePlan('protect', add(today, -3), add(today, -1)).ok, true);
  let v = B18.quote.build.view(B18.store.get());
  eq(v.nodes[0].lateDays, 1);
  eq(v.nodes[0].late, true);
  eq(v.nodes[1].lateDays, 0);
  eq(v.nodes[1].late, false);
  for (const id of ['mat-paint', 'mat-repair']) { B18.actions.orderPurchase(id); B18.actions.receivePurchase(id); B18.actions.acceptPurchase(id); }
  B18.actions.startNode('protect');
  B18.actions.finishNode('protect');
  v = B18.quote.build.view(B18.store.get());
  eq(v.nodes[0].status, 'done');
  eq(v.nodes[0].lateDays, 1, '今天完成比计划完成日晚 1 天');
  eq(v.nodes[0].actualEnd, today);
  eq(v.nodes[0].actualStart, today);
});

test('v1.5 甘特与 S 曲线：范围含今日、计划线性累计、实际只算今天及以前', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const today = B18.quote.build.ymd();
  const add = B18.quote.build.addDays;
  let v = B18.quote.build.view(B18.store.get());
  ok(v.gantt.days.indexOf(today) >= 0, '甘特日期范围包含今天');
  eq(v.gantt.days.length, 5, '默认 1 + 3 + 1 天');
  eq(v.gantt.todayIndex, 0);
  eq(v.gantt.rows.length, 3);
  eq(v.gantt.rows[0].planFrom, 0);
  eq(v.gantt.rows[0].planTo, 0);
  eq(v.gantt.rows[1].planFrom, 1);
  eq(v.gantt.rows[1].planTo, 3);
  eq(v.gantt.rows[2].planFrom, 4);
  eq(v.gantt.rows[2].planTo, 4);
  eq(v.gantt.rows[0].actualFrom, -1);
  eq(v.gantt.rows[0].actualTo, -1);
  eq(v.curve.dates.length, 5);
  deep(v.curve.plan, [33, 44, 56, 67, 100], '计划按节点等权线性累计并向下取整');
  deep(v.curve.actual, [0, null, null, null, null], '未来日期的实际为 null');
  eq(v.curve.planToday, 33);
  eq(v.curve.actualToday, 0);
  eq(v.curve.delta, -33);

  B18.actions.startNode('protect');
  B18.actions.reportNodeProgress('protect', 60, '');
  v = B18.quote.build.view(B18.store.get());
  eq(v.curve.actualToday, 20, '实际今日 = 60 / 3');
  eq(v.curve.planToday, 33);
  eq(v.curve.delta, -13);
  eq(v.gantt.rows[0].pct, 60);
  eq(v.gantt.rows[0].actualFrom, 0);
  eq(v.gantt.rows[0].actualTo, -1, '施工中的节点没有实际结束日');
  B18.actions.finishNode('protect');
  v = B18.quote.build.view(B18.store.get());
  eq(v.curve.actualToday, 33);
  eq(v.curve.delta, 0);
  eq(v.gantt.rows[0].actualTo, 0);

  // 150 列上限：最早 −30 天、最晚 +120 天 → 151 天截断为 150 列
  eq(B18.actions.setNodePlan('protect', add(today, -30), add(today, -30)).ok, true);
  eq(B18.actions.setNodePlan('final', add(today, 120), add(today, 120)).ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.gantt.days.length, 150, '甘特最多 150 列');
  eq(v.gantt.days[0], add(today, -30));
  eq(v.gantt.days[149], add(today, 119));
});

test('v1.5 施工日报：日期/人数/完成内容必填，累计人工工日与设备台班，可删除', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const today = B18.quote.build.ymd();
  eq(B18.actions.addDailyReport({ date: '', weather: 'sunny', workers: 2, work: 'x' }).ok, false);
  eq(B18.actions.addDailyReport({ date: today, weather: 'sunny', workers: '', work: 'x' }).ok, false);
  eq(B18.actions.addDailyReport({ date: today, weather: 'sunny', workers: 2, work: '  ' }).ok, false);
  eq(B18.actions.addDailyReport({ date: today, weather: 'sunny', workers: 2.5, work: 'x' }).ok, false);
  eq(B18.actions.addDailyReport({ date: today, weather: 'sunny', workers: 100, work: 'x' }).ok, false);
  eq(B18.actions.addDailyReport({ date: today, weather: 'sunny', workers: 2, equipment: -1, work: 'x' }).ok, false);
  const r1 = B18.actions.addDailyReport({ date: today, weather: 'sunny', trade: ' 油漆工 ', workers: '2', equipment: '1.5', work: ' 成品保护 ', issue: ' 无 ' });
  eq(r1.ok, true);
  eq(B18.actions.addDailyReport({ date: today, weather: 'weird', workers: 3, equipment: '', work: '墙面基层处理' }).ok, true);
  let s = B18.store.get();
  eq(s.build.reports.length, 2);
  eq(s.build.reports[0].trade, '油漆工');
  eq(s.build.reports[0].workers, 2);
  eq(s.build.reports[0].equipment, 1.5);
  eq(s.build.reports[0].work, '成品保护');
  eq(s.build.reports[0].issue, '无');
  eq(s.build.reports[1].weather, 'other', '未知天气回落为其它');
  eq(s.build.reports[1].equipment, 0);
  let v = B18.quote.build.view(s);
  eq(v.cost.laborDays, 5, '2 + 3 人');
  eq(v.cost.equipmentShifts, 1.5);
  eq(v.reports.length, 2);
  eq(v.entries.filter((e) => e.type === 'daily_report').length, 2);
  eq(B18.actions.removeDailyReport(r1.id).ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.reports.length, 1);
  eq(v.cost.laborDays, 3);
  eq(B18.actions.removeDailyReport('nope').ok, false);
});

test('v1.5 材料消耗：必须已验收入场，累计不能超过采购量，删除后余量恢复', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const today = B18.quote.build.ymd();
  eq(B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 5, date: today }).ok, false, '未进场不能登记消耗');
  eq(B18.actions.orderPurchase('mat-paint').ok, true);
  eq(B18.actions.receivePurchase('mat-paint').ok, true);
  eq(B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 5, date: today }).ok, false, '到货未验收仍不能登记');
  eq(B18.actions.acceptPurchase('mat-paint').ok, true);
  eq(B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 0, date: today }).ok, false);
  eq(B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 5, date: '' }).ok, false);
  eq(B18.actions.addMaterialUse({ purchaseId: 'nope', qty: 5, date: today }).ok, false);
  const u1 = B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 10, date: today });
  eq(u1.ok, true);
  eq(B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 22.01, date: today }).ok, false, '超出剩余 22 被拒绝');
  eq(B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 22, date: today }).ok, true);
  let v = B18.quote.build.view(B18.store.get());
  const paint = v.materialSummary.find((m) => m.id === 'mat-paint');
  eq(paint.qty, 32);
  eq(paint.used, 32);
  eq(paint.left, 0);
  eq(paint.accepted, true);
  eq(v.materialUses.length, 2);
  eq(v.cost.materialCost, 0, '未填单价不计成本');
  eq(B18.actions.removeMaterialUse(u1.id).ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.materialSummary.find((m) => m.id === 'mat-paint').left, 10);
  eq(B18.actions.removeMaterialUse('nope').ok, false);
});

test('v1.5 人材机成本：单价可空，未填单价不计成本并列出；成本、余额、占预算比', () => {
  officialReady();
  B18.actions.confirmOnsite();
  const today = B18.quote.build.ymd();
  for (const id of ['mat-paint', 'mat-repair']) { B18.actions.orderPurchase(id); B18.actions.receivePurchase(id); B18.actions.acceptPurchase(id); }
  B18.actions.addDailyReport({ date: today, weather: 'sunny', workers: 2, equipment: 1, work: '成品保护' });
  B18.actions.addDailyReport({ date: today, weather: 'sunny', workers: 3, equipment: 2, work: '墙面施工' });
  B18.actions.addMaterialUse({ purchaseId: 'mat-paint', qty: 10, date: today });
  let v = B18.quote.build.view(B18.store.get());
  eq(v.cost.budget, 1080);
  eq(v.cost.laborDays, 5);
  eq(v.cost.equipmentShifts, 3);
  eq(v.cost.totalCost, 0);
  eq(v.cost.hasRates, false);
  deep(v.cost.missingRates, ['人工', '设备', '墙面涂料'], '有消耗但没单价的列出');
  eq(B18.actions.setBuildRates({ labor: -1 }).ok, false);
  eq(B18.actions.setBuildRates({ labor: 1000001 }).ok, false);
  eq(B18.actions.setBuildRates({ labor: 300, equipment: 500, material: { 'mat-paint': 50 } }).ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.cost.laborCost, 1500);
  eq(v.cost.equipmentCost, 1500);
  eq(v.cost.materialCost, 500);
  eq(v.cost.totalCost, 3500);
  eq(v.cost.remaining, -2420);
  eq(v.cost.usedPct, 324);
  deep(v.cost.missingRates, [], '单价齐了不再列缺失');
  eq(v.cost.hasRates, true);
  eq(v.rates.labor, 300);
  ok(!('mat-repair' in v.rates.material), '未填的材料单价不写入视图');
  eq(B18.actions.setBuildRates({ labor: '', material: { 'mat-paint': '' } }).ok, true);
  v = B18.quote.build.view(B18.store.get());
  eq(v.cost.laborCost, 0);
  eq(v.cost.materialCost, 0);
  eq(v.cost.totalCost, 1500);
  ok(v.cost.missingRates.indexOf('人工') >= 0);
  ok(v.cost.missingRates.indexOf('墙面涂料') >= 0);
  eq(B18.actions.setBuildRates({ material: { nope: 1 } }).ok, false);
  eq(v.cost.equipmentCost, 1500, '清空一项单价不影响其它项');
});

test('v1.5 竣工验收：必须全部节点完成，验收人必填；登记后写入验收人/时间/备注', () => {
  officialReady();
  B18.actions.confirmOnsite();
  eq(B18.actions.acceptBuild({ by: '王女士' }).ok, false, '未完工不能验收');
  for (const id of ['mat-paint', 'mat-repair']) { B18.actions.orderPurchase(id); B18.actions.receivePurchase(id); B18.actions.acceptPurchase(id); }
  B18.actions.startNode('protect');
  B18.actions.finishNode('protect');
  B18.actions.startNode('paint');
  B18.actions.finishNode('paint');
  eq(B18.actions.acceptBuild({ by: '王女士' }).ok, false, '最后一个节点未完成仍不能验收');
  B18.actions.startNode('final');
  eq(B18.actions.finishNode('final').ok, true);
  eq(B18.actions.acceptBuild({ by: '  ' }).ok, false);
  eq(B18.actions.acceptBuild({ by: ' 王女士 ', note: ' 无遗留问题 ' }).ok, true);
  let v = B18.quote.build.view(B18.store.get());
  ok(v.acceptedAt > 0);
  eq(v.acceptBy, '王女士');
  eq(v.acceptNote, '无遗留问题');
  ok(v.entries.some((e) => e.type === 'acceptance' && /王女士/.test(e.text)));
  eq(B18.actions.acceptBuild({ by: '李工' }).ok, true, '可再次登记，后者覆盖');
  v = B18.quote.build.view(B18.store.get());
  eq(v.acceptBy, '李工');
  eq(v.acceptNote, '');
});

test('v1.5 存储清洗：v3 → v4 补默认计划；进度/日报/消耗/单价白名单', () => {
  const at = new Date(2026, 11, 28, 10, 0, 0).getTime();
  const dirty = {
    version: 3, templateId: 'official', step: 'updated', scheme: 'cream', onsiteConfirmed: true,
    order: { code: 'DD-20261228-0001', at: 10, total: 1080 },
    onsiteInfo: { date: '2026-13-40', weather: 'hail', people: 'x'.repeat(80), startDate: '2027-01-04', evil: 1 },
    onsiteChecks: { paint: { status: 'ok', note: 'n'.repeat(120), evil: 1 }, nope: { status: 'ok' }, door: { status: 'hacker' }, window: { status: '', note: '' } },
    onsiteMeasures: [
      { id: 'om-1', name: '墙面', qty: '32.006', unit: '平方米', note: 'n'.repeat(90), evil: 1 },
      { id: 'om-1', name: '重复', qty: 1, unit: '项' },
      { id: 'om-2', name: '', qty: 1, unit: '项' },
      { id: 'om-3', name: '负', qty: -1, unit: '项' },
      { id: 'om-4', name: '未知单位', qty: 2, unit: '光年' },
      null
    ],
    onsiteIssues: [
      { id: 'oi-1', title: '窗边起皮', place: '客厅', level: 'hack', note: 'n'.repeat(200), status: 'weird', at: 5, fixedAt: 9, evil: 1 },
      { id: 'oi-2', title: '已整改', level: 'urgent', status: 'fixed', fixedAt: 7 },
      { id: 'oi-3', title: '', status: 'open' },
      { id: 'oi-1', title: '重复' }
    ],
    onsiteSign: { owner: 'o'.repeat(50), inspector: '李工', agreed: 'yes', evil: 1 },
    build: {
      code: 'SG-20261228-0002', at: at, orderCode: 'DD-20261228-0001', finishedAt: 0,
      nodes: [
        { id: 'protect', status: 'done', startedAt: 1, doneAt: 2 },
        { id: 'paint', status: 'doing', progress: 88.6, planStart: '2026-12-29', planEnd: '2026-12-30' },
        { id: 'final', status: 'todo', progress: 120 }
      ],
      purchase: [
        { id: 'mat-paint', rowId: 'paint', material: '墙面涂料', qty: 32, unit: '平方米', nodeId: 'paint', source: '墙面涂刷', status: 'accepted', acceptedAt: 3, arrivedQty: 32 }
      ],
      progressEntries: [
        { id: 'pe-1', nodeId: 'paint', pct: '60', note: ' ok ', at: 6, evil: 1 },
        { id: 'pe-2', nodeId: 'paint', pct: 100 },
        { id: 'pe-3', nodeId: 'nope', pct: 50 },
        { id: 'pe-4', nodeId: 'paint', pct: 0 },
        { id: '', nodeId: 'paint', pct: 10 }
      ],
      reports: [
        { id: 'rp-1', date: '2026-12-28', weather: 'sunny', trade: '油漆工', workers: '2', equipment: '1.55', work: '基层处理', issue: '', at: 7, evil: 1 },
        { id: 'rp-2', date: '2026-12-28', weather: 'hack', workers: 300, equipment: 120, work: '' },
        { id: 'rp-3', date: '2026-12-28', weather: 'hack', workers: 300, equipment: 120, work: '有内容' }
      ],
      materialUses: [
        { id: 'mu-1', purchaseId: 'mat-paint', qty: '10', date: '2026-12-28', at: 8, evil: 1 },
        { id: 'mu-2', purchaseId: 'nope', qty: 1 },
        { id: 'mu-3', purchaseId: 'mat-paint', qty: -1 }
      ],
      rates: { labor: '300.5', equipment: -5, material: { 'mat-paint': '50', nope: 1, 'mat-repair': 'x' } }
    }
  };
  const B = boot(makeStorage({ [key]: JSON.stringify(dirty) }));
  const s = B.store.get();
  eq(s.version, 4);
  deep(s.onsiteInfo, { date: '', weather: '', people: 'x'.repeat(40), startDate: '2027-01-04' }, '非法日期/天气清空、人员截断 40');
  ok(!('evil' in s.onsiteInfo));
  deep(s.onsiteChecks, { paint: { status: 'ok', note: 'n'.repeat(80) } }, '只保留已知核查项、白名单状态与 80 字备注');
  deep(s.onsiteMeasures.map((m) => m.id), ['om-1', 'om-4']);
  eq(s.onsiteMeasures[0].qty, 32.01);
  eq(s.onsiteMeasures[0].note.length, 60);
  eq(s.onsiteMeasures[1].unit, '项');
  ok(!('evil' in s.onsiteMeasures[0]));
  deep(s.onsiteIssues.map((i) => i.id), ['oi-1', 'oi-2']);
  eq(s.onsiteIssues[0].level, 'normal');
  eq(s.onsiteIssues[0].status, 'open');
  eq(s.onsiteIssues[0].fixedAt, 0);
  eq(s.onsiteIssues[0].note.length, 120);
  eq(s.onsiteIssues[1].status, 'fixed');
  eq(s.onsiteIssues[1].fixedAt, 7);
  deep(s.onsiteSign, { owner: 'o'.repeat(30), inspector: '李工', agreed: false });
  deep(s.build.nodes.map((n) => n.planStart), ['2026-12-28', '2026-12-29', '2026-12-31'], '缺失计划从生成日按目录工期顺延');
  deep(s.build.nodes.map((n) => n.planEnd), ['2026-12-28', '2026-12-30', '2026-12-31']);
  eq(s.build.nodes[0].progress, 100, 'done 节点进度补 100');
  eq(s.build.nodes[1].progress, 89, 'doing 节点进度四舍五入并限 0–99');
  eq(s.build.nodes[2].progress, 0, 'todo 节点进度清零');
  eq(s.build.progressEntries.length, 1);
  eq(s.build.progressEntries[0].pct, 60);
  eq(s.build.progressEntries[0].note, 'ok');
  ok(!('evil' in s.build.progressEntries[0]));
  deep(s.build.reports.map((r) => r.id), ['rp-1', 'rp-3']);
  eq(s.build.reports[0].workers, 2);
  eq(s.build.reports[0].equipment, 1.6);
  eq(s.build.reports[1].weather, 'other');
  eq(s.build.reports[1].workers, 0);
  eq(s.build.reports[1].equipment, 0);
  eq(s.build.materialUses.length, 1);
  eq(s.build.materialUses[0].qty, 10);
  ok(!('evil' in s.build.materialUses[0]));
  eq(s.build.rates.labor, 300.5);
  eq(s.build.rates.equipment, null);
  deep(s.build.rates.material, { 'mat-paint': 50 });
  const v = B.quote.build.view(s);
  eq(v.pct, 63, '(100 + 89 + 0) / 3 = 63');
  eq(v.cost.budget, 1080);
  eq(v.cost.laborDays, 2, '清洗后的日报仍计入工日：2 + 0');
  eq(v.reports.length, 2);
});

console.log('\n' + passed + ' test groups passed, ' + assertions + ' assertions.');
