'use strict';

// 纯 Node 自测：不引入任何 npm 依赖，用 vm 把浏览器脚本装进带假 localStorage 的沙箱。
// 运行：node tests/calc.test.js

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const scripts = [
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
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
    keys() {
      return Object.keys(data);
    }
  };
}

function boot(storage) {
  const sandbox = { console, localStorage: storage };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of scripts) {
    const full = path.join(root, file);
    const code = fs.readFileSync(full, 'utf8');
    new vm.Script(code, { filename: file }).runInContext(sandbox);
  }
  return sandbox.window.B18;
}

function ok(value, message) {
  assertions += 1;
  assert.ok(value, message);
}

function eq(actual, expected, message) {
  assertions += 1;
  assert.strictEqual(actual, expected, message);
}

function deep(actual, expected, message) {
  assertions += 1;
  // vm 沙箱里的对象原型与宿主不同，先转成 JSON 再比结构。
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected, message);
}

function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ok - ' + name);
}

function ids(rows) {
  return rows.map((row) => row.id);
}

function byId(rows, id) {
  return rows.find((row) => row.id === id);
}

function progressCount(state, phase) {
  return state.progress.filter((p) => p.phase === phase).length;
}

const storage = makeStorage();
const B18 = boot(storage);
const key = B18.STORAGE_KEY;

test('模拟数据保留组委会 7 条原始记录', () => {
  const records = B18.data.records;
  eq(records.length, 7, '必须正好 7 条记录');
  eq(records[0].item, '墙面涂刷');
  eq(records[0].qty, 32);
  eq(records[0].price, 30);
  eq(records[1].item, '配色');
  eq(records[1].qty, 2);
  eq(records[5].item, '基层局部修补');
  eq(records[5].qty, 3);
  eq(records[5].price, 40);
  eq(records[6].item, '施工记录');
  eq(records[6].note, '已完成现场检查，未采购');
  ok(/组委会模拟资料/.test(B18.data.source), '来源要写明组委会模拟资料');
});

test('初始状态与初始暂估：960 元，3 项待核查', () => {
  const s = B18.store.get();
  eq(s.step, 'inquiry');
  eq(s.scheme, null);
  eq(s.appointment, null);
  eq(s.onsiteConfirmed, false);
  eq(s.progress.length, 0);
  deep(ids(B18.quote.rows(s)), ['paint', 'edge', 'floor', 'date']);
  deep(B18.quote.totals(s), { total: 960, pendingCount: 3 });
  eq(B18.quote.procurement(s).length, 0);
});

test('待核查行不出现 0 元或空金额', () => {
  const rows = B18.quote.rows(B18.store.get());
  for (const id of ['edge', 'floor', 'date']) {
    const row = byId(rows, id);
    eq(row.status, 'pending');
    ok(row.amount === null || row.amount === undefined, id + ' 不应有金额');
    ok(row.price === null || row.price === undefined, id + ' 不应有单价');
    ok(row.qty === null || row.qty === undefined, id + ' 不应有数量');
    ok(row.amount !== 0 && row.price !== 0 && row.qty !== 0, id + ' 不能写 0');
  }
});

test('未选配色不能生成暂估单', () => {
  const res = B18.actions.generateEstimate();
  eq(res.ok, false);
  ok(typeof res.error === 'string' && res.error.length > 0);
  eq(B18.store.get().step, 'inquiry');
});

test('配色选择只接受配色表里的 key', () => {
  for (const bad of ['toString', 'constructor', '__proto__', '', null, 'pink']) {
    const res = B18.actions.selectScheme(bad);
    eq(res.ok, false, '非法配色应被拒绝: ' + String(bad));
    eq(B18.store.get().scheme, null);
  }
  const res = B18.actions.selectScheme('cream');
  eq(res.ok, true);
  eq(B18.store.get().scheme, 'cream');
  eq(B18.store.get().step, 'design');
  const saved = JSON.parse(storage.getItem(key));
  eq(saved.scheme, 'cream');
});

test('生成暂估单推进到 estimate', () => {
  eq(B18.actions.generateEstimate().ok, true);
  eq(B18.store.get().step, 'estimate');
});

test('预约表单校验与保存', () => {
  eq(B18.actions.bookAppointment({}).ok, false);
  eq(B18.actions.bookAppointment({ date: '2026-12-29', slot: '上午 9:00–12:00', address: '昆明市五华区演示地址' }).ok, false);
  eq(B18.store.get().step, 'estimate');
  const res = B18.actions.bookAppointment({
    date: ' 2026-12-29 ',
    slot: ' 上午 9:00–12:00 ',
    address: ' 昆明市五华区演示地址 ',
    contact: ' 王女士 ',
    note: ' 保留木地板，下午联系 '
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
});

test('未核查不能登记施工', () => {
  const res = B18.actions.startConstruction();
  eq(res.ok, false);
  eq(B18.store.get().onsiteConfirmed, false);
  eq(B18.store.get().progress.length, 0);
});

test('确认现场记录：1,080 元与采购清单', () => {
  eq(B18.actions.confirmOnsite().ok, true);
  const s = B18.store.get();
  eq(s.onsiteConfirmed, true);
  eq(s.step, 'updated');
  deep(B18.quote.totals(s), { total: 1080, pendingCount: 3 });
  const rows = B18.quote.rows(s);
  deep(ids(rows), ['paint', 'repair', 'edge', 'floor', 'date']);
  const repair = byId(rows, 'repair');
  eq(repair.qty, 3);
  eq(repair.price, 40);
  eq(repair.amount, 120);
  eq(repair.status, 'confirmed');
  for (const id of ['edge', 'floor', 'date']) {
    const row = byId(rows, id);
    ok(row.amount === null || row.amount === undefined, id + ' 核查后仍不应有金额');
    ok(row.amount !== 0, id + ' 核查后也不能写 0');
  }
  const list = B18.quote.procurement(s);
  eq(list.length, 2);
  eq(list[0].material, '墙面涂料');
  eq(list[0].qty, '按 32 平方米备料');
  eq(list[0].state, '未采购');
  eq(list[0].source, '墙面涂刷');
  eq(list[1].material, '基层修补材料');
  eq(list[1].qty, '按 3 平方米备料');
  eq(list[1].state, '未采购');
  eq(list[1].source, '基层局部修补');
  for (const p of list) {
    ok(!('price' in p), '采购清单不应编造单价');
    ok(!('brand' in p), '采购清单不应编造品牌');
    ok(/现场核算/.test(p.note), '规格与用量需标注以现场核算为准');
  }
  eq(progressCount(s, '已核查'), 1);
  ok(s.progress[0].at > 0);
  ok(/基层局部修补/.test(s.progress[0].note));
});

test('重复确认现场记录不会重复加 120 元', () => {
  eq(B18.actions.confirmOnsite().ok, true);
  eq(B18.actions.confirmOnsite().ok, true);
  const s = B18.store.get();
  deep(B18.quote.totals(s), { total: 1080, pendingCount: 3 });
  eq(progressCount(s, '已核查'), 1);
  eq(s.progress.length, 1);
});

test('登记施工幂等并追加进度', () => {
  eq(B18.actions.startConstruction().ok, true);
  eq(progressCount(B18.store.get(), '施工中'), 1);
  eq(B18.actions.startConstruction().ok, true);
  eq(progressCount(B18.store.get(), '施工中'), 1);
  eq(B18.store.get().progress.length, 2);
  eq(B18.store.get().step, 'updated');
});

test('step 只前进不回退，现场确认不回退', () => {
  B18.store.patch({ step: 'design' });
  eq(B18.store.get().step, 'updated');
  B18.store.patch({ step: 'not-a-step' });
  eq(B18.store.get().step, 'updated');
  B18.store.patch({ onsiteConfirmed: false });
  eq(B18.store.get().onsiteConfirmed, true);
  deep(B18.quote.totals(B18.store.get()), { total: 1080, pendingCount: 3 });
});

test('未知字段不进入状态；subscribe 可取消', () => {
  let calls = 0;
  const off = B18.store.subscribe(() => { calls += 1; });
  B18.store.patch({ evil: 'x', extra: 1 });
  eq(calls, 1);
  ok(!('evil' in B18.store.get()));
  ok(!('extra' in B18.store.get()));
  eq(B18.store.get().version, 1);
  off();
  B18.store.patch({ scheme: 'grey' });
  eq(calls, 1);
  eq(B18.store.get().step, 'updated');
  eq(B18.store.get().scheme, 'grey');
});

test('刷新后从 localStorage 恢复状态', () => {
  const B18Reloaded = boot(storage);
  const s = B18Reloaded.store.get();
  eq(s.step, 'updated');
  eq(s.scheme, 'grey');
  eq(s.onsiteConfirmed, true);
  eq(s.appointment.contact, '王女士');
  eq(s.progress.length, 2);
  deep(B18Reloaded.quote.totals(s), { total: 1080, pendingCount: 3 });
});

test('损坏的 localStorage 不阻塞启动', () => {
  const broken = makeStorage({ [key]: '{not-json' });
  const B18Broken = boot(broken);
  const s = B18Broken.store.get();
  eq(s.step, 'inquiry');
  eq(s.scheme, null);
  deep(B18Broken.quote.totals(s), { total: 960, pendingCount: 3 });
});

test('重置演示回到初始状态并清空存储', () => {
  eq(B18.actions.resetDemo().ok, true);
  const s = B18.store.get();
  eq(s.step, 'inquiry');
  eq(s.scheme, null);
  eq(s.appointment, null);
  eq(s.onsiteConfirmed, false);
  eq(s.progress.length, 0);
  eq(storage.getItem(key), null);
  deep(B18.quote.totals(s), { total: 960, pendingCount: 3 });
  deep(ids(B18.quote.rows(s)), ['paint', 'edge', 'floor', 'date']);
});

console.log('\n' + passed + ' test groups passed, ' + assertions + ' assertions.');
