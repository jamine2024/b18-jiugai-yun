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
    if (!date) return { ok: false, error: '请选择上门日期。' };
    if (!slot) return { ok: false, error: '请选择时段。' };
    if (!address) return { ok: false, error: '请填写上门地址。' };
    if (!contact) return { ok: false, error: '请填写联系人。' };
    var s = B18.store.get();
    commit(
      {
        appointment: { date: date, slot: slot, address: address, contact: contact, note: note.slice(0, 300), createdAt: Date.now() },
        step: maxStep(s.step, 'appointment')
      },
      makeEvent('appointment_booked', '预约现场核查（演示）：' + date + ' ' + slot)
    );
    return { ok: true };
  }

  function confirmOnsite() {
    var s = B18.store.get();
    if (s.onsiteConfirmed) return { ok: true };
    var official = B18.quote.isOfficialTemplate(s);
    var progress = s.progress.slice();
    progress.push({
      phase: '已核查',
      at: Date.now(),
      note: official ? '现场记录：基层局部修补 3 平方米 × 40 元 = 120 元' : '现场核查确认（扩展模板 · 演示）'
    });
    commit(
      { onsiteConfirmed: true, step: 'updated', progress: progress },
      makeEvent('onsite_confirmed', official ? '现场核查确认：新增基层局部修补 3㎡ × 40 元 = 120 元' : '现场核查确认（扩展模板 · 演示）')
    );
    return { ok: true };
  }

  function startConstruction() {
    var s = B18.store.get();
    if (!s.onsiteConfirmed) return { ok: false, error: '需要先确认现场核查记录。' };
    var has = s.progress.some(function (p) { return p.phase === '施工中'; });
    if (has) return { ok: true };
    var progress = s.progress.slice();
    progress.push({ phase: '施工中', at: Date.now(), note: '登记开始施工（演示）' });
    commit({ progress: progress }, makeEvent('construction_started', '登记开始施工（演示）'));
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
      appointment: null,
      onsiteConfirmed: false,
      progress: [],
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
    generateEstimate: generateEstimate,
    bookAppointment: bookAppointment,
    confirmOnsite: confirmOnsite,
    startConstruction: startConstruction,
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
