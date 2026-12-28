(function () {
  'use strict';

  var B18 = window.B18 = window.B18 || {};

  // v1.6：角色与权限。客户只做前端流程（咨询 → … → 预约提交）；正式预约之后由装修业务员确认预约、
  // 生成合同并乙方签字；工程管家做现场核查与施工；合同的甲方签字由客户完成。
  var ROLES = [
    { id: 'customer', name: '客户', desc: '咨询 / 范围 / 暂估 / 下单 / 预约提交 / 合同甲方签字（整屋全改才选风格配色）' },
    { id: 'sales', name: '装修业务员', desc: '确定预约 / 生成合同 / 合同乙方签字' },
    { id: 'manager', name: '工程管家', desc: '现场核查 / 采购进场 / 节点与施工项 / 进度 / 日报 / 材料 / 验收' }
  ];

  // 动作 → 允许的角色。未列出的动作（undo / resetDemo）所有角色可用。
  var ACTIONS = {
    selectScheme: ['customer'], setPrimaryColor: ['customer'], toggleCompareColor: ['customer'], toggleFavorite: ['customer'],
    selectStyle: ['customer'], applyScope: ['customer'], saveConsult: ['customer'], markLearned: ['customer'], generateEstimate: ['customer'],
    switchTemplate: ['customer'], restoreOfficialSample: ['customer'], addLibraryItem: ['customer'],
    updateItem: ['customer'], updateCustomItem: ['customer'], resetOfficialItem: ['customer'], removeCustomItem: ['customer'],
    placeOrder: ['customer'], bookAppointment: ['customer'], cancelAppointment: ['customer'], toggleApptPrep: ['customer'],
    confirmAppointment: ['sales', 'admin'], createContract: ['sales'],
    signContract: ['customer', 'sales'],
    confirmOnsite: ['manager'], setOnsiteInfo: ['manager'], setOnsiteCheck: ['manager'],
    addSiteMeasure: ['manager'], removeSiteMeasure: ['manager'], addSiteIssue: ['manager'], setSiteIssueStatus: ['manager'], removeSiteIssue: ['manager'],
    // v1.9：工程管家出具 / 撤回核查单；双方签字业主（客户系统访客）与工程管家都能填（访客只能填业主与已说明）。
    issueOnsiteReport: ['manager'], revokeOnsiteReport: ['manager'], markOnsiteChecksOk: ['manager'],
    setOnsiteSign: ['manager', 'customer'],
    orderPurchase: ['manager'], receivePurchase: ['manager'], acceptPurchase: ['manager'],
    startNode: ['manager'], finishNode: ['manager'], toggleWorkItem: ['manager'], addJournal: ['manager'],
    reportNodeProgress: ['manager'], setNodePlan: ['manager'], addDailyReport: ['manager'], removeDailyReport: ['manager'],
    addMaterialUse: ['manager'], removeMaterialUse: ['manager'], setBuildRates: ['manager'], acceptBuild: ['manager']
  };

  var ROLE_BY_ID = {};
  ROLES.forEach(function (r) { ROLE_BY_ID[r.id] = r; });

  // 会话：本地演示模式默认「客户」，可在页头切换；联机模式由登录会话写入（api.js）。
  B18.session = { role: 'customer', username: '', name: '', mode: 'local' };

  function label(role) { if (role === 'admin') return '管理员'; return ROLE_BY_ID[role] ? ROLE_BY_ID[role].name : String(role || ''); }

  function can(role, action) {
    var list = ACTIONS[action];
    if (!list) return true;
    return list.indexOf(role) >= 0;
  }

  // 越权提示里「需由谁完成」
  function need(action) {
    var list = ACTIONS[action] || [];
    return list.map(label).join(' 或 ') || '相应角色';
  }

  function currentLabel() { return label(B18.session ? B18.session.role : 'customer'); }

  function deny(action) {
    return { ok: false, error: '此操作需由「' + need(action) + '」完成（当前角色：' + currentLabel() + '）' };
  }

  B18.roles = { ROLES: ROLES, ROLE_BY_ID: ROLE_BY_ID, ACTIONS: ACTIONS, can: can, need: need, label: label, currentLabel: currentLabel, deny: deny };

  // 切换角色（本地演示模式）：只改会话，不改流程状态，也不进回退栈。
  B18.setRole = function (role) {
    if (!ROLE_BY_ID[role]) return false;
    B18.session.role = role;
    try { window.localStorage.setItem(B18.STORAGE_KEY + '.role', role); } catch (err) {}
    if (typeof B18.__render === 'function') B18.__render();
    return true;
  };

  try {
    var savedRole = window.localStorage.getItem(B18.STORAGE_KEY + '.role');
    if (savedRole && ROLE_BY_ID[savedRole]) B18.session.role = savedRole;
  } catch (err) {}
})();
