(function () {
  'use strict';

  var B18 = window.B18;

  function isOfficialTemplate(state) {
    return !state || !state.templateId || state.templateId === 'official';
  }

  function numOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  // 官方样例的 7 条模拟记录：墙面涂刷 32㎡×30=960；基层局部修补 3㎡×40=120；
  // 窗边起皮、木地板保护、可施工日期三项未核价，任何阶段都不按 0 元展示。
  function officialRows(state) {
    var list = [
      { id: 'paint', source: 'official', locked: true, itemId: 'wall_paint', categoryId: 'walls', materialName: '墙面涂料', stage: 1, item: '墙面涂刷', name: '墙面涂刷', qty: 32, unit: '平方米', price: 30, amount: 960, status: 'estimated', note: '净面积', tags: ['官方样例'] },
      { id: 'edge', source: 'official', locked: true, itemId: 'edge_peeling', categoryId: 'walls', materialName: '窗边修补材料', stage: 1, item: '窗边起皮', name: '窗边起皮', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '范围待查看', tags: ['官方样例'] },
      { id: 'floor', source: 'official', locked: true, itemId: 'floor_protection', categoryId: 'floor', materialName: '成品保护材料', stage: 1, item: '木地板保护', name: '木地板保护', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '原样保留，保护费用待核', tags: ['官方样例'] },
      { id: 'date', source: 'official', locked: true, itemId: '', categoryId: 'official', materialName: '', stage: 1, item: '可施工日期', name: '可施工日期', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '周五前，未确认', tags: ['官方样例'] }
    ];
    if (state && state.onsiteConfirmed) {
      list.splice(1, 0, { id: 'repair', source: 'official', locked: true, itemId: 'local_repair', categoryId: 'walls', materialName: '基层修补材料', stage: 2, item: '基层局部修补', name: '基层局部修补', qty: 3, unit: '平方米', price: 40, amount: 120, status: 'confirmed', note: '额外工序', tags: ['官方样例'] });
    }
    return applyOfficialEdits(list, state);
  }

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // 官方行可手动改写：改写只叠加在展示行上，原 7 条模拟记录常量保持不变；
  // 清除某行 override 即还原官方样例。可施工日期只允许改备注，不参与计价。
  function applyOfficialEdits(list, state) {
    var edits = state && state.officialEdits && typeof state.officialEdits === 'object' ? state.officialEdits : {};
    return list.map(function (row) {
      var e = edits[row.id];
      if (!e || typeof e !== 'object') return row;
      var out = Object.assign({}, row);
      out.edited = true;
      if (has(e, 'unit')) out.unit = e.unit == null ? '' : String(e.unit);
      if (has(e, 'note')) out.note = e.note == null ? '' : String(e.note);
      if (row.id === 'date') return out;

      if (has(e, 'qty')) out.qty = e.qty === null || e.qty === '' ? null : Number(e.qty);
      if (has(e, 'price')) out.price = e.price === null || e.price === '' ? null : Number(e.price);
      var priced = out.qty !== null && out.price !== null && isFinite(out.qty) && isFinite(out.price) && out.qty > 0 && out.price > 0;
      out.amount = priced ? Math.round(out.qty * out.price * 100) / 100 : null;
      if (priced) out.status = row.id === 'repair' ? 'confirmed' : 'estimated';
      else out.status = 'pending';
      return out;
    });
  }

  // 扩展行：官方模板下是“追加项目”，非官方模板下是模板范围 + 追加入口。
  // 数量与单价同时为正数才计价；只填一个或为空都算“待核价”，不计入任何合计。
  function customRows(state) {
    if (!state || !Array.isArray(state.customItems)) return [];
    return state.customItems.map(function (ci) {
      var qty = numOrNull(ci.qty);
      var price = numOrNull(ci.price);
      var priced = qty !== null && price !== null && qty > 0 && price > 0;
      var amount = priced ? Math.round(qty * price * 100) / 100 : null;
      return {
        id: ci.id,
        itemId: ci.itemId || '',
        item: ci.name,
        name: ci.name,
        source: 'library',
        locked: false,
        origin: ci.origin || 'library',
        categoryId: ci.categoryId || '',
        qty: qty,
        unit: ci.unit || '',
        price: price,
        amount: amount,
        status: priced ? 'estimated' : 'pending',
        note: ci.note || '',
        tags: Array.isArray(ci.tags) ? ci.tags.slice(0, 6) : [],
        materialName: ci.materialName || ''
      };
    });
  }

  function rows(state) {
    var list = isOfficialTemplate(state) ? officialRows(state) : [];
    return list.concat(customRows(state));
  }

  function totals(state) {
    var official = isOfficialTemplate(state);
    var officialTotal = 0;
    var customTotal = 0;
    var officialPending = 0;
    var pendingCount = 0;
    var hasCustom = false;
    var hasPriced = false;

    rows(state).forEach(function (row) {
      if (row.status === 'pending') {
        pendingCount += 1;
        if (row.source === 'official') officialPending += 1;
        return;
      }
      var amount = Number(row.amount);
      if (!isFinite(amount) || amount <= 0) return;
      if (row.source === 'official') {
        officialTotal += amount;
      } else {
        customTotal += amount;
        hasPriced = true;
      }
    });
    if (!official) {
      officialTotal = 0;
      officialPending = 0;
    }
    hasCustom = rows(state).some(function (r) { return r.source !== 'official'; });
    var hasOfficialEdits = !!(state && state.officialEdits && Object.keys(state.officialEdits).length);
    return {
      officialTotal: Math.round(officialTotal * 100) / 100,
      customTotal: Math.round(customTotal * 100) / 100,
      total: Math.round((officialTotal + customTotal) * 100) / 100,
      officialPending: officialPending,
      pendingCount: pendingCount,
      hasCustom: hasCustom,
      hasPriced: hasPriced,
      hasOfficialEdits: hasOfficialEdits
    };
  }

  // 采购项：由已确认 / 已定价的报价行按 materialName 派生，数量为数值，nodeId 指向施工节点。
  // 待核价的行不生成采购项，也不写 0 元。官方样例的采购项固定为墙面涂料 32㎡、基层修补材料 3㎡。
  function purchaseNode(row) {
    var node = row && row.itemId && B18.catalog.nodeOfItem ? B18.catalog.nodeOfItem(row.itemId) : '';
    return node || 'install';
  }

  function makePurchase(row) {
    return {
      id: 'mat-' + row.id,
      rowId: row.id,
      material: row.materialName || (row.name + '材料'),
      qty: Number(row.qty),
      unit: row.unit || '项',
      nodeId: purchaseNode(row),
      source: row.item || row.name
    };
  }

  function procurement(state) {
    if (!state || !state.onsiteConfirmed) return [];
    var list = rows(state);
    var out = [];

    if (isOfficialTemplate(state)) {
      var paint = list.filter(function (r) { return r.id === 'paint'; })[0];
      var repair = list.filter(function (r) { return r.id === 'repair'; })[0];
      if (paint && paint.status !== 'pending') out.push(makePurchase(paint));
      if (repair && repair.status !== 'pending') out.push(makePurchase(repair));
      list.forEach(function (r) {
        if (r.source !== 'official' || r.status === 'pending' || r.id === 'paint' || r.id === 'repair' || r.id === 'date') return;
        out.push(makePurchase(r));
      });
    }

    list.forEach(function (r) {
      if (r.source === 'official' || r.status === 'pending') return;
      out.push(makePurchase(r));
    });
    return out;
  }

  /* ---------- v1.4：施工（施工单 · 采购项 · 节点 · 进度） ---------- */

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  // 单号：前缀-YYYYMMDD-NNNN（与预约号 YY- 同规则）。
  function newCode(prefix, ts) {
    var d = new Date(ts || Date.now());
    return prefix + '-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + String(1000 + (Date.now() % 9000));
  }

  // 节点列表：成品保护 → 有采购项的工种节点（按固定顺序）→ 竣工验收。
  function nodesFor(purchaseList) {
    var present = {};
    (purchaseList || []).forEach(function (p) { if (p && p.nodeId) present[p.nodeId] = true; });
    var ids = [];
    B18.catalog.BUILD_NODE_ORDER.forEach(function (id) {
      if (id === 'final') return;
      if (id === 'protect' || present[id]) ids.push(id);
    });
    ids.push('final');
    return ids.map(function (id) {
      var meta = B18.catalog.BUILD_NODES[id] || { id: id, name: id };
      return { id: id, name: meta.name, status: 'todo', startedAt: 0, doneAt: 0 };
    });
  }

  // 施工现场单：现场确认后按已定价的清单行生成一次，之后只改状态（不改数量与金额）。
  function makeBuild(state, opts) {
    var o = opts || {};
    var ts = Number(o.at) || Date.now();
    var purchases = procurement(state).map(function (p) {
      return {
        id: p.id, rowId: p.rowId, material: p.material, qty: p.qty, unit: p.unit, nodeId: p.nodeId, source: p.source,
        status: 'todo', orderedAt: 0, arrivedAt: 0, acceptedAt: 0, arrivedQty: null
      };
    });
    return {
      code: o.code || newCode('SG', ts),
      at: ts,
      orderCode: o.orderCode || '',
      nodes: nodesFor(purchases),
      purchase: purchases,
      finishedAt: 0
    };
  }

  // 采购项视图：多带一个缺料数（已到货但实到 < 采购量时 > 0）。
  function purchaseView(b) {
    return (b.purchase || []).map(function (p) {
      var shortfall = 0;
      if (p.status === 'arrived' && p.arrivedQty != null && p.arrivedQty < p.qty) shortfall = Math.round((p.qty - p.arrivedQty) * 100) / 100;
      return Object.assign({}, p, { shortfall: shortfall });
    });
  }

  // 施工单视图：节点可开工 = 前一节点已完成 && 本节点全部采购项已进场（accepted）。
  // 进度 = 已完成节点数 / 总节点数（四舍五入成 %）。不设计划日期与延期。
  function buildView(state) {
    if (!state || !state.build) return null;
    var b = state.build;
    var purchase = purchaseView(b);
    var nodes = b.nodes.map(function (n, i) {
      var reasons = [];
      var prev = i > 0 ? b.nodes[i - 1] : null;
      if (n.status === 'todo') {
        if (prev && prev.status !== 'done') reasons.push('等「' + prev.name + '」完成');
        var waiting = purchase.filter(function (p) { return p.nodeId === n.id && p.status !== 'accepted'; });
        if (waiting.length) reasons.push('等 ' + waiting.map(function (p) { return p.material; }).join('、') + ' 进场');
      }
      return {
        id: n.id, name: n.name, status: n.status, ready: n.status === 'todo' && reasons.length === 0,
        reasons: reasons, startedAt: n.startedAt || 0, doneAt: n.doneAt || 0
      };
    });
    var done = nodes.filter(function (n) { return n.status === 'done'; }).length;
    var accepted = purchase.filter(function (p) { return p.status === 'accepted'; }).length;
    var total = nodes.length;
    return {
      code: b.code, at: b.at, orderCode: b.orderCode, finishedAt: b.finishedAt || 0,
      nodes: nodes, purchase: purchase, done: done, total: total,
      pct: total ? Math.round(done / total * 100) : 0,
      accepted: accepted, purchaseTotal: purchase.length
    };
  }

  B18.quote = {
    rows: rows,
    totals: totals,
    procurement: procurement,
    isOfficialTemplate: isOfficialTemplate,
    build: {
      newCode: newCode,
      nodesFor: nodesFor,
      makeBuild: makeBuild,
      view: buildView
    }
  };
})();
