(function () {
  'use strict';

  var B18 = window.B18;
  var ids = B18.SCREEN_LIST.map(function (s) { return s.id; });

  function parse() {
    var raw = String(location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return ids.indexOf(raw) >= 0 ? raw : null;
  }

  function go(id) {
    if (ids.indexOf(id) < 0) id = 'knowledge';
    var target = '#/' + id;
    if (location.hash === target) {
      if (typeof B18.__onRouteSame === 'function') B18.__onRouteSame();
      return;
    }
    location.hash = target;
  }

  function current() {
    return parse() || 'knowledge';
  }

  B18.go = go;
  B18.router = { parse: parse, current: current, ids: ids };
})();
