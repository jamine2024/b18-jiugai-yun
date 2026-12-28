(function () {
  'use strict';

  var B18 = window.B18 = window.B18 || {};

  B18.version = '1.0.0';
  B18.STORAGE_KEY = 'b18' + '.demo' + '.v1';

  // 六个屏与进度阶段的固定顺序。屏 id 同时是路由 #/<id>。
  B18.SCREEN_LIST = [
    { id: 'knowledge',   step: 'inquiry',     label: '咨询',     title: '旧改知识问答' },
    { id: 'design',      step: 'design',      label: '配色',     title: '两版配色' },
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

  B18.SCHEMES = {
    cream: { id: 'cream', name: '米白', en: 'CREAM', desc: '暖调米白，柔和提亮，保留木地板的温度感。', img: 'assets/img/room-cream.webp' },
    grey:  { id: 'grey',  name: '浅灰', en: 'GREY',  desc: '低饱和浅灰，安静克制，现代感更强。', img: 'assets/img/room-grey.webp' }
  };

  B18.DEFAULT_STATE = {
    version: 1,
    step: 'inquiry',
    scheme: null,
    appointment: null,
    onsiteConfirmed: false,
    progress: [],
    updatedAt: 0
  };

  // 各屏模块把自己挂到这里：B18.screens.knowledge = { id, render(root, api) }。
  B18.screens = B18.screens || {};
})();
