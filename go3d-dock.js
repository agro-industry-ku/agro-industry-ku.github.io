/* Green Office 3D — Dynamic Dock Controller (Auto-Hide + Free Drag + Persistent Position) */
(function () {
  window.toggleDynDockPin = function (ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    var wrap = document.getElementById('dynDockWrap');
    if (wrap) wrap.classList.toggle('pinned');
    if (typeof window.sfxClick === 'function') window.sfxClick();
  };

  window.toggleDynDockMenu = function (key, ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    var wrap = document.getElementById('dynDockWrap');
    var targetPop = document.getElementById('ddPop' + key);
    var targetTab = document.getElementById('ddTab' + key);
    var wasOpen = targetPop && targetPop.classList.contains('open');
    document.querySelectorAll('#dynDockWrap .dd-pop').forEach(function (p) { p.classList.remove('open'); });
    document.querySelectorAll('#dynDockWrap .dd-tab').forEach(function (t) { t.classList.remove('open'); });
    if (!wasOpen && targetPop) {
      targetPop.classList.add('open');
      if (targetTab) targetTab.classList.add('open');
      if (wrap) wrap.classList.add('revealed');
    } else if (wrap) {
      wrap.classList.remove('revealed');
    }
    if (typeof window.sfxClick === 'function') window.sfxClick();
  };

  document.addEventListener('pointerdown', function (e) {
    var wrap = document.getElementById('dynDockWrap');
    if (wrap && !wrap.contains(e.target)) {
      wrap.classList.remove('revealed');
      wrap.querySelectorAll('.dd-pop.open,.dd-tab.open').forEach(function (el) { el.classList.remove('open'); });
    }
  });

  function initDynDockDrag() {
    var wrap = document.getElementById('dynDockWrap');
    var h1 = document.getElementById('ddHandlePill');
    var h2 = document.getElementById('ddDragGrip');
    if (!wrap) return;
    var DOCK_POS_KEY = 'green_office_3d_dock_pos_v1';
    try {
      var sv = JSON.parse(localStorage.getItem(DOCK_POS_KEY) || 'null');
      if (sv && typeof sv.left === 'number' && typeof sv.top === 'number') {
        wrap.classList.add('custom-pos');
        wrap.style.left = Math.max(8, Math.min(window.innerWidth - 120, sv.left)) + 'px';
        wrap.style.top = Math.max(52, Math.min(window.innerHeight - 48, sv.top)) + 'px';
      }
    } catch (e) {}

    function bindDrag(el) {
      if (!el) return;
      var dragging = false, moved = false, ox = 0, oy = 0, sx = 0, sy = 0;
      el.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        var rect = wrap.getBoundingClientRect();
        dragging = true; moved = false;
        sx = e.clientX; sy = e.clientY;
        ox = e.clientX - rect.left; oy = e.clientY - rect.top;
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) < 5) return;
        moved = true;
        wrap.classList.add('custom-pos');
        var nx = Math.max(6, Math.min(window.innerWidth - wrap.offsetWidth - 6, e.clientX - ox));
        var ny = Math.max(48, Math.min(window.innerHeight - wrap.offsetHeight - 6, e.clientY - oy));
        wrap.style.left = nx + 'px';
        wrap.style.top = ny + 'px';
      });
      el.addEventListener('pointerup', function () {
        if (!dragging) return;
        dragging = false;
        if (moved) {
          try {
            localStorage.setItem(DOCK_POS_KEY, JSON.stringify({
              left: parseFloat(wrap.style.left) || 0,
              top: parseFloat(wrap.style.top) || 0
            }));
          } catch (e) {}
        } else if (el === h1) {
          wrap.classList.toggle('revealed');
        }
      });
      el.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        wrap.classList.remove('custom-pos');
        wrap.style.left = ''; wrap.style.top = '';
        try { localStorage.removeItem(DOCK_POS_KEY); } catch (er) {}
        if (typeof window.sfxClick === 'function') window.sfxClick();
      });
    }
    bindDrag(h1);
    bindDrag(h2);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initDynDockDrag);
  else initDynDockDrag();
})();
