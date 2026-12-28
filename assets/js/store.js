(function () {
  'use strict';

  var B18 = window.B18;
  var listeners = [];
  var current = read();

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function stepRank(step) {
    var i = B18.STEP_ORDER.indexOf(step);
    return i < 0 ? -1 : i;
  }

  function cleanAppointment(a) {
    if (!a || typeof a !== 'object') return null;
    var out = {
      date: String(a.date || '').trim(),
      slot: String(a.slot || '').trim(),
      address: String(a.address || '').trim(),
      contact: String(a.contact || '').trim(),
      note: String(a.note || '').trim(),
      createdAt: Number(a.createdAt) || 0
    };
    return out.date || out.slot || out.address || out.contact ? out : null;
  }

  function cleanProgress(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      var phase = String(p.phase || '').trim();
      if (!phase) return;
      out.push({
        phase: phase.slice(0, 40),
        at: Number(p.at) || 0,
        note: String(p.note || '').trim().slice(0, 200)
      });
    });
    return out;
  }

  // 只认白名单字段，防止 localStorage 里残留的旧数据或未知字段污染状态。
  function normalize(state) {
    var out = clone(B18.DEFAULT_STATE);
    if (!state || typeof state !== 'object') return out;
    if (B18.STEP_ORDER.indexOf(state.step) >= 0) out.step = state.step;
    if (state.scheme && has(B18.SCHEMES, state.scheme)) out.scheme = state.scheme;
    out.appointment = cleanAppointment(state.appointment);
    out.onsiteConfirmed = state.onsiteConfirmed === true;
    out.progress = cleanProgress(state.progress);
    out.updatedAt = Number(state.updatedAt) || 0;
    return out;
  }

  function read() {
    try {
      var raw = window.localStorage.getItem(B18.STORAGE_KEY);
      if (!raw) return normalize(null);
      return normalize(JSON.parse(raw));
    } catch (err) {
      return normalize(null);
    }
  }

  function save() {
    try {
      window.localStorage.setItem(B18.STORAGE_KEY, JSON.stringify(current));
    } catch (err) {
      // 隐私模式或 file:// 限制下 localStorage 可能不可用，演示状态仍保留在内存里。
    }
  }

  function notify() {
    listeners.slice().forEach(function (fn) {
      try { fn(current); } catch (err) { console.error('[B18] store listener failed:', err); }
    });
  }

  function get() {
    return current;
  }

  function patch(partial) {
    if (!partial || typeof partial !== 'object') return current;
    var next = Object.assign({}, current);
    // step 只允许前进：任何屏或旧数据都不能把流程拨回上一步。
    Object.keys(partial).forEach(function (key) {
      if (key === 'step') {
        if (stepRank(partial.step) > stepRank(current.step)) next.step = partial.step;
      } else if (key === 'updatedAt' || key === 'version') {
        // 由 store 自己维护，不接受外部覆盖。
      } else {
        next[key] = partial[key];
      }
    });
    // 现场核查一旦确认就不允许回退。
    if (current.onsiteConfirmed) next.onsiteConfirmed = true;
    next.updatedAt = Date.now();
    current = normalize(next);
    save();
    notify();
    return current;
  }

  function reset() {
    current = normalize(null);
    try { window.localStorage.removeItem(B18.STORAGE_KEY); } catch (err) {}
    notify();
    return current;
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function () {
      var i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  B18.store = { get: get, patch: patch, reset: reset, subscribe: subscribe };
})();
