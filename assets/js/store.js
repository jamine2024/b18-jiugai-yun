(function () {
  'use strict';

  var B18 = window.B18;
  var listeners = [];
  var current = read();

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalize(state) {
    var out = clone(B18.DEFAULT_STATE);
    if (!state || typeof state !== 'object') return out;
    if (B18.STEP_ORDER.indexOf(state.step) >= 0) out.step = state.step;
    if (state.scheme && B18.SCHEMES[state.scheme]) out.scheme = state.scheme;
    if (state.appointment && typeof state.appointment === 'object') out.appointment = state.appointment;
    out.onsiteConfirmed = state.onsiteConfirmed === true;
    if (Array.isArray(state.progress)) out.progress = state.progress.filter(function (p) { return p && p.phase; });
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
    if (!partial) return current;
    current = normalize(Object.assign({}, current, partial, { updatedAt: Date.now() }));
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
