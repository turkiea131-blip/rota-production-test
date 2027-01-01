(function () {
  var q = matchMedia('(prefers-color-scheme: dark)'), mem = {};
  function get(k, d) { try { return localStorage.getItem('rota-live-' + k) || d; } catch (e) { return mem[k] || d; } }
  // القيم الممررة تفيد حين يمنع المتصفح التخزين المحلي
  window.applyTheme = function (t, size) {
    if (typeof t === 'string') { mem.theme = t; if (size) mem.size = size; }
    t = get('theme', 'auto'); var d = t === 'dark' || (t === 'auto' && q.matches), r = document.documentElement; r.dataset.theme = d ? 'dark' : 'light'; r.dataset.size = get('size', 'm');
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = d ? '#071120' : '#e8eef4'; return t;
  };
  applyTheme(); q.addEventListener('change', function () { applyTheme(); });
})();
