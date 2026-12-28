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
const progressCount = (state, phase) => state.progress.filter((p) => p.phase === phase).length;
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
  eq(s.version, 2);
  eq(s.templateId, 'official');
  eq(s.step, 'inquiry');
  eq(s.scheme, null);
  eq(s.appointment, null);
  eq(s.onsiteConfirmed, false);
  eq(s.progress.length, 0);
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

test('未核查不能登记施工', () => {
  const res = B18.actions.startConstruction();
  eq(res.ok, false);
  eq(B18.store.get().onsiteConfirmed, false);
  eq(B18.store.get().progress.length, 0);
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
  eq(list[0].material, '墙面涂料'); eq(list[0].qty, '按 32 平方米备料'); eq(list[0].source, '墙面涂刷');
  eq(list[1].material, '基层修补材料'); eq(list[1].qty, '按 3 平方米备料'); eq(list[1].source, '基层局部修补');
  ok(list.every((p) => !('price' in p) && !('brand' in p) && /现场核算/.test(p.note)));
  eq(progressCount(s, '已核查'), 1);
  ok(s.progress[0].at > 0 && /基层局部修补/.test(s.progress[0].note));
  ok(s.history.some((e) => e.type === 'onsite_confirmed' && /120/.test(e.text)));
});

test('重复确认不重复加 120 元；登记施工幂等', () => {
  officialReady();
  B18.actions.confirmOnsite();
  B18.actions.confirmOnsite();
  B18.actions.confirmOnsite();
  let s = B18.store.get();
  eq(B18.quote.totals(s).officialTotal, 1080);
  eq(progressCount(s, '已核查'), 1);
  eq(s.progress.length, 1);
  eq(B18.actions.startConstruction().ok, true);
  eq(B18.actions.startConstruction().ok, true);
  s = B18.store.get();
  eq(progressCount(s, '施工中'), 1);
  eq(s.progress.length, 2);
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

test('未知字段不进入状态；version=2；subscribe 可取消', () => {
  let calls = 0;
  const off = B18.store.subscribe(() => { calls += 1; });
  B18.store.patch({ evil: 'x', extra: 1 });
  eq(calls, 1);
  ok(!('evil' in B18.store.get()) && !('extra' in B18.store.get()));
  eq(B18.store.get().version, 2);
  off();
  B18.store.patch({ scheme: 'grey' });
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
  eq(list[0].qty, '按 40 平方米备料');
  eq(list[1].qty, '按 3 平方米备料');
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
  eq(s.progress.length, 0);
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
  eq(list[0].qty, '按 18 平方米备料');
  eq(list[0].source, '墙面涂刷');
  eq(list[0].state, '未采购');
  ok(s.history.some((e) => e.type === 'onsite_confirmed'));
  eq(B18.actions.startConstruction().ok, true);
  eq(progressCount(B18.store.get(), '施工中'), 1);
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
  eq(s.version, 2); eq(s.templateId, 'official'); eq(s.scheme, 'grey');
  eq(s.onsiteConfirmed, true); eq(s.customItems.length, 0); eq(s.history.length, 0);
  eq(B.quote.totals(s).officialTotal, 1080);
  deep(s.compareColors, ['cream', 'grey']);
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
  eq(s.onsiteConfirmed, false); eq(s.progress.length, 0); eq(s.customItems.length, 0); eq(s.history.length, 0);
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
  ok(s.progress[0].note.includes('4 平方米 × 50 元 = 200 元'), '进度记录按实测口径');
  ok(s.progress[0].note.includes('窗边受潮'), '进度记录带补充说明');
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

test('更新：采购项勾选 / 全部已采购 / 改回未采购', () => {
  B18.actions.confirmOnsite();
  let list = B18.quote.procurement(B18.store.get());
  eq(list.length, 2);
  eq(B18.actions.toggleProcurement('no-such').ok, false);
  eq(B18.actions.toggleProcurement(list[0].id).ok, true);
  ok(!!B18.store.get().procurement[list[0].id].bought, '勾选后写入 procurement');
  eq(B18.actions.markAllProcurement().ok, true);
  ok(list.every((it) => B18.store.get().procurement[it.id].bought), '全部标记已采购');
  eq(B18.store.get().procurement[list[0].id].at > 0, true);
  eq(B18.actions.toggleProcurement(list[0].id).ok, true);
  ok(!B18.store.get().procurement[list[0].id], '改回未采购会删除映射');
  // 采购状态不改变报价与采购数量
  eq(B18.quote.totals(B18.store.get()).officialTotal, 1080);
  eq(B18.quote.procurement(B18.store.get()).length, 2);
});

test('更新：施工日志、登记完工的前置条件与幂等', () => {
  eq(B18.actions.addJournal('还没确认现场').ok, false);
  eq(B18.actions.finishConstruction().ok, false);
  B18.actions.confirmOnsite();
  eq(B18.actions.addJournal('   ').ok, false);
  eq(B18.actions.addJournal('墙面基层清理完成').ok, true);
  eq(B18.actions.addJournal('明天开始涂刷').ok, true);
  eq(B18.store.get().journal.length, 2);
  eq(B18.store.get().journal[0].text, '墙面基层清理完成');
  eq(B18.actions.finishConstruction().ok, false, '未开始施工不能登记完工');
  eq(B18.actions.startConstruction().ok, true);
  eq(B18.actions.finishConstruction().ok, true);
  eq(B18.actions.finishConstruction().ok, true);
  eq(progressCount(B18.store.get(), '已完工'), 1, '完工登记幂等');
  eq(progressCount(B18.store.get(), '施工中'), 1);
});

test('新增字段的存储清洗：脏数据不污染状态', () => {
  const dirty = {
    version: 2, templateId: 'official', step: 'inquiry',
    consult: { answers: { residents: 'yes', floor: 'explode', deadline: 123 }, at: 'x' },
    learned: [1, 1, 2, 99, 'a', 3.5],
    favorites: ['cream', 'nope', 'cream', 5],
    apptPrep: ['floor', 'floor', 'nope'],
    procurement: { 'paint-material': { bought: true, at: 5 }, bad: { bought: false }, x: 'y' },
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
  deep(s.procurement, { 'paint-material': { bought: true, at: 5 } });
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
  B18.actions.startConstruction();
  B18.actions.toggleProcurement('paint-material');
  B18.actions.switchTemplate('kitchen');
  let s = B18.store.get();
  eq(s.consult.answers.residents, 'yes');
  deep(s.learned, [2]);
  deep(s.favorites, ['sage']);
  eq(s.appointment, null);
  deep(s.apptPrep, []);
  eq(s.progress.length, 0);
  eq(s.journal.length, 0);
  deep(s.procurement, {});
  eq(s.onsiteNote, '');
  B18.actions.resetDemo();
  s = B18.store.get();
  deep(s.consult.answers, {});
  deep(s.learned, []);
  deep(s.favorites, []);
  deep(s.procurement, {});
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

test('v1.3 七屏顺序：咨询 → 范围 → 风格配色 → 暂估 → 预约 → 现场核查 → 更新', () => {
  eq(B18.SCREEN_LIST.length, 7);
  deep(B18.SCREEN_LIST.map((x) => x.id), ['knowledge', 'scope', 'design', 'quote', 'appointment', 'onsite', 'progress']);
  deep(B18.SCREEN_LIST.map((x) => x.step), ['inquiry', 'scope', 'design', 'estimate', 'appointment', 'onsite', 'updated']);
  eq(B18.SCREEN_LIST[1].label, '范围');
  eq(B18.SCREEN_LIST[2].label, '风格配色');
  eq(B18.SCREEN_LIST[2].title, '风格与配色');
  deep(B18.STEP_ORDER, ['inquiry', 'scope', 'design', 'estimate', 'appointment', 'onsite', 'updated']);
  eq(B18.STEP_LABELS.scope, '已定范围');
  eq(B18.version, '1.3.0');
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
  eq(s.progress.length, 0);
  deep(s.journal, []);
  deep(s.procurement, {});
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

console.log('\n' + passed + ' test groups passed, ' + assertions + ' assertions.');
