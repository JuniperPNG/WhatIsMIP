/* =================================================================================================
   theory-map.js — module C16: point at a box of the theory map to see only its links
   =================================================================================================
   The learner's theory map (../98_Theory_map_13122026/) does this with its own short script; this
   file does the same inside the course, where every class of the sheet carries the prefix "ms-"
   (90_support/tools/sheet_to_course.py). Pointing at a theory, or moving to it with the keyboard,
   keeps its own lines and dims the rest: the lines of one theory share its class (ms-t-<theory>).
   Pointing at a trait, form or service box keeps that box, the theories that share its classes, and
   the lines that touch the box. Which lines touch a box is in touches(), checked by
   90_support/tests/test_widgets.js. A theory or form box jumps to its card when clicked, or with
   Enter or Space: the box carries data-href, not an SVG link, because Quarto's navigation script
   stops at an SVG link. Without this script the map still shows every line
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP;
  MIP.theoryMap = MIP.theoryMap || {};

  // ==== the arithmetic (no page code) ============================================================

  /**
   * d    the path data of one line ("M x y C ... x y"); its first two numbers are where it starts,
   *      its last two where it ends
   * box  { x, y, width, height } of a box on the map
   * A line touches the box when it starts at the middle of the box's right edge, or ends at the middle
   * of its left edge, within 2 units across and 0.6 down: the tolerance of the learner's sheet
   */
  function touches(d, box) {
    var p = (String(d).match(/-?[\d.]+/g) || []).map(Number);
    if (p.length < 4) return false;
    var middle = box.y + box.height / 2;
    var leaves = Math.abs(p[0] - (box.x + box.width)) < 2 && Math.abs(p[1] - middle) < 0.6;
    var arrives = Math.abs(p[p.length - 2] - box.x) < 2 && Math.abs(p[p.length - 1] - middle) < 0.6;
    return leaves || arrives;
  }
  MIP.theoryMap.touches = touches;

  // ==== the figure ===============================================================================

  MIP.widgets['theory-map'] = function (el) {
    var map = el.querySelector('svg');
    if (!map) throw new Error('no map in the theory-map figure');
    var lines = Array.prototype.slice.call(map.querySelectorAll('.ms-lk'));

    function each(selector, fn) { Array.prototype.forEach.call(map.querySelectorAll(selector), fn); }
    function clear() {
      map.classList.remove('ms-on-any');
      each('.ms-on', function (n) { n.classList.remove('ms-on'); });
    }

    each('.ms-nd', function (node) {
      var own = Array.prototype.filter.call(node.classList, function (c) { return c.indexOf('ms-t-') === 0; });
      var rect = node.querySelector('rect');
      var box = rect ? {
        x: +rect.getAttribute('x'), y: +rect.getAttribute('y'),
        width: +rect.getAttribute('width'), height: +rect.getAttribute('height')
      } : null;
      function light() {
        clear();
        map.classList.add('ms-on-any');
        node.classList.add('ms-on');
        if (node.getAttribute('data-theory')) {
          // a theory: its own lines and the boxes it links to share its class
          own.forEach(function (c) { each('.' + c, function (n) { n.classList.add('ms-on'); }); });
          return;
        }
        own.forEach(function (c) { each('.ms-theory.' + c, function (t) { t.classList.add('ms-on'); }); });
        if (box) lines.forEach(function (l) { if (touches(l.getAttribute('d'), box)) l.classList.add('ms-on'); });
      }
      node.addEventListener('mouseenter', light);
      node.addEventListener('mouseleave', clear);
      node.addEventListener('focus', light);
      node.addEventListener('blur', clear);
      var link = node.closest('[data-href]');
      if (link) { link.addEventListener('focus', light); link.addEventListener('blur', clear); }
    });

    // boxes that jump to a card, as a link would
    each('[data-href]', function (link) {
      function jump() { window.location.hash = link.getAttribute('data-href'); }
      link.addEventListener('click', jump);
      link.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jump(); }
      });
    });
    el.classList.add('is-live');
  };
})();
