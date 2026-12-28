(function () {
  'use strict';

  var B18 = window.B18 = window.B18 || {};

  B18.version = '1.2.0';
  B18.STORAGE_KEY = 'b18' + '.demo' + '.v1';

  // 六个屏与进度阶段的固定顺序。屏 id 同时是路由 #/<id>。
  B18.SCREEN_LIST = [
    { id: 'knowledge',   step: 'inquiry',     label: '咨询',     title: '旧改知识问答' },
    { id: 'design',      step: 'design',      label: '配色',     title: '配色工作室' },
    { id: 'quote',       step: 'estimate',    label: '暂估',     title: '暂估单' },
    { id: 'appointment', step: 'appointment', label: '预约',     title: '预约现场核查' },
    { id: 'onsite',      step: 'onsite',      label: '现场核查', title: '现场记录' },
    { id: 'progress',    step: 'updated',     label: '更新',     title: '采购与进度' }
  ];

  B18.STEP_ORDER = ['inquiry', 'design', 'estimate', 'appointment', 'onsite', 'updated'];
  B18.STEP_LABELS = {
    inquiry: '咨询中',
    design: '已出配色',
    estimate: '已出暂估单',
    appointment: '已预约',
    onsite: '已现场核查',
    updated: '已更新报价'
  };

  // 16 色来自 catalog.js（官方 2 色 + 演示 14 色），这里保留旧的 B18.SCHEMES 接口。
  var schemes = {};
  (B18.catalog ? B18.catalog.COLORS : []).forEach(function (c) {
    schemes[c.id] = { id: c.id, name: c.name, en: c.en, desc: c.desc, img: c.img, wall: c.wall, note: c.note, family: c.family, official: c.official === true };
  });
  B18.SCHEMES = schemes;

  B18.DEFAULT_STATE = {
    version: 2,
    templateId: 'official',
    step: 'inquiry',
    scheme: null,
    compareColors: ['cream', 'grey'],
    favorites: [],
    consult: { answers: {}, at: 0 },
    learned: [],
    appointment: null,
    apptPrep: [],
    onsiteConfirmed: false,
    onsiteNote: '',
    progress: [],
    procurement: {},
    journal: [],
    customItems: [],
    officialEdits: {},
    history: [],
    updatedAt: 0
  };

  // 各屏模块把自己挂到这里：B18.screens.knowledge = { id, render(root, api) }。
  B18.screens = B18.screens || {};
})();
