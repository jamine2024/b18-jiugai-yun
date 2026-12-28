(function () {
  'use strict';

  var B18 = window.B18;

  function rank(step) {
    var i = B18.STEP_ORDER.indexOf(step);
    return i < 0 ? 0 : i;
  }

  function maxStep(a, b) {
    return rank(a) >= rank(b) ? a : b;
  }

  function hasScheme(name) {
    return typeof name === 'string' && Object.prototype.hasOwnProperty.call(B18.SCHEMES, name);
  }

  function selectScheme(name) {
    if (!hasScheme(name)) return { ok: false, error: '请选择一版配色。' };
    var state = B18.store.get();
    B18.store.patch({ scheme: name, step: maxStep(state.step, 'design') });
    return { ok: true };
  }

  function generateEstimate() {
    var state = B18.store.get();
    if (!state.scheme) return { ok: false, error: '先选择一版配色，再生成暂估单。' };
    B18.store.patch({ step: maxStep(state.step, 'estimate') });
    return { ok: true };
  }

  function bookAppointment(payload) {
    var p = payload || {};
    var date = String(p.date || '').trim();
    var slot = String(p.slot || '').trim();
    var address = String(p.address || '').trim();
    var contact = String(p.contact || '').trim();
    var note = String(p.note || '').trim();
    if (!date) return { ok: false, error: '请选择上门日期。' };
    if (!slot) return { ok: false, error: '请选择时段。' };
    if (!address) return { ok: false, error: '请填写上门地址。' };
    if (!contact) return { ok: false, error: '请填写联系人。' };
    var state = B18.store.get();
    B18.store.patch({
      appointment: { date: date, slot: slot, address: address, contact: contact, note: note.slice(0, 300), createdAt: Date.now() },
      step: maxStep(state.step, 'appointment')
    });
    return { ok: true };
  }

  function confirmOnsite() {
    var state = B18.store.get();
    if (state.onsiteConfirmed) return { ok: true };
    var progress = state.progress.slice();
    progress.push({ phase: '已核查', at: Date.now(), note: '现场记录：基层局部修补 3 平方米 × 40 元 = 120 元' });
    B18.store.patch({ onsiteConfirmed: true, step: 'updated', progress: progress });
    return { ok: true };
  }

  function startConstruction() {
    var state = B18.store.get();
    if (!state.onsiteConfirmed) return { ok: false, error: '需要先确认现场核查记录。' };
    var has = state.progress.some(function (p) { return p.phase === '施工中'; });
    if (has) return { ok: true };
    var progress = state.progress.slice();
    progress.push({ phase: '施工中', at: Date.now(), note: '登记开始施工（演示）' });
    B18.store.patch({ progress: progress });
    return { ok: true };
  }

  function resetDemo() {
    B18.store.reset();
    return { ok: true };
  }

  B18.actions = {
    selectScheme: selectScheme,
    generateEstimate: generateEstimate,
    bookAppointment: bookAppointment,
    confirmOnsite: confirmOnsite,
    startConstruction: startConstruction,
    resetDemo: resetDemo
  };
})();
