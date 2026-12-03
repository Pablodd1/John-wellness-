/* Shared helpers for the three theme-direction previews:
   /themes/quiet.html · /themes/grid.html · /themes/night.html
   Self-contained static preview tooling — nothing here is loaded by the app itself. */
(function () {
  'use strict';

  /* ---------- deterministic illustrated face (same idea as the app's HumanAvatar) ---------- */
  var SKIN = ['#f2c9a4', '#e8b48a', '#c98d5f', '#9c6b43', '#6f4a2f'];
  var HAIR = ['#2b2118', '#4a3423', '#7a5230', '#a8763e', '#5b5b5b', '#1f1f26'];
  var SHIRT = ['#0f9d76', '#0d8a67', '#17936f', '#3f5a54', '#55716b', '#0a7256'];
  var uid = 0;

  function seedOf(name) {
    var h = 2166136261;
    for (var i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function hairPath(style) {
    switch (style) {
      case 0: return 'M18 30 Q22 8 50 8 Q78 8 82 30 Q70 20 50 20 Q30 20 18 30 Z';
      case 1: return 'M16 34 Q18 6 50 6 Q82 6 84 34 Q80 18 62 22 Q40 26 30 22 Q20 22 16 34 Z';
      case 2: return 'M15 42 Q13 4 50 4 Q87 4 85 42 Q84 24 50 24 Q16 24 15 42 Z';
      default: return 'M30 20 Q34 8 50 8 Q66 8 70 20 Q60 14 50 14 Q40 14 30 20 Z';
    }
  }

  window.txAvatar = function (name, bg) {
    var s = seedOf(name || 'member');
    var skin = SKIN[s % SKIN.length];
    var hair = HAIR[(s >> 3) % HAIR.length];
    var shirt = SHIRT[(s >> 6) % SHIRT.length];
    var eyeY = 42 + ((s >> 12) % 3);
    var mouthW = 10 + ((s >> 15) % 6);
    var id = 'txav' + (++uid);
    return '<svg viewBox="0 0 100 100" width="100%" height="100%" role="img" aria-label="Illustrated portrait of ' + name + '">' +
      '<defs><clipPath id="' + id + '"><circle cx="50" cy="50" r="50"/></clipPath></defs>' +
      '<g clip-path="url(#' + id + ')">' +
      '<rect width="100" height="100" fill="' + bg + '"/>' +
      '<path d="M50 74 C26 74 12 88 8 100 L92 100 C88 88 74 74 50 74 Z" fill="' + shirt + '"/>' +
      '<rect x="42" y="62" width="16" height="16" rx="6" fill="' + skin + '"/>' +
      '<circle cx="50" cy="44" r="24" fill="' + skin + '"/>' +
      '<circle cx="26" cy="45" r="4" fill="' + skin + '"/><circle cx="74" cy="45" r="4" fill="' + skin + '"/>' +
      '<path d="' + hairPath((s >> 9) % 4) + '" fill="' + hair + '"/>' +
      '<circle cx="41" cy="' + eyeY + '" r="2.6" fill="#22332e"/><circle cx="59" cy="' + eyeY + '" r="2.6" fill="#22332e"/>' +
      '<rect x="36" y="' + (eyeY - 7) + '" width="10" height="2.4" rx="1.2" fill="' + hair + '" opacity="0.85"/>' +
      '<rect x="54" y="' + (eyeY - 7) + '" width="10" height="2.4" rx="1.2" fill="' + hair + '" opacity="0.85"/>' +
      '<path d="M50 ' + (eyeY + 2) + ' L47 ' + (eyeY + 9) + ' L53 ' + (eyeY + 9) + '" fill="none" stroke="rgba(0,0,0,.13)" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M' + (50 - mouthW / 2) + ' ' + (eyeY + 14) + ' Q50 ' + (eyeY + 19) + ' ' + (50 + mouthW / 2) + ' ' + (eyeY + 14) + '" fill="none" stroke="#22332e" stroke-width="2" stroke-linecap="round"/>' +
      '</g></svg>';
  };

  /* ---------- chart helpers ---------- */

  /* Map a series to points inside a w×h viewBox, clamped to [lo, hi]. */
  window.txPts = function (data, w, h, pad, lo, hi) {
    var top = Array.isArray(pad) ? pad[0] : pad;
    var right = Array.isArray(pad) ? pad[1] : pad;
    var bottom = Array.isArray(pad) ? pad[2] : pad;
    var left = Array.isArray(pad) ? pad[3] : pad;
    var n = data.length;
    var min = lo === undefined ? Math.min.apply(null, data) : lo;
    var max = hi === undefined ? Math.max.apply(null, data) : hi;
    return data.map(function (v, i) {
      var x = left + (n > 1 ? i / (n - 1) : 0) * (w - left - right);
      var y = h - bottom - (v - min) / ((max - min) || 1) * (h - top - bottom);
      return [x, y];
    });
  };

  /* Catmull-Rom → cubic Bézier, for a line that reads as hand-drawn rather than jagged. */
  window.txSmooth = function (pts) {
    var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[i + 2] || p2;
      d += 'C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) +
        ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) +
        ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d;
  };

  /* ---------- avatars ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-avatar]'), function (el) {
    el.innerHTML = window.txAvatar(el.getAttribute('data-avatar'), el.getAttribute('data-avatar-bg') || '#e6f1ee');
  });

  /* ---------- direction switcher (kept out of the design itself) ---------- */
  var KEY = (document.body.getAttribute('data-theme') || '').toLowerCase();
  var LINKS = [
    ['quiet', 'Quiet', 'Editorial — warm paper, serif headlines, no cards'],
    ['grid', 'Grid', 'Swiss — strict lattice, monospaced numbers, one signal color'],
    ['night', 'Night', 'Premium dark — soft glow, bento panels, one gold accent']
  ];
  var style = document.createElement('style');
  style.textContent =
    '.tx-switch{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:2px;padding:4px 4px 4px 14px;border-radius:999px;' +
    'background:rgba(18,19,22,.9);border:1px solid rgba(255,255,255,.14);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);' +
    'box-shadow:0 12px 32px rgba(0,0,0,.28);font:500 13px/1 Inter,system-ui,-apple-system,sans-serif;white-space:nowrap}' +
    '.tx-switch span{color:rgba(255,255,255,.45);font-size:11px;letter-spacing:.12em;text-transform:uppercase;margin-right:8px}' +
    '.tx-switch a{color:rgba(255,255,255,.64);text-decoration:none;padding:9px 16px;border-radius:999px;transition:background .15s,color .15s}' +
    '.tx-switch a:hover{color:#fff}.tx-switch a.on{background:rgba(255,255,255,.15);color:#fff}' +
    '.tx-switch a:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
    '@media (max-width:520px){.tx-switch span{display:none}.tx-switch{padding-left:4px}}';
  document.head.appendChild(style);

  var nav = document.createElement('nav');
  nav.className = 'tx-switch';
  nav.setAttribute('aria-label', 'Theme directions');
  nav.innerHTML = '<span>Direction</span>' + LINKS.map(function (l) {
    var on = l[0] === KEY;
    return '<a href="/themes/' + l[0] + '.html"' + (on ? ' class="on" aria-current="page"' : '') + ' title="' + l[2] + '">' + l[1] + '</a>';
  }).join('');
  document.body.appendChild(nav);
})();
