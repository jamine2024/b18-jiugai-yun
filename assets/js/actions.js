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

  function colorName(id) {
    var c = B18.catalog.COLOR_BY_ID[id];
    return c ? c.name : id;
  }

  function makeEvent(type, text, meta) {
    var e = { type: type, at: Date.now(), text: String(text || '').slice(0, 160) };
    if (meta) e.meta = meta;
    return e;
  }

  function appendEvent(state, evt, coalesce) {
    var h = (state.history || []).slice();
    if (coalesce && h.length && evt.meta && evt.meta.itemId) {
      var last = h[h.length - 1];
      if (last && last.type === evt.type && last.meta && last.meta.itemId === evt.meta.itemId && evt.at - (last.at || 0) < 8000) {
        h[h.length - 1] = evt;
        return h.slice(-40);
      }
    }
    h.push(evt);
    return h.slice(-40);
  }

  function commit(partial, evt, coalesce) {
    var s = B18.store.get();
    if (evt) partial.history = appendEvent(s, evt, coalesce);
    return B18.store.patch(partial);
  }

  function selectScheme(name) {
    if (!hasScheme(name)) return { ok: false, error: '请选择一版配色。' };
    var s = B18.store.get();
    if (s.scheme === name) return { ok: true };
    commit(
      { scheme: name, step: maxStep(s.step, 'design') },
      makeEvent('color_primary', '主色：' + colorName(name) + (B18.SCHEMES[name].official ? '（官方样例）' : '（演示色卡）'))
    );
    return { ok: true };
  }

  function toggleCompareColor(colorId) {
    if (!hasScheme(colorId)) return { ok: false, error: '没有这个颜色。' };
    var s = B18.store.get();
    var list = (s.compareColors || []).slice();
    var i = list.indexOf(colorId);
    if (i >= 0) {
      if (list.length <= 1) return { ok: false, error: '至少保留一个对比颜色。' };
      list.splice(i, 1);
    } else {
      if (list.length >= 3) return { ok: false, error: '最多同时对比 3 个颜色，先移除一个再加入。' };
      list.push(colorId);
    }
    B18.store.patch({ compareColors: list });
    return { ok: true };
  }

  // 收藏的色卡只影响配色工作室的筛选与显示，不改工程量与价格。
  function toggleFavorite(colorId) {
    if (!hasScheme(colorId)) return { ok: false, error: '没有这个颜色。' };
    var s = B18.store.get();
    var list = (s.favorites || []).slice();
    var i = list.indexOf(colorId);
    if (i >= 0) list.splice(i, 1); else list.push(colorId);
    B18.store.patch({ favorites: list });
    return { ok: true, favorited: i < 0 };
  }

  /* ---------- v1.3：风格 → 配色 / 改造范围 ---------- */

  // 选风格只是筛选与推荐：设置 styleId、把对比条换成该风格前 3 色；不改工程量与价格。
  function selectStyle(styleId) {
    var byId = B18.catalog.STYLE_BY_ID;
    var style = byId[styleId];
    if (!style) return { ok: false, error: '没有这个风格。' };
    var s = B18.store.get();
    if (styleId === 'official' && !B18.quote.isOfficialTemplate(s)) {
      return { ok: false, error: '官方样例配色只在官方样例模板下可选。' };
    }
    if (s.styleId === styleId) return { ok: true };
    commit(
      { styleId: styleId, compareColors: style.colors.slice(0, 3), step: maxStep(s.step, 'design') },
      makeEvent('style_selected', '风格：' + style.name + '（推荐 ' + style.colors.length + ' 色）')
    );
    return { ok: true };
  }

  function scopeItemFromDef(def) {
    if (def.code) {
      return {
        itemId: def.code, name: def.name, categoryId: def.categoryId || 'mep',
        qty: def.qty, unit: def.unit || '项', note: def.note || '改造范围 · 示例数量',
        tags: (def.tags || []).slice(0, 6), materialName: def.materialName || (def.name + '材料'), origin: 'scope'
      };
    }
    var lib = B18.catalog.ITEM_BY_ID[def.itemId];
    if (!lib) return null;
    return {
      itemId: lib.id, name: lib.name, categoryId: lib.categoryId,
      qty: def.qty, unit: lib.defaultUnit, note: def.note || '改造范围 · 示例数量',
      tags: lib.tags.slice(0, 4), materialName: lib.materialName, origin: 'scope'
    };
  }

  function makeScopeItems(defs) {
    var stamp = Date.now().toString(36);
    var items = [];
    defs.forEach(function (def, i) {
      var it = scopeItemFromDef(def);
      if (!it) return;
      it.id = 'sc-' + stamp + '-' + (i + 1);
      it.price = null;
      it.createdAt = Date.now();
      items.push(it);
    });
    return items;
  }

  // 按「改造范围」生成清单（数量示例、单价留空=待核价）。切范围等同换方案：清空流程与官方改写。
  // sel: {kind:'official'} | {kind:'whole', level, pack} | {kind:'partial', room, extent:'redo'|'part', parts:[ids]}
  function applyScope(sel) {
    var p = sel || {};
    var s = B18.store.get();
    if (p.kind === 'official') return switchTemplate('official');
    var cat = B18.catalog.SCOPES;
    var scope = null;
    var defs = [];
    if (p.kind === 'whole') {
      var lv = null, pk = null;
      cat.whole.levels.forEach(function (x) { if (x.id === p.level) lv = x; });
      cat.whole.packs.forEach(function (x) { if (x.id === p.pack) pk = x; });
      if (!lv) return { ok: false, error: '请选择翻新程度（轻改 / 标准 / 深度）。' };
      if (!pk) return { ok: false, error: '请选择承包方式（半包 / 全包）。' };
      defs = lv.items;
      scope = { kind: 'whole', level: lv.id, pack: pk.id, parts: [], label: '整屋全改 · ' + lv.name + ' · ' + pk.name, pricing: 'area', refs: lv.refs, at: Date.now() };
    } else if (p.kind === 'partial') {
      var room = null;
      cat.partial.rooms.forEach(function (r) { if (r.id === p.room) room = r; });
      if (!room) return { ok: false, error: '请选择要改的空间（厨房 / 卫生间 / 卧室 / 客厅）。' };
      if (p.extent !== 'redo' && p.extent !== 'part') return { ok: false, error: '请选择整间重做，还是只改一部分。' };
      if (p.extent === 'redo') {
        defs = room.redo.items;
        scope = {
          kind: 'partial', room: room.id, extent: 'redo', parts: [], label: '局部改 · ' + room.name + ' · 整间重做',
          pricing: (room.id === 'kitchen' || room.id === 'bath') ? 'room' : 'item', refs: room.redo.refs, at: Date.now()
        };
      } else {
        var picked = [];
        (Array.isArray(p.parts) ? p.parts : []).forEach(function (id) {
          if (picked.indexOf(id) < 0) picked.push(id);
        });
        var valid = [];
        var labels = [];
        picked.forEach(function (id) {
          room.parts.forEach(function (x) { if (x.id === id) { valid.push(id); labels.push(x.label); } });
        });
        if (!valid.length) return { ok: false, error: '「只改一部分」至少要勾 1 个项目。' };
        valid.forEach(function (id) {
          var part = null;
          room.parts.forEach(function (x) { if (x.id === id) part = x; });
          defs.push({ itemId: part.id, qty: part.qty, note: part.label + ' · 示例数量' });
        });
        var short = labels.slice(0, 2).join('、') + (labels.length > 2 ? ' 等 ' + labels.length + ' 项' : '');
        scope = {
          kind: 'partial', room: room.id, extent: 'part', parts: valid,
          label: '局部改 · ' + room.name + ' · 只改一部分（' + short + '）', pricing: 'item', refs: [], at: Date.now()
        };
      }
    } else {
      return { ok: false, error: '请选择改造范围：整屋全改或局部改。' };
    }

    var items = makeScopeItems(defs);
    if (!items.length) return { ok: false, error: '这个范围没有可生成的清单项。' };
    var hist = appendEvent(s, makeEvent('scope_applied', '改造范围：' + scope.label + '（演示 · 清单 ' + items.length + ' 项，单价待核价）', { templateId: 'scope' }));
    B18.store.replace({
      templateId: 'scope',
      step: 'scope',
      scope: scope,
      // 官方样例风格只属于官方模板；其它风格偏好保留。
      styleId: s.styleId === 'official' ? null : s.styleId,
      appointment: null,
      apptPrep: [],
      onsiteConfirmed: false,
      onsiteNote: '',
      journal: [],
      order: null,
      build: null,
      customItems: items,
      officialEdits: {},
      history: hist
    });
    return { ok: true, label: scope.label };
  }

  /* ---------- 咨询：需求采集与已读进度 ---------- */

  var CONSULT_OPTIONS = {
    residents: ['yes', 'no', 'sometimes'],
    floor: ['keep', 'replace', 'none'],
    deadline: ['friday', 'twoweeks', 'flexible']
  };

  // 只接受三组固定选项；传 null / 空串表示清除该题回答。
  function saveConsult(patch) {
    var s = B18.store.get();
    var cur = (s.consult && s.consult.answers) || {};
    var next = {};
    Object.keys(CONSULT_OPTIONS).forEach(function (k) {
      if (typeof cur[k] === 'string' && CONSULT_OPTIONS[k].indexOf(cur[k]) >= 0) next[k] = cur[k];
    });
    Object.keys(patch || {}).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(CONSULT_OPTIONS, k)) return;
      var v = patch[k];
      if (v === null || v === '') { delete next[k]; return; }
      if (typeof v === 'string' && CONSULT_OPTIONS[k].indexOf(v) >= 0) next[k] = v;
    });
    commit({ consult: { answers: next, at: Date.now() } }, null);
    return { ok: true, answers: next };
  }

  // 已读问题只记下标（0..11），最多 12 条；不写历史，避免刷屏。
  function markLearned(flat) {
    var n = Number(flat);
    if (!isFinite(n) || Math.floor(n) !== n || n < 0 || n >= 12) return { ok: false };
    var s = B18.store.get();
    var list = (s.learned || []).slice();
    if (list.indexOf(n) >= 0) return { ok: true };
    list.push(n);
    B18.store.patch({ learned: list });
    return { ok: true };
  }

  /* ---------- 预约：更多字段、编号、上门前准备 ---------- */

  var PHONE_RE = /^1[3-9]\d{9}$/;
  var APPT_PREP_IDS = ['floor', 'passage', 'belongings', 'window', 'contact'];

  function generateEstimate() {
    var s = B18.store.get();
    if (!s.scheme) return { ok: false, error: '先选择一版配色，再生成暂估单。' };
    var was = rank(s.step) >= rank('estimate');
    var t = B18.quote.totals(s);
    var text = B18.quote.isOfficialTemplate(s)
      ? '生成暂估单：官方样例 ' + t.officialTotal + ' 元，待核 ' + t.officialPending + ' 项'
      : '生成暂估单：演示合计 ' + t.total + ' 元，待核 ' + t.pendingCount + ' 项';
    commit({ step: maxStep(s.step, 'estimate') }, was ? null : makeEvent('estimate_created', text));
    return { ok: true };
  }

  function bookAppointment(payload) {
    var p = payload || {};
    var date = String(p.date || '').trim();
    var slot = String(p.slot || '').trim();
    var address = String(p.address || '').trim();
    var contact = String(p.contact || '').trim();
    var note = String(p.note || '').trim();
    var phone = String(p.phone == null ? '' : p.phone).replace(/[\s-]/g, '');
    var houseType = String(p.houseType == null ? '' : p.houseType).trim().slice(0, 20);
    var area = p.area === '' || p.area == null ? null : Number(p.area);
    var residents = String(p.residents == null ? '' : p.residents).trim().slice(0, 12);
    var keepFloor = p.keepFloor === true;
    var deadline = String(p.deadline == null ? '' : p.deadline).trim().slice(0, 16);
    if (!date) return { ok: false, error: '请选择上门日期。' };
    if (!slot) return { ok: false, error: '请选择时段。' };
    if (!address) return { ok: false, error: '请填写上门地址。' };
    if (!contact) return { ok: false, error: '请填写联系人。' };
    if (phone && !PHONE_RE.test(phone)) return { ok: false, error: '手机号格式不对：请填 11 位手机号，或留空。' };
    if (area !== null && (!isFinite(area) || area <= 0 || area > 2000)) return { ok: false, error: '房屋面积请填写 0–2000 之间的数字（选填）。' };
    var s = B18.store.get();
    var prev = s.appointment || null;
    var code = (prev && prev.code) || ('YY-' + date.replace(/-/g, '') + '-' + String(1000 + (Date.now() % 9000)));
    commit(
      {
        appointment: {
          date: date, slot: slot, address: address, contact: contact, note: note.slice(0, 300),
          phone: phone, houseType: houseType, area: area, residents: residents, keepFloor: keepFloor, deadline: deadline,
          code: code, createdAt: (prev && prev.createdAt) || Date.now()
        },
        step: maxStep(s.step, 'appointment')
      },
      makeEvent('appointment_booked', (prev ? '修改预约（演示）：' : '预约现场核查（演示）：') + date + ' ' + slot + ' · ' + code)
    );
    return { ok: true, code: code };
  }

  function cancelAppointment() {
    var s = B18.store.get();
    if (!s.appointment) return { ok: true };
    commit({ appointment: null, apptPrep: [] }, makeEvent('appointment_cancelled', '取消预约（演示）'));
    return { ok: true };
  }

  function toggleApptPrep(id) {
    if (APPT_PREP_IDS.indexOf(id) < 0) return { ok: false, error: '没有这个准备项。' };
    var s = B18.store.get();
    var list = (s.apptPrep || []).slice();
    var i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
    B18.store.patch({ apptPrep: list });
    return { ok: true, checked: i < 0 };
  }

  // options（可省略）：{ repairQty, repairPrice, note }。
  // 官方模板默认 3 平方米 × 40 元；改成别的数字会写入 officialEdits.repair 并标「已修改」，
  // 这样 1,080 的默认口径不变，而现场实测面积可以按真实记录调整。
  function confirmOnsite(options) {
    var s = B18.store.get();
    if (s.onsiteConfirmed) return { ok: true };
    var official = B18.quote.isOfficialTemplate(s);
    var opts = options && typeof options === 'object' ? options : {};
    var note = String(opts.note == null ? '' : opts.note).trim().slice(0, 200);
    var patch = { onsiteConfirmed: true, step: 'updated' };
    var historyText;
    if (official) {
      var qty = Object.prototype.hasOwnProperty.call(opts, 'repairQty') && opts.repairQty !== '' && opts.repairQty != null ? Number(opts.repairQty) : 3;
      var price = Object.prototype.hasOwnProperty.call(opts, 'repairPrice') && opts.repairPrice !== '' && opts.repairPrice != null ? Number(opts.repairPrice) : 40;
      if (!isFinite(qty) || qty <= 0) return { ok: false, error: '修补面积需要是大于 0 的数字。' };
      if (!isFinite(price) || price <= 0) return { ok: false, error: '修补单价需要是大于 0 的数字。' };
      qty = Math.round(qty * 100) / 100;
      price = Math.round(price * 100) / 100;
      if (qty !== 3 || price !== 40) {
        var edits = Object.assign({}, s.officialEdits || {});
        edits.repair = Object.assign({}, edits.repair || {}, { qty: qty, price: price });
        patch.officialEdits = edits;
      }
      var amount = Math.round(qty * price * 100) / 100;
      historyText = '现场核查确认：新增基层局部修补 ' + qty + '㎡ × ' + price + ' 元 = ' + amount + ' 元';
    } else {
      historyText = '现场核查确认（扩展模板 · 演示）';
    }
    if (note) patch.onsiteNote = note;

    // 现场确认 → 施工单：订单缺省时自动补一张；采购项由已定价的清单行派生。
    var probe = Object.assign({}, s, patch, { onsiteConfirmed: true });
    var order = s.order;
    if (!order) {
      order = { code: B18.quote.build.newCode('DD'), at: Date.now(), total: Math.round(B18.quote.totals(probe).total * 100) / 100 };
      patch.order = order;
    }
    patch.build = B18.quote.build.makeBuild(probe, { orderCode: order.code });

    commit(
      patch,
      makeEvent('onsite_confirmed', historyText)
    );
    return { ok: true };
  }

  /* ---------- v1.4：下单 / 施工（采购项 → 进场 → 节点 → 进度） ---------- */

  function cloneBuild(b) {
    return JSON.parse(JSON.stringify(b));
  }

  // 客户下单：冻结当前暂估（单号 DD-YYYYMMDD-NNNN + 下单金额）；重复点击幂等。
  function placeOrder() {
    var s = B18.store.get();
    if (s.order) return { ok: true, code: s.order.code };
    var t = B18.quote.totals(s);
    var code = B18.quote.build.newCode('DD');
    var order = { code: code, at: Date.now(), total: Math.round(t.total * 100) / 100 };
    commit({ order: order }, makeEvent('order_placed', '确认下单：' + code + ' · 暂估 ' + order.total + ' 元'));
    return { ok: true, code: code };
  }

  function findPurchase(b, id) {
    var item = null;
    b.purchase.forEach(function (p) { if (p.id === id) item = p; });
    return item;
  }

  // 采购项状态机：todo 待采购 → ordered 已下单 → arrived 已到货 → accepted 已进场；只能逐级推进，不可回退。
  function orderPurchase(id) {
    var s = B18.store.get();
    if (!s.build) return { ok: false, error: '现场确认后才会生成施工单。' };
    var b = cloneBuild(s.build);
    var item = findPurchase(b, id);
    if (!item) return { ok: false, error: '没有找到这条采购项。' };
    if (item.status !== 'todo') return { ok: false, error: '「' + item.material + '」已经下过单了。' };
    item.status = 'ordered';
    item.orderedAt = Date.now();
    commit({ build: b }, makeEvent('purchase_ordered', '已下单：' + item.material));
    return { ok: true };
  }

  // arrivedQty：已下单时是本次到货的累计数量（省略 = 采购量全额到货）；
  // 已到货但短少时，再调一次表示「本次补到」，累加到 arrivedQty，补足后验收才放行。
  function receivePurchase(id, arrivedQty) {
    var s = B18.store.get();
    if (!s.build) return { ok: false, error: '现场确认后才会生成施工单。' };
    var b = cloneBuild(s.build);
    var item = findPurchase(b, id);
    if (!item) return { ok: false, error: '没有找到这条采购项。' };
    if (item.status === 'todo') return { ok: false, error: '先下单，再登记到货。' };
    if (item.status === 'accepted') return { ok: false, error: '这条采购项已经验收入场了。' };
    var adding = item.status === 'arrived';
    var raw = arrivedQty;
    if (!adding && (raw === undefined || raw === null || raw === '')) raw = item.qty;
    if (raw === undefined || raw === null || raw === '' || !isFinite(Number(raw))) {
      return { ok: false, error: adding ? '填写本次补到的数量（' + item.unit + '）。' : '到货数量需要是大于 0 的数字。' };
    }
    var qty = Number(raw);
    if (!isFinite(qty) || qty <= 0) {
      return { ok: false, error: adding ? '本次补到的数量需要大于 0。' : '到货数量需要是大于 0 的数字。' };
    }
    qty = Math.round(qty * 100) / 100;
    if (!adding) {
      if (qty > item.qty) return { ok: false, error: '到货数量不能超过采购数量（' + item.qty + ' ' + item.unit + '）。' };
      item.status = 'arrived';
      item.arrivedAt = Date.now();
      item.arrivedQty = qty;
      commit({ build: b }, makeEvent('purchase_arrived', '已到货：' + item.material + ' ' + qty + ' ' + item.unit + (qty < item.qty ? '（缺 ' + (Math.round((item.qty - qty) * 100) / 100) + '）' : '')));
      return { ok: true };
    }
    var have = Number(item.arrivedQty) || 0;
    if (have >= item.qty) return { ok: false, error: '「' + item.material + '」已经到齐了，直接验收入场。' };
    var room = Math.round((item.qty - have) * 100) / 100;
    if (qty > room) return { ok: false, error: '本次补到不能超过还差的 ' + room + ' ' + item.unit + '。' };
    item.arrivedQty = Math.round((have + qty) * 100) / 100;
    item.arrivedAt = Date.now();
    commit({ build: b }, makeEvent('purchase_arrived', '补登记到货：' + item.material + ' +' + qty + ' ' + item.unit + '，累计 ' + item.arrivedQty + ' / ' + item.qty));
    return { ok: true };
  }

  // 验收入场：只有已到货且实到 >= 采购量才通过；通过后所在节点才可能可开工。
  function acceptPurchase(id) {
    var s = B18.store.get();
    if (!s.build) return { ok: false, error: '现场确认后才会生成施工单。' };
    var b = cloneBuild(s.build);
    var item = findPurchase(b, id);
    if (!item) return { ok: false, error: '没有找到这条采购项。' };
    if (item.status === 'todo' || item.status === 'ordered') return { ok: false, error: '先登记到货，再验收入场。' };
    if (item.status === 'accepted') return { ok: false, error: '这条采购项已经验收入场了。' };
    if (item.arrivedQty == null || item.arrivedQty < item.qty) {
      var short = Math.round((item.qty - (item.arrivedQty || 0)) * 100) / 100;
      return { ok: false, error: '到货数量不足（缺 ' + short + ' ' + item.unit + '），不能验收入场。' };
    }
    item.status = 'accepted';
    item.acceptedAt = Date.now();
    commit({ build: b }, makeEvent('purchase_accepted', '已验收入场：' + item.material));
    return { ok: true };
  }

  // 开始施工：前一节点已完成，且本节点全部采购项已进场（ready 由 calc.build.view 派生）。
  function startNode(id) {
    var s = B18.store.get();
    if (!s.build) return { ok: false, error: '现场确认后才会生成施工单。' };
    var view = B18.quote.build.view(s);
    var vnode = null;
    view.nodes.forEach(function (n) { if (n.id === id) vnode = n; });
    if (!vnode) return { ok: false, error: '没有找到这个施工节点。' };
    if (vnode.status !== 'todo') return { ok: false, error: '「' + vnode.name + '」' + (vnode.status === 'doing' ? '已经在施工中。' : '已经完成了。') };
    if (!vnode.ready) return { ok: false, error: '还不能开始「' + vnode.name + '」：' + vnode.reasons.join('；') };
    var b = cloneBuild(s.build);
    b.nodes.forEach(function (n) { if (n.id === id) { n.status = 'doing'; n.startedAt = Date.now(); } });
    commit({ build: b }, makeEvent('node_started', '开始施工：' + vnode.name));
    return { ok: true };
  }

  // 完成节点：只能从 doing → done；最后一个节点完成即写 finishedAt（进度 100%）。
  function finishNode(id) {
    var s = B18.store.get();
    if (!s.build) return { ok: false, error: '现场确认后才会生成施工单。' };
    var b = cloneBuild(s.build);
    var node = null;
    b.nodes.forEach(function (n) { if (n.id === id) node = n; });
    if (!node) return { ok: false, error: '没有找到这个施工节点。' };
    if (node.status !== 'doing') return { ok: false, error: node.status === 'done' ? '「' + node.name + '」已经完成了。' : '先开始「' + node.name + '」，再完成它。' };
    node.status = 'done';
    node.doneAt = Date.now();
    var allDone = b.nodes.every(function (n) { return n.status === 'done'; });
    if (allDone) b.finishedAt = Date.now();
    commit({ build: b }, makeEvent('node_done', '完成节点：' + node.name + (allDone ? ' · 已完工' : '')));
    return { ok: true, finished: allDone };
  }

  function addJournal(text) {
    var s = B18.store.get();
    if (!s.onsiteConfirmed) return { ok: false, error: '确认现场核查后才能记录施工日志。' };
    var t = String(text == null ? '' : text).trim().slice(0, 200);
    if (!t) return { ok: false, error: '请先写这条日志的内容。' };
    var list = (s.journal || []).slice(-19);
    list.push({ at: Date.now(), text: t });
    commit({ journal: list }, makeEvent('journal_added', '施工日志：' + t.slice(0, 60)));
    return { ok: true };
  }

  function buildTemplateItems(template) {
    if (!template || template.isOfficial || !Array.isArray(template.scope)) return [];
    var items = [];
    template.scope.forEach(function (sc, i) {
      var def = B18.catalog.ITEM_BY_ID[sc.itemId];
      if (!def) return;
      items.push({
        id: 'tpl-' + template.id + '-' + (i + 1),
        itemId: def.id,
        name: def.name,
        categoryId: def.categoryId,
        qty: sc.qty,
        unit: def.defaultUnit,
        price: null,
        note: sc.note || '模板示例数量',
        tags: def.tags.slice(0, 4),
        materialName: def.materialName,
        origin: 'template',
        createdAt: Date.now()
      });
    });
    return items;
  }

  function switchTemplate(templateId) {
    var tpl = B18.catalog.TEMPLATE_BY_ID[templateId];
    if (!tpl) return { ok: false, error: '没有这个方案模板。' };
    var s = B18.store.get();
    var customItems = buildTemplateItems(tpl);
    var text = tpl.isOfficial ? '切换方案：' + tpl.name + '（官方样例）' : '切换方案：' + tpl.name + '（扩展模板 · 演示）';
    var hist = appendEvent(s, makeEvent('template_switched', text, { templateId: templateId }));
    B18.store.replace({
      templateId: templateId,
      step: s.scheme ? 'design' : 'inquiry',
      scope: null,
      styleId: null,
      appointment: null,
      apptPrep: [],
      onsiteConfirmed: false,
      onsiteNote: '',
      journal: [],
      order: null,
      build: null,
      customItems: customItems,
      officialEdits: {},
      history: hist
    });
    return { ok: true };
  }

  function restoreOfficialSample() {
    var s = B18.store.get();
    var hist = appendEvent(s, makeEvent('template_switched', '恢复官方样例：保留木地板的客厅', { templateId: 'official' }));
    var next = Object.assign({}, B18.DEFAULT_STATE, { history: hist, updatedAt: Date.now() });
    B18.store.replace(next);
    return { ok: true };
  }

  function nextCustomId(s) {
    var n = s.customItems.length + 1;
    var base = 'c-' + Date.now().toString(36) + '-' + n;
    while (s.customItems.some(function (x) { return x.id === base; })) n += 1, base = 'c-' + Date.now().toString(36) + '-' + n;
    return base;
  }

  function addLibraryItem(itemId, opts) {
    var def = B18.catalog.ITEM_BY_ID[itemId];
    if (!def) return { ok: false, error: '项目库里没有这个项目。' };
    var s = B18.store.get();
    var o = opts || {};
    var id = nextCustomId(s);
    var qty = Number.isFinite(Number(o.qty)) && Number(o.qty) > 0 ? Math.round(Number(o.qty) * 100) / 100 : 1;
    var item = {
      id: id,
      itemId: def.id,
      name: def.name,
      categoryId: def.categoryId,
      qty: qty,
      unit: def.defaultUnit,
      price: null,
      note: o.from === 'onsite' ? '现场新增 · 待填单价（演示）' : '项目库添加 · 待填单价（演示）',
      tags: def.tags.slice(0, 4),
      materialName: def.materialName,
      origin: o.from === 'onsite' ? 'onsite' : 'library',
      createdAt: Date.now()
    };
    var list = s.customItems.concat([item]);
    commit({ customItems: list }, makeEvent('item_added', '添加项目：' + def.name + '（待核价）', { itemId: id }));
    return { ok: true, id: id };
  }

  var OFFICIAL_NAMES = { paint: '墙面涂刷', edge: '窗边起皮', floor: '木地板保护', date: '可施工日期', repair: '基层局部修补' };

  // 解析可编辑字段：空 → null；非数字/≤0 拒绝；单位与记录按上限截断。
  function parseEditPatch(patch) {
    var p = patch || {};
    var fields = {};
    if (Object.prototype.hasOwnProperty.call(p, 'qty')) {
      if (p.qty === '' || p.qty === null) fields.qty = null;
      else {
        var q = Number(p.qty);
        if (!isFinite(q) || q <= 0) return { ok: false, error: '数量需要是大于 0 的数字。' };
        fields.qty = Math.round(q * 100) / 100;
      }
    }
    if (Object.prototype.hasOwnProperty.call(p, 'price')) {
      if (p.price === '' || p.price === null) fields.price = null;
      else {
        var pr = Number(p.price);
        if (!isFinite(pr) || pr <= 0) return { ok: false, error: '单价需要是大于 0 的数字。' };
        fields.price = Math.round(pr * 100) / 100;
      }
    }
    if (Object.prototype.hasOwnProperty.call(p, 'unit')) fields.unit = String(p.unit == null ? '' : p.unit).trim().slice(0, 12);
    if (Object.prototype.hasOwnProperty.call(p, 'note')) fields.note = String(p.note == null ? '' : p.note).trim().slice(0, 80);
    return { ok: true, fields: fields };
  }

  function updateEditableItem(id, patch) {
    var s = B18.store.get();
    var idx = -1;
    s.customItems.forEach(function (x, i) { if (x.id === id) idx = i; });
    var p = patch || {};

    if (idx >= 0) {
      var parsed = parseEditPatch(p);
      if (!parsed.ok) return parsed;
      var next = Object.assign({}, s.customItems[idx], parsed.fields);
      var list = s.customItems.slice();
      list[idx] = next;
      var complete = next.qty != null && next.price != null && next.qty > 0 && next.price > 0;
      var text = '调整项目：' + next.name + '（' + (next.qty == null ? '数量待填' : next.qty + ' ' + (next.unit || '项')) + '，' + (next.price == null ? '单价待填' : '单价 ¥' + next.price) + '）' + (complete ? ' · 演示小计' : ' · 待核价');
      commit({ customItems: list }, makeEvent('item_updated', text, { itemId: id }), true);
      return { ok: true };
    }

    if (Object.prototype.hasOwnProperty.call(OFFICIAL_NAMES, id)) {
      if (!B18.quote.isOfficialTemplate(s)) return { ok: false, error: '官方样例行只在官方样例模板里可编辑。' };
      if (id === 'repair' && !s.onsiteConfirmed) return { ok: false, error: '现场核查确认后才可编辑基层局部修补。' };
      if (id === 'date') {
        if (Object.prototype.hasOwnProperty.call(p, 'qty') || Object.prototype.hasOwnProperty.call(p, 'price') || Object.prototype.hasOwnProperty.call(p, 'unit')) {
          return { ok: false, error: '可施工日期只修改记录，不参与计价。' };
        }
      }
      var parsed2 = parseEditPatch(p);
      if (!parsed2.ok) return parsed2;
      if (!Object.keys(parsed2.fields).length) return { ok: true };
      var edits = Object.assign({}, s.officialEdits || {});
      edits[id] = Object.assign({}, edits[id] || {}, parsed2.fields);
      var probe = Object.assign({}, s, { officialEdits: edits });
      var row = B18.quote.rows(probe).filter(function (r) { return r.id === id; })[0];
      var desc = id === 'date'
        ? '记录：' + (row && row.note ? row.note : '待填')
        : (row && row.qty != null ? row.qty + ' ' + (row.unit || '项') : '数量待填') + '，' + (row && row.price != null ? '单价 ¥' + row.price : '单价待填');
      commit({ officialEdits: edits }, makeEvent('item_updated', '调整官方样例：' + OFFICIAL_NAMES[id] + '（' + desc + '）', { itemId: id }), true);
      return { ok: true };
    }
    return { ok: false, error: '没有找到这个可编辑项目。' };
  }

  function resetOfficialItem(id) {
    if (!Object.prototype.hasOwnProperty.call(OFFICIAL_NAMES, id)) return { ok: false, error: '没有找到这个官方样例行。' };
    var s = B18.store.get();
    if (!s.officialEdits || !s.officialEdits[id]) return { ok: true };
    var edits = Object.assign({}, s.officialEdits);
    delete edits[id];
    commit({ officialEdits: edits }, makeEvent('official_reset', '还原官方样例：' + OFFICIAL_NAMES[id], { itemId: id }));
    return { ok: true };
  }

  function removeCustomItem(id) {
    var s = B18.store.get();
    var target = null;
    var list = s.customItems.filter(function (x) {
      if (x.id === id) { target = x; return false; }
      return true;
    });
    if (!target) return { ok: false, error: '没有找到这个可移除项目。' };
    commit({ customItems: list }, makeEvent('item_removed', '移除项目：' + target.name, { itemId: id }));
    return { ok: true };
  }

  function resetDemo() {
    B18.store.reset();
    return { ok: true };
  }

  B18.actions = {
    selectScheme: selectScheme,
    setPrimaryColor: selectScheme,
    toggleCompareColor: toggleCompareColor,
    toggleFavorite: toggleFavorite,
    selectStyle: selectStyle,
    applyScope: applyScope,
    saveConsult: saveConsult,
    markLearned: markLearned,
    generateEstimate: generateEstimate,
    bookAppointment: bookAppointment,
    cancelAppointment: cancelAppointment,
    toggleApptPrep: toggleApptPrep,
    confirmOnsite: confirmOnsite,
    placeOrder: placeOrder,
    orderPurchase: orderPurchase,
    receivePurchase: receivePurchase,
    acceptPurchase: acceptPurchase,
    startNode: startNode,
    finishNode: finishNode,
    addJournal: addJournal,
    switchTemplate: switchTemplate,
    restoreOfficialSample: restoreOfficialSample,
    addLibraryItem: addLibraryItem,
    updateItem: updateEditableItem,
    updateCustomItem: updateEditableItem,
    resetOfficialItem: resetOfficialItem,
    removeCustomItem: removeCustomItem,
    resetDemo: resetDemo
  };
})();
