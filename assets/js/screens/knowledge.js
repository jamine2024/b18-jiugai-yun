(function () {
  'use strict';

  var B18 = window.B18;

  // 固定问答：只引用组委会模拟资料里的 7 条记录，不接大模型、不做自由输入。
  var QUESTIONS = [
    {
      q: '墙面涂刷 960 元怎么来的？',
      body: '这个客厅的净墙面是 <strong>32 平方米</strong>，基础涂刷每平方米 <strong>30 元</strong>：<br><span class="qa-formula">32 × 30 = 960 元</span><br>它只是上门核查前的暂估，不是最终报价。',
      source: '组委会模拟资料 · 墙面涂刷：32 平方米 × 30 元/平方米，净面积'
    },
    {
      q: '窗边起皮为什么没算钱？',
      body: '窗边起皮的范围要上门后才看得到，现在只列为<strong>待检查项</strong>：不估价、不写 0 元，也不写成免费。',
      source: '组委会模拟资料 · 窗边起皮：范围待查看'
    },
    {
      q: '木地板保留要多少钱？',
      body: '木地板按<strong>原样保留</strong>处理，保护费用需要现场核查后确认。现在的暂估单里不包含这一项。',
      source: '组委会模拟资料 · 木地板：原样保留，保护费用待核'
    },
    {
      q: '周五前能完工吗？',
      body: '“周五前”只是业主的<strong>期望完工时间</strong>，目前未确认。可施工日期同样列为待检查项，现场核查后再排期。',
      source: '组委会模拟资料 · 期望完工：周五前，未确认'
    },
    {
      q: '为什么核查后会变成 1,080 元？',
      body: '现场确认新增<strong>基层局部修补 3 平方米</strong>，每平方米 <strong>40 元</strong>，属于额外工序：<br><span class="qa-formula">3 × 40 = 120 元　·　960 + 120 = 1,080 元</span><br>价格由现场记录更新，不靠预估硬猜。',
      source: '组委会模拟资料 · 基层局部修补：3 平方米 × 40 元，额外工序'
    },
    {
      q: '这是最终报价吗？',
      body: '<strong>不是。</strong>窗边起皮范围、木地板保护费、可施工日期仍待确认，核查后更新；不承诺按暂估价结算。',
      source: '组委会模拟资料 · 待检查项：窗边起皮 / 木地板 / 期望完工'
    }
  ];

  function render(root, api) {
    var ui = api.ui;
    var esc = ui.esc;

    var tabs = QUESTIONS.map(function (item, i) {
      var n = i + 1;
      return '<button class="qa-q' + (i === 0 ? ' is-active' : '') + '" type="button" role="tab"' +
        ' id="qa-tab-' + i + '" aria-selected="' + (i === 0 ? 'true' : 'false') + '"' +
        ' aria-controls="qa-answer" tabindex="' + (i === 0 ? '0' : '-1') + '" data-q="' + i + '">' +
        '<span class="qa-q-num">0' + n + '</span>' +
        '<span class="qa-q-text">' + esc(item.q) + '</span>' +
        '<span class="qa-q-arrow" aria-hidden="true">→</span>' +
        '</button>';
    }).join('');

    var first = QUESTIONS[0];

    root.innerHTML =
      '<div class="b18-page know-page">' +

        '<section class="know-hero" aria-labelledby="know-title">' +
          '<div class="know-hero-copy">' +
            '<p class="eyebrow">B18 · 旧房免拆翻新在线服务</p>' +
            '<h1 class="know-title" id="know-title">先看效果，<br><em>再谈价格。</em></h1>' +
            '<p class="know-lede">从一间保留木地板的客厅开始：选一版配色，拿到暂估单与待检查项；上门核查后，再让现场记录更新价格、采购与进度。</p>' +
            '<div class="b18-actions know-cta">' +
              '<a class="b18-btn b18-btn-primary" href="#/design">开始选配色 <span aria-hidden="true">→</span></a>' +
              '<button class="b18-btn b18-btn-ghost" type="button" data-go="quote">直接看暂估单</button>' +
            '</div>' +
            '<ul class="know-promises" aria-label="报价口径">' +
              '<li>未检查的项目不写 0 元</li>' +
              '<li>暂估不等于最终价</li>' +
              '<li>现场记录驱动更新</li>' +
            '</ul>' +
          '</div>' +

          '<aside class="know-case b18-card b18-card--brand" aria-label="本案例摘要">' +
            '<div class="case-top">' +
              '<span class="case-tag">本案例</span>' +
              '<span class="case-window" aria-hidden="true"><i></i><i></i><i></i></span>' +
            '</div>' +
            '<h2 class="case-title">保留木地板的客厅</h2>' +
            '<dl class="case-list">' +
              '<div><dt>净墙面</dt><dd>32 平方米</dd></div>' +
              '<div><dt>配色</dt><dd>2 种 · 米白 / 浅灰</dd></div>' +
              '<div><dt>窗边起皮</dt><dd>范围待查看</dd></div>' +
              '<div><dt>木地板</dt><dd>原样保留</dd></div>' +
              '<div><dt>期望完工</dt><dd>周五前 · 未确认</dd></div>' +
            '</dl>' +
            '<div class="case-price">' +
              '<div><span>核查前暂估</span><small>不含 3 项待核查费用</small></div>' +
              '<strong class="b18-num">¥960</strong>' +
            '</div>' +
            '<p class="case-source">墙面涂刷 30 元/平方米 · 组委会模拟数据</p>' +
          '</aside>' +
        '</section>' +

        '<section class="know-qa b18-card" aria-labelledby="qa-title">' +
          '<div class="qa-head">' +
            '<div>' +
              '<p class="eyebrow">旧改知识问答</p>' +
              '<h2 class="qa-title" id="qa-title">先把钱花在哪，问清楚。</h2>' +
              '<p class="b18-hint">6 个固定问题来自本案例的模拟资料，点选查看口径。</p>' +
            '</div>' +
            '<span class="b18-badge b18-badge-info">规则问答 · 演示</span>' +
          '</div>' +
          '<div class="qa-layout">' +
            '<div class="qa-list" role="tablist" aria-label="旧改知识问题" aria-orientation="vertical">' + tabs + '</div>' +
            '<div class="qa-answer" id="qa-answer" role="tabpanel" tabindex="0" aria-labelledby="qa-tab-0" aria-live="polite">' +
              '<div class="qa-answer-top">' +
                '<span class="qa-answer-kicker" id="qa-kicker">问题 01 / 06</span>' +
                '<span class="qa-answer-tag">依据：组委会模拟资料</span>' +
              '</div>' +
              '<h3 class="qa-answer-title" id="qa-answer-title">' + esc(first.q) + '</h3>' +
              '<div class="qa-answer-body" id="qa-answer-body">' + first.body + '</div>' +
              '<p class="qa-answer-source" id="qa-answer-source">' + esc(first.source) + '</p>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="know-flow" aria-labelledby="flow-title">' +
          '<div class="flow-head">' +
            '<p class="eyebrow">从这里往后</p>' +
            '<h2 class="b18-section-title" id="flow-title">一条 5 分钟能走完的链路</h2>' +
          '</div>' +
          '<ol class="flow-list">' +
            '<li><span class="flow-num">01</span><div><strong>两版配色</strong><small>米白 / 浅灰，先定效果</small></div></li>' +
            '<li><span class="flow-num">02</span><div><strong>暂估与待查</strong><small>32㎡ × 30 元 = ¥960</small></div></li>' +
            '<li><span class="flow-num">03</span><div><strong>预约现场核查</strong><small>待检查项不写 0 元</small></div></li>' +
            '<li><span class="flow-num">04</span><div><strong>现场记录更新</strong><small>新增 3㎡ × 40 元 → ¥1,080</small></div></li>' +
          '</ol>' +
        '</section>' +

      '</div>';

    var tabButtons = Array.prototype.slice.call(root.querySelectorAll('.qa-q'));
    var answer = root.querySelector('#qa-answer');
    var kicker = root.querySelector('#qa-kicker');
    var title = root.querySelector('#qa-answer-title');
    var body = root.querySelector('#qa-answer-body');
    var source = root.querySelector('#qa-answer-source');
    var current = 0;

    function select(index, shouldFocus) {
      if (index < 0) index = QUESTIONS.length - 1;
      if (index >= QUESTIONS.length) index = 0;
      current = index;
      var item = QUESTIONS[index];
      tabButtons.forEach(function (btn, i) {
        var active = i === index;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.setAttribute('tabindex', active ? '0' : '-1');
      });
      kicker.textContent = '问题 0' + (index + 1) + ' / 0' + QUESTIONS.length;
      title.textContent = item.q;
      body.innerHTML = item.body;
      source.textContent = item.source;
      answer.setAttribute('aria-labelledby', 'qa-tab-' + index);
      if (shouldFocus) tabButtons[index].focus();
    }

    tabButtons.forEach(function (btn, i) {
      btn.addEventListener('click', function () { select(i, false); });
    });

    root.querySelector('.qa-list').addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = current + 1;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = current - 1;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = QUESTIONS.length - 1;
      if (next === null) return;
      e.preventDefault();
      select(next, true);
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-go]')).forEach(function (btn) {
      btn.addEventListener('click', function () { api.go(btn.getAttribute('data-go')); });
    });
  }

  B18.screens.knowledge = { id: 'knowledge', render: render };
})();
