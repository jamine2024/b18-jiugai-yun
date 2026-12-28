(function () {
  'use strict';

  var B18 = window.B18;

  // 12 个固定问答，分 3 组。答案只引用组委会模拟资料或本演示的扩展规则；
  // 不接大模型，不做自由输入。
  var GROUPS = [
    {
      id: 'cost',
      name: '费用与暂估',
      hint: '960 / 1,080 怎么来的，哪些项目还不能计价',
      items: [
        {
          q: '墙面涂刷 960 元怎么来的？',
          tag: '依据：组委会模拟资料',
          body: '这个客厅的净墙面是 <strong>32 平方米</strong>，基础涂刷每平方米 <strong>30 元</strong>：<br><span class="qa-formula">32 × 30 = 960 元</span><br>它只是上门核查前的<strong>官方样例暂估</strong>，不是最终报价。',
          source: '组委会模拟资料 · 墙面涂刷：32 平方米 × 30 元/平方米，净面积'
        },
        {
          q: '为什么核查后是 1,080 元？',
          tag: '依据：组委会模拟资料',
          body: '现场确认新增<strong>基层局部修补 3 平方米</strong>，每平方米 <strong>40 元</strong>，属于额外工序：<br><span class="qa-formula">3 × 40 = 120 元　·　960 + 120 = 1,080 元</span><br>价格由现场记录更新，不靠预估硬猜。',
          source: '组委会模拟资料 · 基层局部修补：3 平方米 × 40 元，额外工序'
        },
        {
          q: '窗边起皮为什么没算钱？',
          tag: '依据：组委会模拟资料',
          body: '窗边起皮的范围要上门后才看得到，现在只列为<strong>待检查项</strong>：不估价、不写 0 元，也不写成免费。',
          source: '组委会模拟资料 · 窗边起皮：范围待查看'
        },
        {
          q: '这是最终报价吗？',
          tag: '依据：组委会模拟资料',
          body: '<strong>不是。</strong>窗边起皮范围、木地板保护费、可施工日期仍待确认，核查后更新；不承诺按暂估价结算。',
          source: '组委会模拟资料 · 待检查项：窗边起皮 / 木地板 / 期望完工'
        }
      ]
    },
    {
      id: 'craft',
      name: '工艺与保护',
      hint: '木地板、工期、颜色与扩展项目怎么处理',
      items: [
        {
          q: '木地板保留要多少钱？',
          tag: '依据：组委会模拟资料',
          body: '木地板按<strong>原样保留</strong>处理，保护费用需要现场核查后确认。现在的暂估单里不包含这一项。',
          source: '组委会模拟资料 · 木地板：原样保留，保护费用待核'
        },
        {
          q: '周五前能完工吗？',
          tag: '依据：组委会模拟资料',
          body: '“周五前”只是业主的<strong>期望完工时间</strong>，目前未确认。可施工日期同样列为待检查项，现场核查后再排期。',
          source: '组委会模拟资料 · 期望完工：周五前，未确认'
        },
        {
          q: '其他颜色收费吗？',
          tag: '依据：演示规则',
          body: '选色只影响<strong>配色示意与方案记录</strong>，不改变官方样例的工程量与价格。16 色里只有米白、浅灰是官方样例；其余 14 色是<strong>演示色卡</strong>，仅作示意，不代表真实涂料色号，也不作为收费依据。',
          source: '演示规则 · 配色库：官方 2 色 + 演示 14 色；预置示意，非实拍'
        },
        {
          q: '扩展项目怎么计价？',
          tag: '依据：演示规则',
          body: '从项目库加入的扩展项，默认<strong>单价为空 = 待核价</strong>，不计入任何合计。填写数量和<strong>演示单价</strong>后，才进入「扩展项（演示填写）」小计；它<strong>不会改变</strong>官方样例的 960 / 1,080，也不是企业报价。',
          source: '演示规则 · 项目库：25 项演示目录，单价由填写者输入，非组委会数据'
        }
      ]
    },
    {
      id: 'flow',
      name: '流程与预约',
      hint: '预约、现场确认、采购与方案模板',
      items: [
        {
          q: '预约现场核查要填什么？',
          tag: '依据：演示规则',
          body: '填写<strong>上门日期、时段、地址、联系人</strong>，备注选填。演示预约只保存在本机浏览器里，不会真实上门，也不会产生订单或付款。',
          source: '演示规则 · 预约表单：日期 / 时段 / 地址 / 联系人 / 备注'
        },
        {
          q: '现场核查确认什么？',
          tag: '依据：组委会模拟资料',
          body: '官方样例确认一项现场新增：<strong>基层局部修补 3 平方米 × 40 元 = 120 元</strong>；窗边起皮整体范围、木地板保护与可施工日期仍待确认。切换到扩展模板时，不会自动加入这条官方修补。',
          source: '组委会模拟资料 · 阶段 2：基层局部修补 3 平方米 × 40 元；其余 3 项仍待核'
        },
        {
          q: '采购清单怎么来？',
          tag: '依据：演示规则',
          body: '采购清单只由<strong>已确认或已定价</strong>的报价项推导，默认状态「未采购」。规格与用量以现场核算为准；不编规格、品牌和单价。全部待核价时，清单为空并提示“暂无可推导的采购项”。',
          source: '演示规则 · 采购推导：官方样例 2 行；扩展项按 materialName 推导'
        },
        {
          q: '切换方案模板会怎样？',
          tag: '依据：演示规则',
          body: '官方样例保留组委会 7 条记录并锁定 960 / 1,080。另有 4 个扩展模板（卧室、厨房、卫生间干区、出租房整屋）和 1 个空白方案：只带入<strong>项目范围 + 示例数量</strong>，单价为空待填，页面固定提示「非组委会数据」。可随时恢复官方样例。',
          source: '演示规则 · 模板库：1 个官方样例 + 4 个扩展模板 + 1 个空白方案'
        }
      ]
    }
  ];

  function flatten() {
    var list = [];
    GROUPS.forEach(function (g, gi) {
      g.items.forEach(function (item, ii) {
        list.push({ group: gi, indexInGroup: ii, flat: list.length, item: item, groupName: g.name });
      });
    });
    return list;
  }

  function render(root, api) {
    var ui = api.ui;
    var esc = ui.esc;
    var all = flatten();

    var groupTabs = GROUPS.map(function (g, i) {
      return '<button class="qa-group' + (i === 0 ? ' is-active' : '') + '" type="button" role="tab"' +
        ' id="qa-group-' + i + '" aria-selected="' + (i === 0 ? 'true' : 'false') + '"' +
        ' aria-controls="qa-list" data-group="' + i + '" tabindex="' + (i === 0 ? '0' : '-1') + '">' +
        esc(g.name) +
      '</button>';
    }).join('');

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
              '<button class="b18-btn b18-btn-ghost" type="button" data-open-templates>看看方案模板</button>' +
            '</div>' +
            '<ul class="know-promises" aria-label="报价口径">' +
              '<li>未检查的项目不写 0 元</li>' +
              '<li>暂估不等于最终价</li>' +
              '<li>官方样例与扩展演示分开</li>' +
            '</ul>' +
          '</div>' +

          '<aside class="know-case b18-card b18-card--brand" aria-label="本案例摘要">' +
            '<div class="case-top">' +
              '<span class="case-tag">本案例 · 官方样例</span>' +
              '<span class="case-window" aria-hidden="true"><i></i><i></i><i></i></span>' +
            '</div>' +
            '<h2 class="case-title">保留木地板的客厅</h2>' +
            '<dl class="case-list">' +
              '<div><dt>净墙面</dt><dd>32 平方米</dd></div>' +
              '<div><dt>官方配色</dt><dd>2 种 · 米白 / 浅灰</dd></div>' +
              '<div><dt>窗边起皮</dt><dd>范围待查看</dd></div>' +
              '<div><dt>木地板</dt><dd>原样保留</dd></div>' +
              '<div><dt>期望完工</dt><dd>周五前 · 未确认</dd></div>' +
            '</dl>' +
            '<div class="case-price">' +
              '<div><span>核查前暂估</span><small>不含 3 项待核查费用</small></div>' +
              '<strong class="b18-num">¥960</strong>' +
            '</div>' +
            '<p class="case-source">墙面涂刷 30 元/平方米 · 组委会模拟数据</p>' +
            '<p class="case-extra">16 色配色库 · 25 项项目库 · 6 个方案模板 <span>演示</span></p>' +
          '</aside>' +
        '</section>' +

        '<section class="know-qa b18-card" aria-labelledby="qa-title">' +
          '<div class="qa-head">' +
            '<div>' +
              '<p class="eyebrow">旧改知识问答</p>' +
              '<h2 class="qa-title" id="qa-title">先把钱花在哪，问清楚。</h2>' +
              '<p class="b18-hint">12 个固定问题，分三组；答案只引用模拟资料或演示规则，点选查看口径。</p>' +
            '</div>' +
            '<span class="b18-badge b18-badge-info">规则问答 · 演示</span>' +
          '</div>' +
          '<div class="qa-groups" role="tablist" aria-label="知识问答分组">' + groupTabs + '</div>' +
          '<div class="qa-layout">' +
            '<div class="qa-list" id="qa-list" role="tablist" aria-label="旧改知识问题" aria-orientation="vertical"></div>' +
            '<div class="qa-answer" id="qa-answer" role="tabpanel" tabindex="0" aria-live="polite">' +
              '<div class="qa-answer-top">' +
                '<span class="qa-answer-kicker" id="qa-kicker"></span>' +
                '<span class="qa-answer-tag" id="qa-answer-tag"></span>' +
              '</div>' +
              '<h3 class="qa-answer-title" id="qa-answer-title"></h3>' +
              '<div class="qa-answer-body" id="qa-answer-body"></div>' +
              '<p class="qa-answer-source" id="qa-answer-source"></p>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="know-flow" aria-labelledby="flow-title">' +
          '<div class="flow-head">' +
            '<p class="eyebrow">从这里往后</p>' +
            '<h2 class="b18-section-title" id="flow-title">一条 5 分钟能走完的链路</h2>' +
          '</div>' +
          '<ol class="flow-list">' +
            '<li><span class="flow-num">01</span><div><strong>配色工作室</strong><small>16 色色卡 · 可同时对比 3 色</small></div></li>' +
            '<li><span class="flow-num">02</span><div><strong>暂估与待查</strong><small>32㎡ × 30 元 = ¥960</small></div></li>' +
            '<li><span class="flow-num">03</span><div><strong>预约现场核查</strong><small>待检查项不写 0 元</small></div></li>' +
            '<li><span class="flow-num">04</span><div><strong>现场记录更新</strong><small>新增 3㎡ × 40 元 → ¥1,080</small></div></li>' +
          '</ol>' +
        '</section>' +

      '</div>';

    var groupButtons = Array.prototype.slice.call(root.querySelectorAll('.qa-group'));
    var listEl = root.querySelector('#qa-list');
    var answer = root.querySelector('#qa-answer');
    var kicker = root.querySelector('#qa-kicker');
    var tag = root.querySelector('#qa-answer-tag');
    var title = root.querySelector('#qa-answer-title');
    var body = root.querySelector('#qa-answer-body');
    var source = root.querySelector('#qa-answer-source');
    var currentGroup = 0;
    var currentFlat = 0;

    function entriesInGroup(group) {
      return all.filter(function (x) { return x.group === group; });
    }

    function showAnswer(flatIndex) {
      var entry = all[flatIndex];
      if (!entry) return;
      currentFlat = flatIndex;
      var item = entry.item;
      kicker.textContent = '第 ' + (entry.group + 1) + ' 组 · 问题 ' + String(flatIndex + 1).padStart(2, '0') + ' / ' + String(all.length).padStart(2, '0');
      tag.textContent = item.tag;
      tag.classList.toggle('is-demo', /演示规则/.test(item.tag));
      title.textContent = item.q;
      body.innerHTML = item.body;
      source.textContent = item.source;
      answer.setAttribute('aria-labelledby', 'qa-tab-' + flatIndex);
      Array.prototype.forEach.call(listEl.querySelectorAll('.qa-q'), function (btn, i) {
        var active = btn.getAttribute('data-q') === String(flatIndex);
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.setAttribute('tabindex', active ? '0' : '-1');
      });
    }

    function paintGroup(group, selectFlatIndex, shouldFocus) {
      currentGroup = group;
      var entries = entriesInGroup(group);
      groupButtons.forEach(function (b, i) {
        var on = i === group;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.setAttribute('tabindex', on ? '0' : '-1');
      });
      listEl.innerHTML = entries.map(function (entry) {
        var item = entry.item;
        var active = entry.flat === selectFlatIndex;
        return '<button class="qa-q' + (active ? ' is-active' : '') + '" type="button" role="tab"' +
          ' id="qa-tab-' + entry.flat + '" aria-selected="' + (active ? 'true' : 'false') + '"' +
          ' aria-controls="qa-answer" tabindex="' + (active ? '0' : '-1') + '" data-q="' + entry.flat + '" data-group-index="' + entry.indexInGroup + '">' +
          '<span class="qa-q-num">' + String(entry.flat + 1).padStart(2, '0') + '</span>' +
          '<span class="qa-q-text">' + esc(item.q) + '</span>' +
          '<span class="qa-q-arrow" aria-hidden="true">→</span>' +
          '</button>';
      }).join('');
      if (selectFlatIndex == null || !entries.some(function (e) { return e.flat === selectFlatIndex; })) {
        selectFlatIndex = entries[0].flat;
      }
      showAnswer(selectFlatIndex);
      if (shouldFocus) {
        var activeBtn = listEl.querySelector('.qa-q.is-active');
        if (activeBtn) activeBtn.focus();
      }
    }

    groupButtons.forEach(function (btn, i) {
      btn.addEventListener('click', function () {
        var entries = entriesInGroup(i);
        paintGroup(i, entries[0].flat, false);
      });
    });

    listEl.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.qa-q') : null;
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-q'));
      showAnswer(idx);
      btn.focus();
    });

    listEl.addEventListener('keydown', function (e) {
      var entries = entriesInGroup(currentGroup);
      var pos = entries.findIndex(function (x) { return x.flat === currentFlat; });
      var next = null;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = pos + 1;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = pos - 1;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = entries.length - 1;
      if (next === null) return;
      e.preventDefault();
      next = (next + entries.length) % entries.length;
      paintGroup(currentGroup, entries[next].flat, true);
    });

    var groupWrap = root.querySelector('.qa-groups');
    groupWrap.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      var next = currentGroup + ((e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1);
      next = (next + GROUPS.length) % GROUPS.length;
      paintGroup(next, entriesInGroup(next)[0].flat, false);
      groupButtons[next].focus();
    });

    paintGroup(0, 0, false);

    Array.prototype.slice.call(root.querySelectorAll('[data-go]')).forEach(function (btn) {
      btn.addEventListener('click', function () { api.go(btn.getAttribute('data-go')); });
    });

    var templateBtn = root.querySelector('[data-open-templates]');
    if (templateBtn) {
      templateBtn.addEventListener('click', function () {
        if (B18.workspace && typeof B18.workspace.open === 'function') B18.workspace.open('templates');
      });
    }
  }

  B18.screens.knowledge = { id: 'knowledge', render: render };
})();
