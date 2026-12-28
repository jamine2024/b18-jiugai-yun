(function () {
  'use strict';

  var B18 = window.B18;
  var OFFICIAL_IDS = ['paint', 'edge', 'floor', 'date', 'repair'];
  var listeners = [];
  // 先声明、等下面的常量（CONSULT_OPTIONS 等）初始化完再读存储，避免 read() 用到尚未赋值的 var。
  var current;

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

  function text(v, max) {
    return String(v == null ? '' : v).trim().slice(0, max);
  }

  function cleanAppointment(a) {
    if (!a || typeof a !== 'object') return null;
    var out = {
      date: text(a.date, 20),
      slot: text(a.slot, 40),
      address: text(a.address, 160),
      contact: text(a.contact, 60),
      note: text(a.note, 300),
      phone: text(a.phone, 20),
      houseType: text(a.houseType, 20),
      area: cleanNumber(a.area, false),
      residents: text(a.residents, 12),
      keepFloor: a.keepFloor === true,
      deadline: text(a.deadline, 16),
      code: text(a.code, 24),
      createdAt: Number(a.createdAt) || 0
    };
    return out.date || out.slot || out.address || out.contact ? out : null;
  }

  // 咨询需求采集只认三组固定选项，避免把自由文本或未知值写进状态。
  var CONSULT_OPTIONS = {
    residents: ['yes', 'no', 'sometimes'],
    floor: ['keep', 'replace', 'none'],
    deadline: ['friday', 'twoweeks', 'flexible']
  };
  var APPT_PREP_IDS = ['floor', 'passage', 'belongings', 'window', 'contact'];
  var LEARNED_MAX = 12;

  function cleanConsult(c) {
    var out = { answers: {}, at: 0 };
    if (!c || typeof c !== 'object') return out;
    var a = c.answers && typeof c.answers === 'object' ? c.answers : {};
    Object.keys(CONSULT_OPTIONS).forEach(function (k) {
      if (typeof a[k] === 'string' && CONSULT_OPTIONS[k].indexOf(a[k]) >= 0) out.answers[k] = a[k];
    });
    out.at = Number(c.at) || 0;
    return out;
  }

  function cleanLearned(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (n) {
      var i = Number(n);
      if (i >= 0 && i < LEARNED_MAX && Math.floor(i) === i && out.indexOf(i) < 0) out.push(i);
    });
    return out.sort(function (a, b) { return a - b; });
  }

  function cleanFavorites(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (id) {
      if (typeof id === 'string' && has(B18.SCHEMES, id) && out.indexOf(id) < 0) out.push(id);
    });
    return out.slice(0, 16);
  }

  // ---------- v1.3：风格与改造范围（白名单） ----------
  function cleanStyleId(id) {
    var byId = B18.catalog && B18.catalog.STYLE_BY_ID;
    return typeof id === 'string' && byId && has(byId, id) ? id : null;
  }

  function scopeRefs(list) {
    var byId = B18.catalog && B18.catalog.REF_RANGE_BY_ID;
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (id) {
      if (typeof id === 'string' && byId && has(byId, id) && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }

  // 只认 catalog.SCOPES 里存在的枚举；label 由当前选择重新拼，不信任外部字符串。
  function cleanScope(sc) {
    if (!sc || typeof sc !== 'object' || !B18.catalog || !B18.catalog.SCOPES) return null;
    var cat = B18.catalog.SCOPES;
    var at = Number(sc.at) || 0;
    if (sc.kind === 'whole') {
      var lv = null, pk = null;
      cat.whole.levels.forEach(function (l) { if (l.id === sc.level) lv = l; });
      cat.whole.packs.forEach(function (p) { if (p.id === sc.pack) pk = p; });
      if (!lv || !pk) return null;
      return { kind: 'whole', level: lv.id, pack: pk.id, label: '整屋全改 · ' + lv.name + ' · ' + pk.name, pricing: 'area', refs: scopeRefs(lv.refs), at: at };
    }
    if (sc.kind === 'partial') {
      var room = null;
      cat.partial.rooms.forEach(function (r) { if (r.id === sc.room) room = r; });
      if (!room) return null;
      if (sc.extent === 'redo') {
        var pricing = (room.id === 'kitchen' || room.id === 'bath') ? 'room' : 'item';
        return { kind: 'partial', room: room.id, extent: 'redo', parts: [], label: '局部改 · ' + room.name + ' · 整间重做', pricing: pricing, refs: scopeRefs(room.redo.refs), at: at };
      }
      if (sc.extent === 'part') {
        var picked = [];
        (Array.isArray(sc.parts) ? sc.parts : []).forEach(function (id) {
          if (picked.length >= 12 || picked.indexOf(id) >= 0) return;
          var hit = false;
          room.parts.forEach(function (p) { if (p.id === id) hit = true; });
          if (hit) picked.push(id);
        });
        if (!picked.length) return null;
        var labels = [];
        picked.forEach(function (id) {
          room.parts.forEach(function (p) { if (p.id === id) labels.push(p.label); });
        });
        var short = labels.slice(0, 2).join('、') + (labels.length > 2 ? ' 等 ' + labels.length + ' 项' : '');
        return { kind: 'partial', room: room.id, extent: 'part', parts: picked, label: '局部改 · ' + room.name + ' · 只改一部分（' + short + '）', pricing: 'item', refs: [], at: at };
      }
      return null;
    }
    return null;
  }

  function cleanApptPrep(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (id) {
      if (typeof id === 'string' && APPT_PREP_IDS.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }

  // v1.4 订单：下单时冻结报价版本（只留单号 / 时间 / 下单金额）。
  function cleanOrder(o) {
    if (!o || typeof o !== 'object') return null;
    var code = text(o.code, 24);
    if (!/^DD-\d{8}-\d{4}$/.test(code)) return null;
    var total = Number(o.total);
    if (!isFinite(total) || total < 0) total = 0;
    return { code: code, at: Number(o.at) || 0, total: Math.round(total * 100) / 100 };
  }

  var BUILD_NODE_STATUS = ['todo', 'doing', 'done'];
  var PURCHASE_STATUS = ['todo', 'ordered', 'arrived', 'accepted'];

  // v1.4 施工单：nodes 只认 catalog.BUILD_NODES 里的节点 id（名称由目录重算），
  // purchase 只认白名单字段与枚举状态；未知值丢弃，不信任 localStorage 里的外部字符串。
  function cleanBuild(b) {
    if (!b || typeof b !== 'object') return null;
    var code = text(b.code, 24);
    if (!code) return null;
    var nodes = [];
    var seenNode = {};
    (Array.isArray(b.nodes) ? b.nodes : []).forEach(function (n) {
      if (!n || typeof n !== 'object') return;
      var id = text(n.id, 20);
      var meta = B18.catalog && B18.catalog.BUILD_NODES ? B18.catalog.BUILD_NODES[id] : null;
      if (!meta || seenNode[id]) return;
      seenNode[id] = true;
      nodes.push({
        id: id,
        name: meta.name,
        status: BUILD_NODE_STATUS.indexOf(n.status) >= 0 ? n.status : 'todo',
        startedAt: Number(n.startedAt) || 0,
        doneAt: Number(n.doneAt) || 0
      });
    });
    if (!nodes.length) return null;
    var purchase = [];
    var seenP = {};
    (Array.isArray(b.purchase) ? b.purchase : []).forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      var id = text(p.id, 80);
      if (!id || seenP[id]) return;
      var qty = Number(p.qty);
      if (!isFinite(qty) || qty <= 0) return;
      var nodeId = text(p.nodeId, 20);
      if (!B18.catalog.BUILD_NODES[nodeId]) return;
      var arrivedQty = p.arrivedQty == null || p.arrivedQty === '' ? null : Number(p.arrivedQty);
      if (arrivedQty !== null && (!isFinite(arrivedQty) || arrivedQty <= 0)) arrivedQty = null;
      seenP[id] = true;
      purchase.push({
        id: id,
        rowId: text(p.rowId, 60),
        material: text(p.material, 60),
        qty: Math.round(qty * 100) / 100,
        unit: text(p.unit, 12),
        nodeId: nodeId,
        source: text(p.source, 60),
        status: PURCHASE_STATUS.indexOf(p.status) >= 0 ? p.status : 'todo',
        orderedAt: Number(p.orderedAt) || 0,
        arrivedAt: Number(p.arrivedAt) || 0,
        acceptedAt: Number(p.acceptedAt) || 0,
        arrivedQty: arrivedQty === null ? null : Math.round(arrivedQty * 100) / 100
      });
    });
    return {
      code: code,
      at: Number(b.at) || 0,
      orderCode: text(b.orderCode, 24),
      nodes: nodes,
      purchase: purchase.slice(0, 60),
      finishedAt: Number(b.finishedAt) || 0
    };
  }

  function cleanJournal(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (j) {
      if (!j || typeof j !== 'object') return;
      var t = text(j.text, 200);
      if (!t) return;
      out.push({ at: Number(j.at) || 0, text: t });
    });
    return out.slice(-20);
  }

  function cleanNumber(v, allowZero) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    if (!isFinite(n) || n < 0 || (!allowZero && n === 0)) return null;
    return n;
  }

  function cleanCustomItems(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    var seen = {};
    list.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var id = text(c.id, 60);
      var name = text(c.name, 60);
      if (!id || !name || seen[id]) return;
      seen[id] = true;
      var qty = cleanNumber(c.qty, false);
      var price = cleanNumber(c.price, false);
      var tags = Array.isArray(c.tags) ? c.tags.map(function (t) { return text(t, 20); }).filter(Boolean).slice(0, 6) : [];
      out.push({
        id: id,
        itemId: text(c.itemId, 60),
        name: name,
        categoryId: text(c.categoryId, 30),
        qty: qty === null ? null : Math.round(qty * 100) / 100,
        unit: text(c.unit, 12),
        price: price === null ? null : Math.round(price * 100) / 100,
        note: text(c.note, 80),
        tags: tags,
        materialName: text(c.materialName, 40),
        origin: text(c.origin, 20) || 'library',
        createdAt: Number(c.createdAt) || 0
      });
    });
    return out.slice(0, 60);
  }

  function cleanCompare(list) {
    if (!Array.isArray(list)) return ['cream', 'grey'];
    var out = [];
    list.forEach(function (id) {
      if (typeof id === 'string' && has(B18.SCHEMES, id) && out.indexOf(id) < 0 && out.length < 3) out.push(id);
    });
    return out.length ? out : ['cream', 'grey'];
  }

  function cleanHistory(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      var t = text(e.type, 30);
      var txt = text(e.text, 160);
      if (!t || !txt) return;
      var item = { type: t, at: Number(e.at) || 0, text: txt };
      if (e.meta && typeof e.meta === 'object') {
        var meta = {};
        if (e.meta.itemId) meta.itemId = text(e.meta.itemId, 60);
        if (e.meta.templateId) meta.templateId = text(e.meta.templateId, 30);
        item.meta = meta;
      }
      out.push(item);
    });
    return out.slice(-40);
  }

  // 官方行的手动修改单独存放，不破坏原始行模板；可随时还原单行或整份官方样例。
  function cleanOfficialEdits(obj) {
    var out = {};
    if (!obj || typeof obj !== 'object') return out;
    OFFICIAL_IDS.forEach(function (id) {
      var e = obj[id];
      if (!e || typeof e !== 'object') return;
      var clean = {};
      if (has(e, 'qty')) clean.qty = e.qty === null || e.qty === '' ? null : cleanNumber(e.qty, false);
      if (has(e, 'price')) clean.price = e.price === null || e.price === '' ? null : cleanNumber(e.price, false);
      if (has(e, 'unit')) clean.unit = text(e.unit, 12);
      if (has(e, 'note')) clean.note = text(e.note, 80);
      if (id === 'date') { delete clean.qty; delete clean.price; delete clean.unit; }
      if (Object.keys(clean).length) out[id] = clean;
    });
    return out;
  }

  // 只认白名单字段，防止 localStorage 里残留的旧数据或未知字段污染状态。
  function normalize(state) {
    var out = clone(B18.DEFAULT_STATE);
    if (!state || typeof state !== 'object') return out;

    var fromVersion = Number(state.version) || 1;
    out.version = 3;
    var templateId = typeof state.templateId === 'string' && has(B18.catalog.TEMPLATE_BY_ID, state.templateId) ? state.templateId : 'official';
    out.templateId = templateId;
    if (B18.STEP_ORDER.indexOf(state.step) >= 0) out.step = state.step;
    if (state.scheme && has(B18.SCHEMES, state.scheme)) out.scheme = state.scheme;
    out.compareColors = has(state, 'compareColors') ? cleanCompare(state.compareColors) : out.compareColors;
    out.appointment = cleanAppointment(state.appointment);
    out.apptPrep = cleanApptPrep(state.apptPrep);
    out.favorites = cleanFavorites(state.favorites);
    out.styleId = cleanStyleId(state.styleId);
    out.consult = cleanConsult(state.consult);
    out.learned = cleanLearned(state.learned);
    out.onsiteConfirmed = state.onsiteConfirmed === true;
    out.onsiteNote = text(state.onsiteNote, 200);
    // 非官方模板不继承 v1 旧版的现场确认状态（v1 只有官方样例字段）。
    if (templateId !== 'official' && fromVersion < 2) out.onsiteConfirmed = false;
    out.journal = cleanJournal(state.journal);
    out.order = cleanOrder(state.order);
    out.build = cleanBuild(state.build);
    out.customItems = cleanCustomItems(state.customItems);
    out.officialEdits = cleanOfficialEdits(state.officialEdits);
    out.history = cleanHistory(state.history);
    // scope 只和隐藏模板 'scope' 成对存在；对不上就退回官方样例。
    out.scope = templateId === 'scope' ? cleanScope(state.scope) : null;
    if (templateId === 'scope' && !out.scope) out.templateId = 'official';
    // v2 → v3：旧 progress / procurement 丢弃；已现场确认的旧状态按新规则重建订单与施工单。
    if (fromVersion < 3 && out.onsiteConfirmed && !out.build) {
      if (!out.order) {
        out.order = { code: B18.quote.build.newCode('DD'), at: Number(state.updatedAt) || Date.now(), total: 0 };
        out.order.total = Math.round((B18.quote.totals(out).total || 0) * 100) / 100;
      }
      out.build = B18.quote.build.makeBuild(out, { orderCode: out.order.code });
    }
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

  // 普通动作：step 只允许前进，现场确认后不允许回退。
  function patch(partial) {
    if (!partial || typeof partial !== 'object') return current;
    var next = Object.assign({}, current);
    Object.keys(partial).forEach(function (key) {
      if (key === 'step') {
        if (stepRank(partial.step) > stepRank(current.step)) next.step = partial.step;
      } else if (key === 'updatedAt' || key === 'version' || key === 'templateId') {
        // 由 store 自己维护，切换模板必须走 replace()。
      } else {
        next[key] = partial[key];
      }
    });
    if (current.onsiteConfirmed) next.onsiteConfirmed = true;
    next.updatedAt = Date.now();
    current = normalize(next);
    save();
    notify();
    return current;
  }

  // 切换模板/恢复官方样例：允许重置流程状态（step 可回退），由 actions 负责组装完整 next。
  function replace(nextState) {
    if (!nextState || typeof nextState !== 'object') return current;
    var next = Object.assign({}, current, nextState, { updatedAt: Date.now(), version: 3 });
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

  current = read();

  B18.store = { get: get, patch: patch, replace: replace, reset: reset, subscribe: subscribe };
})();
