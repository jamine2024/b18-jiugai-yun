(function () {
  'use strict';

  var B18 = window.B18;

  // 展示口径固定来自组委会模拟资料：
  // 墙面涂刷 32㎡ × 30 元 = 960 元；基层局部修补 3㎡ × 40 元 = 120 元；
  // 窗边起皮、木地板保护、可施工日期三项未核价，任何阶段都不按 0 元展示。
  function rows(state) {
    var list = [
      { id: 'paint', stage: 1, item: '墙面涂刷', qty: 32, unit: '平方米', price: 30, amount: 960, status: 'estimated', note: '净面积' },
      { id: 'edge', stage: 1, item: '窗边起皮', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '范围待查看' },
      { id: 'floor', stage: 1, item: '木地板保护', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '原样保留，保护费用待核' },
      { id: 'date', stage: 1, item: '可施工日期', qty: null, unit: '', price: null, amount: null, status: 'pending', note: '周五前，未确认' }
    ];
    if (state && state.onsiteConfirmed) {
      list.splice(1, 0, { id: 'repair', stage: 2, item: '基层局部修补', qty: 3, unit: '平方米', price: 40, amount: 120, status: 'confirmed', note: '额外工序' });
    }
    return list;
  }

  function totals(state) {
    var total = 0;
    var pendingCount = 0;
    rows(state).forEach(function (row) {
      if (row.status === 'pending') pendingCount += 1;
      else {
        var amount = Number(row.amount);
        if (isFinite(amount) && amount > 0) total += amount;
      }
    });
    return { total: total, pendingCount: pendingCount };
  }

  function procurement(state) {
    if (!state || !state.onsiteConfirmed) return [];
    return [
      { id: 'paint-material', material: '墙面涂料', qty: '按 32 平方米备料', source: '墙面涂刷', state: '未采购', note: '规格与用量以现场核算为准' },
      { id: 'repair-material', material: '基层修补材料', qty: '按 3 平方米备料', source: '基层局部修补', state: '未采购', note: '规格与用量以现场核算为准' }
    ];
  }

  B18.quote = { rows: rows, totals: totals, procurement: procurement };
})();
