(function () {
  'use strict';

  // v1.6 客户系统的联机接线：
  // - 静态托管（file:// / GitHub Pages）探测不到 /api/health → 本地演示模式（localStorage + 页头角色切换），行为与 v1.5 一致。
  // - 通过 node server/server.js 打开 → 联机模式：先登录；之后每次动作本地同步执行成功后，防抖 150ms 把 state 同步到服务端
  //   （POST /api/sync，服务端按会话角色复核动作并落库）；403 / 401 时 toast 并重新拉取服务端状态回滚。
  var B18 = window.B18;

  var api = { mode: 'local', user: null, id: null, _wrapped: false, _syncTimer: 0, _lastAction: '' };

  function req(method, url, body, timeoutMs) {
    return new Promise(function (resolve) {
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 6000) : null;
      var opts = { method: method, headers: {}, credentials: 'same-origin' };
      if (ctrl) opts.signal = ctrl.signal;
      if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
      fetch(url, opts).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) { return { status: r.status, json: j }; });
      }).then(function (out) {
        if (timer) clearTimeout(timer);
        resolve(out);
      }).catch(function () {
        if (timer) clearTimeout(timer);
        resolve({ status: 0, json: null });
      });
    });
  }

  function applyUser(user) {
    api.user = user;
    B18.session.mode = 'server';
    B18.session.role = user.role;
    B18.session.name = user.name || user.username;
    B18.session.username = user.username;
  }

  function loadState() {
    return req('GET', '/api/state', undefined, 6000).then(function (r) {
      if (r.status === 200 && r.json && r.json.ok) {
        api.id = r.json.id;
        B18.store.applyServer(r.json.state, r.json.undo);
        return true;
      }
      return false;
    });
  }

  function reloadState() {
    return loadState().then(function (ok) { if (ok && typeof B18.__render === 'function') B18.__render(); return ok; });
  }

  function pushSync() {
    var undoRaw = null;
    try { undoRaw = window.localStorage.getItem(B18.STORAGE_KEY + '.undo'); } catch (err) {}
    req('POST', '/api/sync', { id: api.id, action: api._lastAction, state: B18.store.get(), undo: undoRaw }, 8000).then(function (r) {
      if (r.status === 403) {
        if (B18.ui) B18.ui.toast((r.json && r.json.error) || '当前角色不能执行这个操作', 'error');
        reloadState();
      } else if (r.status === 401 || r.status === 404) {
        if (B18.ui) B18.ui.toast('会话已失效，请重新登录', 'error');
        showLogin(function () { reloadState().then(function () { if (B18.__render) B18.__render(); }); });
      } else if (r.status === 0) {
        if (B18.ui) B18.ui.toast('后端连接失败，本次修改尚未同步', 'error');
      }
    });
  }

  api.scheduleSync = function (action) {
    api._lastAction = action;
    if (api._syncTimer) clearTimeout(api._syncTimer);
    api._syncTimer = setTimeout(function () { api._syncTimer = 0; pushSync(); }, 150);
  };

  // 包一层 B18.actions：不改动任何同步调用点，动作成功后自动把最新 state 同步给服务端。
  function wrapActions() {
    if (api._wrapped) return;
    api._wrapped = true;
    Object.keys(B18.actions).forEach(function (name) {
      var orig = B18.actions[name];
      B18.actions[name] = function () {
        var res = orig.apply(null, arguments);
        if (!res || res.ok !== false) api.scheduleSync(name);
        return res;
      };
    });
  }

  function startUi(done) {
    // 页头角色条渲染当前登录用户；之后交给 app.js 正常启动（绑定全局事件 + 首屏渲染）
    done();
  }

  function showLogin(done) {
    var root = document.getElementById('screen-root');
    if (!root) { done(); return; }
    var stepper = document.getElementById('stepper');
    if (stepper) stepper.innerHTML = '';
    var roleBar = document.getElementById('role-bar');
    if (roleBar) roleBar.hidden = true;
    document.title = '登录 · 旧改云客户系统';
    root.innerHTML =
      '<section class="screen"><div class="b18-page login-page"><div class="b18-card login-card">' +
        '<p class="eyebrow">旧改云 · 客户系统</p>' +
        '<h1>登录</h1>' +
        '<p class="b18-hint">演示账号密码都是 <b>b18demo</b>：客户 customer、装修业务员 sales、工程管家 manager。员工也可以直接进 <a href="/admin.html">管理系统</a>。</p>' +
        '<form id="login-form" class="login-form">' +
          '<label class="b18-field"><span>账号</span><input class="b18-input" id="login-username" name="username" autocomplete="username" value="customer"></label>' +
          '<label class="b18-field"><span>密码</span><input class="b18-input" id="login-password" name="password" type="password" autocomplete="current-password" value="b18demo"></label>' +
          '<p class="b18-field-error" id="login-error" hidden></p>' +
          '<button class="b18-btn b18-btn-primary" type="submit" id="login-submit">登录</button>' +
        '</form>' +
        '<div class="login-demo-row">' +
          '<button type="button" class="b18-btn b18-btn-sm b18-btn-ghost" data-demo-user="customer">客户 · 王女士</button>' +
          '<button type="button" class="b18-btn b18-btn-sm b18-btn-ghost" data-demo-user="sales">装修业务员 · 李顾问</button>' +
          '<button type="button" class="b18-btn b18-btn-sm b18-btn-ghost" data-demo-user="manager">工程管家 · 张工</button>' +
        '</div>' +
        '<p class="b18-hint">静态托管（GitHub Pages）没有后端，会自动进入本地演示模式：无需登录，页头可切换角色。</p>' +
      '</div></div></section>';

    var errEl = document.getElementById('login-error');
    function fail(msg) { errEl.textContent = msg; errEl.hidden = false; }
    function doLogin(username, password) {
      errEl.hidden = true;
      req('POST', '/api/auth/login', { username: username, password: password }, 6000).then(function (r) {
        if (r.json && r.json.ok) {
          if (r.json.user.role !== 'customer') {
            // 员工账号：客户系统不提供员工操作，引导去管理系统
            root.innerHTML =
              '<section class="screen"><div class="b18-page login-page"><div class="b18-card login-card">' +
                '<p class="eyebrow">旧改云</p><h1>' + B18.ui.esc(r.json.user.name) + ' · ' + B18.ui.esc(B18.roles.label(r.json.user.role)) + '</h1>' +
                '<p class="b18-hint">员工账号请使用管理系统：预约确认 / 合同 / 工地进度 / 材料与成本。</p>' +
                '<div class="b18-actions"><a class="b18-btn b18-btn-primary" href="/admin.html">打开管理系统</a>' +
                '<button class="b18-btn b18-btn-ghost" type="button" id="login-back">换个账号</button></div>' +
              '</div></div></section>';
            var back = document.getElementById('login-back');
            if (back) back.addEventListener('click', function () { req('POST', '/api/auth/logout', {}).then(function () { showLogin(done); }); });
            return;
          }
          applyUser(r.json.user);
          loadState().then(function () { startUi(done); });
        } else {
          fail((r.json && r.json.error) || '登录失败，请确认后端已启动。');
        }
      });
    }
    document.getElementById('login-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      doLogin(document.getElementById('login-username').value, document.getElementById('login-password').value);
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-demo-user]'), function (btn) {
      btn.addEventListener('click', function () {
        document.getElementById('login-username').value = btn.getAttribute('data-demo-user');
        document.getElementById('login-password').value = 'b18demo';
        doLogin(btn.getAttribute('data-demo-user'), 'b18demo');
      });
    });
  }

  api.init = function (done) {
    api.mode = 'local';
    if (location.protocol !== 'http:' && location.protocol !== 'https:') { done(); return; }
    // 只有同源提供 /api/health 才进入联机模式；静态托管（GitHub Pages）探测失败 → 本地演示模式
    req('GET', '/api/health', undefined, 1500).then(function (h) {
      if (!h.json || !h.json.ok) { done(); return; }
      api.mode = 'server';
      B18.session.mode = 'server';
      wrapActions();
      req('GET', '/api/auth/me', undefined, 3000).then(function (me) {
        if (me.status === 200 && me.json && me.json.ok) {
          if (me.json.user.role === 'customer') {
            applyUser(me.json.user);
            loadState().then(function () { startUi(done); });
          } else {
            B18.session.role = me.json.user.role;
            B18.session.name = me.json.user.name;
            B18.session.username = me.json.user.username;
            showLogin(done);
          }
        } else {
          showLogin(done);
        }
      });
    });
  };

  api.req = req;
  B18.api = api;
})();
