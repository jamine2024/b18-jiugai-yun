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
      { id: 'paint', source: 'official', locked: true, categoryId: 'walls', materialName: '墙面涂料', stage: 1, item: '墙面涂刷', name: '墙面涂刷', qty: 32, unit: '平方米', price: 30, amount: 960, status: 'estimated', note: '净面积', tags: ['官方样例'] },
      { id: 'edge', source: 'official', locked: true, categoryId: 'walls', materialName: '窗边修补材料', stage: 1, item: '窗边起皮', name: '窗边起皮', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '范围待查看', tags: ['官方样例'] },
      { id: 'floor', source: 'official', locked: true, categoryId: 'floor', materialName: '成品保护材料', stage: 1, item: '木地板保护', name: '木地板保护', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '原样保留，保护费用待核', tags: ['官方样例'] },
      { id: 'date', source: 'official', locked: true, categoryId: 'official', materialName: '', stage: 1, item: '可施工日期', name: '可施工日期', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '周五前，未确认', tags: ['官方样例'] }
    ];
    if (state && state.onsiteConfirmed) {
      list.splice(1, 0, { id: 'repair', source: 'official', locked: true, categoryId: 'walls', materialName: '基层修补材料', stage: 2, item: '基层局部修补', name: '基层局部修补', qty: 3, unit: '平方米', price: 40, amount: 120, status: 'confirmed', note: '额外工序', tags: ['官方样例'] });
    }
    return list;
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
    return {
      officialTotal: Math.round(officialTotal * 100) / 100,
      customTotal: Math.round(customTotal * 100) / 100,
      total: Math.round((officialTotal + customTotal) * 100) / 100,
      officialPending: officialPending,
      pendingCount: pendingCount,
      hasCustom: hasCustom,
      hasPriced: hasPriced
    };
  }

  function procurement(state) {
    if (!state || !state.onsiteConfirmed) return [];
    var list = rows(state);
    var out = [];

    if (isOfficialTemplate(state)) {
      var paint = list.filter(function (r) { return r.id === 'paint'; })[0];
      var repair = list.filter(function (r) { return r.id === 'repair'; })[0];
      if (paint && paint.status !== 'pending') {
        out.push({ id: 'paint-material', material: '墙面涂料', qty: '按 32 平方米备料', source: '墙面涂刷', state: '未采购', note: '规格与用量以现场核算为准' });
      }
      if (repair && repair.status !== 'pending') {
        out.push({ id: 'repair-material', material: '基层修补材料', qty: '按 3 平方米备料', source: '基层局部修补', state: '未采购', note: '规格与用量以现场核算为准' });
      }
    }

    list.forEach(function (r) {
      if (r.source === 'official' || r.status === 'pending') return;
      out.push({
        id: 'mat-' + r.id,
        material: r.materialName || (r.name + '材料'),
        qty: '按 ' + r.qty + ' ' + (r.unit || '项') + '备料',
        source: r.name,
        state: '未采购',
        note: '规格与用量以现场核算为准'
      });
    });
    return out;
  }

  B18.quote = {
    rows: rows,
    totals: totals,
    procurement: procurement,
    isOfficialTemplate: isOfficialTemplate
  };
})();
