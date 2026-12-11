/* =================================================================================================
   svgkit.js — small drawing and control helpers shared by every interactive figure
   =================================================================================================
   No library: plain DOM and SVG. Figures are drawn at the real pixel width of their column and
   redrawn when that width changes, so text stays readable on a phone.
   ================================================================================================= */
(function () {
  'use strict';
  var MIP = window.MIP = window.MIP || {};
  var NS = 'http://www.w3.org/2000/svg';

  // ==== elements =================================================================================

  function setAttrs(e, attrs) {
    if (!attrs) return;
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') e.setAttribute('class', v);
      else e.setAttribute(k, v === true ? '' : v);
    });
  }
  function svgEl(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    setAttrs(e, attrs);
    if (text !== undefined && text !== null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function htmlEl(tag, attrs, parent, text) {
    var e = document.createElement(tag);
    setAttrs(e, attrs);
    if (text !== undefined && text !== null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  // ==== numbers ==================================================================================

  function scale(d0, d1, r0, r1) {
    var f = function (v) { return r0 + (v - d0) * (r1 - r0) / (d1 - d0); };
    f.invert = function (px) { return d0 + (px - r0) * (d1 - d0) / (r1 - r0); };
    return f;
  }
  function fmt(v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return 'none';
    var d = digits === undefined ? 2 : digits;
    var s = v.toFixed(d);
    if (d > 0) s = s.replace(/\.?0+$/, '');
    if (s === '-0') s = '0';
    return s.replace('-', '−');
  }
  function big(v) {
    if (!isFinite(v)) return 'more than can be written here';
    if (v < 1e6) return Math.round(v).toLocaleString('en-AU');
    var exp = Math.floor(Math.log10(v));
    var mant = v / Math.pow(10, exp);
    return mant.toFixed(1) + ' × 10^' + exp;
  }
  function ticks(lo, hi, target) {
    var span = hi - lo;
    var raw = span / Math.max(1, target || 6);
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    var out = [];
    for (var v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
    return out;
  }

  // ==== colours (read once from the stylesheet, with fallbacks) ==================================

  var col = null;
  function colours() {
    if (col) return col;
    var cs = window.getComputedStyle(document.documentElement);
    function get(name, fallback) { var v = cs.getPropertyValue(name).trim(); return v || fallback; }
    col = {
      paper: get('--mip-paper', '#f6f7f4'), surface: get('--mip-surface', '#fcfcfb'),
      ink: get('--mip-ink', '#17231d'), ink2: get('--mip-ink-2', '#4b554f'), muted: get('--mip-muted', '#68716b'),
      rule: get('--mip-rule', '#dfe3dc'), axis: get('--mip-axis', '#c3c7c0'),
      forest: get('--mip-forest', '#1f6b4a'), forestWash: get('--mip-forest-wash', '#e3efe7'),
      // figure colours, all from viridis, each with one fixed meaning on every page
      region: get('--mip-region', '#22a884'), regionWash: get('--mip-region-wash', 'rgba(34,168,132,0.16)'),
      goal: get('--mip-goal', '#414487'), whole: get('--mip-whole', '#bddf26'),
      wholeWash: get('--mip-whole-wash', 'rgba(189,223,38,0.3)')
    };
    return col;
  }

  // ==== a plot area with axes ===================================================================

  /**
   * Make (or reuse) an SVG inside `stage`, sized to the column, with x and y scales and light axes.
   * opts: { x: [lo, hi], y: [lo, hi], aspect, maxHeight, margin, xLabel, yLabel, xTicks, yTicks,
   *         grid: true|false, square: true|false }
   */
  function plot(stage, opts) {
    var C = colours();
    var m = Object.assign({ top: 14, right: 16, bottom: 44, left: 48 }, opts.margin || {});
    var W = Math.max(260, Math.floor(stage.clientWidth || 600));
    var innerW = W - m.left - m.right;
    var innerH;
    if (opts.square) {
      innerH = innerW * (opts.y[1] - opts.y[0]) / (opts.x[1] - opts.x[0]);
    } else {
      innerH = innerW * (opts.aspect || 0.62);
    }
    if (opts.maxHeight && innerH > opts.maxHeight) {
      innerH = opts.maxHeight;
      if (opts.square) innerW = innerH * (opts.x[1] - opts.x[0]) / (opts.y[1] - opts.y[0]);
    }
    var H = Math.round(innerH + m.top + m.bottom);
    var svg = stage.querySelector('svg');
    if (!svg) svg = svgEl('svg', { role: 'img' }, stage);
    clear(svg);
    setAttrs(svg, { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H });
    if (opts.label) svg.setAttribute('aria-label', opts.label);
    var sx = scale(opts.x[0], opts.x[1], m.left, m.left + innerW);
    var sy = scale(opts.y[0], opts.y[1], m.top + innerH, m.top);
    var g = svgEl('g', null, svg);
    var xt = opts.xTicks || ticks(opts.x[0], opts.x[1], Math.max(3, Math.round(innerW / 70)));
    var yt = opts.yTicks || ticks(opts.y[0], opts.y[1], Math.max(3, Math.round(innerH / 50)));
    if (opts.grid !== false) {
      xt.forEach(function (v) {
        svgEl('line', { x1: sx(v), x2: sx(v), y1: sy(opts.y[0]), y2: sy(opts.y[1]), stroke: C.rule, 'stroke-width': 1 }, g);
      });
      yt.forEach(function (v) {
        svgEl('line', { x1: sx(opts.x[0]), x2: sx(opts.x[1]), y1: sy(v), y2: sy(v), stroke: C.rule, 'stroke-width': 1 }, g);
      });
    }
    svgEl('line', { x1: sx(opts.x[0]), x2: sx(opts.x[1]), y1: sy(opts.y[0]), y2: sy(opts.y[0]), stroke: C.axis, 'stroke-width': 1 }, g);
    svgEl('line', { x1: sx(opts.x[0]), x2: sx(opts.x[0]), y1: sy(opts.y[0]), y2: sy(opts.y[1]), stroke: C.axis, 'stroke-width': 1 }, g);
    var tf = opts.tickFormat || function (v) { return fmt(v, 2); };
    xt.forEach(function (v) {
      svgEl('text', { x: sx(v), y: sy(opts.y[0]) + 16, 'text-anchor': 'middle', 'font-size': 12, fill: C.muted, style: 'font-variant-numeric: tabular-nums' }, g, (opts.xTickFormat || tf)(v));
    });
    yt.forEach(function (v) {
      svgEl('text', { x: sx(opts.x[0]) - 8, y: sy(v) + 4, 'text-anchor': 'end', 'font-size': 12, fill: C.muted, style: 'font-variant-numeric: tabular-nums' }, g, (opts.yTickFormat || tf)(v));
    });
    if (opts.xLabel) {
      svgEl('text', { x: m.left + innerW / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': 13, fill: C.ink2 }, g, opts.xLabel);
    }
    if (opts.yLabel) {
      svgEl('text', { x: 13, y: m.top + innerH / 2, 'text-anchor': 'middle', 'font-size': 13, fill: C.ink2, transform: 'rotate(-90 13 ' + (m.top + innerH / 2) + ')' }, g, opts.yLabel);
    }
    return { svg: svg, g: g, sx: sx, sy: sy, W: W, H: H, m: m, innerW: innerW, innerH: innerH };
  }

  /** A text label with a surface-coloured halo so it stays readable over lines. */
  function label(parent, x, y, text, attrs) {
    var C = colours();
    var base = Object.assign({ x: x, y: y, 'font-size': 12.5, fill: C.ink }, attrs || {});
    svgEl('text', Object.assign({}, base, { stroke: C.surface, 'stroke-width': 4, 'stroke-linejoin': 'round', fill: C.surface, 'aria-hidden': 'true' }), parent, text);
    return svgEl('text', base, parent, text);
  }

  /**
   * Which of several candidate boxes to use: the first that lies inside `frame` and keeps `pad`
   * pixels away from every obstacle. Boxes are {x, y, width, height}. When none is clear, the one
   * inside the frame that covers the least of the obstacles; the first if none is inside. A label
   * is never dropped.
   */
  function firstClear(candidates, obstacles, frame, pad) {
    var p = pad || 0;
    function touches(a, b) {
      return a.x < b.x + b.width + p && b.x < a.x + a.width + p && a.y < b.y + b.height + p && b.y < a.y + a.height + p;
    }
    function inside(a) {
      return !frame || (a.x >= frame.x && a.y >= frame.y && a.x + a.width <= frame.x + frame.width && a.y + a.height <= frame.y + frame.height);
    }
    function covered(a) {
      return obstacles.reduce(function (sum, o) {
        var w = Math.min(a.x + a.width, o.x + o.width) - Math.max(a.x, o.x);
        var h = Math.min(a.y + a.height, o.y + o.height) - Math.max(a.y, o.y);
        return sum + (w > 0 && h > 0 ? w * h : 0);
      }, 0);
    }
    for (var i = 0; i < candidates.length; i += 1) {
      var c = candidates[i];
      if (inside(c) && !obstacles.some(function (o) { return touches(c, o); })) return i;
    }
    var best = 0;
    var least = Infinity;
    candidates.forEach(function (c, j) {
      if (!inside(c)) return;
      var a = covered(c);
      if (a < least) { least = a; best = j; }
    });
    return best;
  }

  /** The box a drawn element takes up, in the picture's own units (null when it cannot be measured). */
  function box(e) {
    try { var b = e.getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; } catch (err) { return null; }
  }

  /**
   * A label (with its halo) put at the first of several spots that keeps clear of `avoid` and stays
   * inside `frame`. spots: [{x, y, anchor}], in order of preference. A figure that moves as the
   * reader drags it can bring two labels together anywhere; this keeps them from landing on each other.
   */
  function labelClear(parent, spots, text, attrs, avoid, frame) {
    var el = label(parent, spots[0].x, spots[0].y, text, attrs);
    var halo = el.previousSibling;
    function put(s) {
      [halo, el].forEach(function (t) {
        t.setAttribute('x', s.x); t.setAttribute('y', s.y); t.setAttribute('text-anchor', s.anchor || 'start');
      });
    }
    var boxes = [];
    for (var i = 0; i < spots.length; i += 1) {
      put(spots[i]);
      var b = box(el);
      if (!b) { put(spots[0]); return el; }        // not measurable (hidden): keep the first spot
      boxes.push(b);
    }
    put(spots[firstClear(boxes, avoid || [], frame, 3)]);
    return el;
  }

  /** Where the line a.(x, y) = b crosses the plotting window [0, box[0]] x [0, box[1]]. */
  function segmentInBox(a, b, box) {
    var pts = [];
    function add(x, y) {
      if (x >= -1e-9 && x <= box[0] + 1e-9 && y >= -1e-9 && y <= box[1] + 1e-9) {
        if (!pts.some(function (p) { return Math.hypot(p[0] - x, p[1] - y) < 1e-7; })) pts.push([x, y]);
      }
    }
    if (Math.abs(a[1]) > 1e-12) { add(0, b / a[1]); add(box[0], (b - a[0] * box[0]) / a[1]); }
    if (Math.abs(a[0]) > 1e-12) { add(b / a[0], 0); add((b - a[1] * box[1]) / a[0], box[1]); }
    return pts.length >= 2 ? [pts[0], pts[1]] : null;
  }

  /**
   * Draw a problem's feasible region and its constraint lines into a plot made by plot().
   * opts: { fill, labels: true|false, emphasise: [ids], lineColour, skip: [ids] }
   */
  function region(P, prob, box, opts) {
    opts = opts || {};
    var C = colours();
    var lp = MIP.lp2d;
    var g = P.g;
    var poly = lp.polygon(prob, box);
    var pts = poly.map(function (p) { return P.sx(p[0]) + ',' + P.sy(p[1]); }).join(' ');
    if (poly.length >= 3) svgEl('polygon', { points: pts, fill: opts.fill || C.regionWash, stroke: 'none' }, g);
    else if (poly.length === 2) svgEl('polyline', { points: pts, fill: 'none', stroke: C.region, 'stroke-width': 5, 'stroke-linecap': 'round', opacity: 0.45 }, g);
    else if (poly.length === 1) svgEl('circle', { cx: P.sx(poly[0][0]), cy: P.sy(poly[0][1]), r: 7, fill: C.region, opacity: 0.45 }, g);
    prob.cons.forEach(function (k) {
      if (opts.skip && opts.skip.indexOf(k.id) >= 0) return;
      var seg = segmentInBox(k.a, k.b, box);
      if (!seg) return;
      var strong = opts.emphasise && opts.emphasise.indexOf(k.id) >= 0;
      svgEl('line', {
        x1: P.sx(seg[0][0]), y1: P.sy(seg[0][1]), x2: P.sx(seg[1][0]), y2: P.sy(seg[1][1]),
        stroke: opts.lineColour || (strong ? C.ink : C.ink2), 'stroke-width': strong ? 2.5 : 1.5, 'stroke-linecap': 'round'
      }, g);
      if (opts.labels === false) return;
      var side = k.op === '>=' ? -1 : 1;
      var nx = side * k.a[0];
      var ny = -side * k.a[1];
      var nn = Math.hypot(nx, ny);
      nx /= nn; ny /= nn;
      var endPt = seg[0][0] > seg[1][0] + 1e-9 ? seg[0] : (seg[1][0] > seg[0][0] + 1e-9 ? seg[1] : (seg[0][1] > seg[1][1] ? seg[0] : seg[1]));
      var otherPt = endPt === seg[0] ? seg[1] : seg[0];
      var at = [endPt[0] + 0.09 * (otherPt[0] - endPt[0]), endPt[1] + 0.09 * (otherPt[1] - endPt[1])];
      var anchor = endPt[0] > box[0] - 1e-6 ? 'end' : 'start';
      label(g, P.sx(at[0]) + nx * 9 + (anchor === 'end' ? -2 : 2), P.sy(at[1]) + ny * 9 + (ny < -0.3 ? -2 : 5), k.label,
        { 'text-anchor': anchor, 'font-weight': strong ? 700 : 400 });
    });
    return poly;
  }

  /** Pointer position in the SVG's own units. */
  function pointIn(svg, evt) {
    var r = svg.getBoundingClientRect();
    var vb = svg.viewBox.baseVal;
    return { x: (evt.clientX - r.left) * (vb.width / r.width), y: (evt.clientY - r.top) * (vb.height / r.height) };
  }

  /**
   * Dragging on a figure. handlers.start(pt) returns true to begin a drag; then handlers.move(pt)
   * until release, then handlers.end(). The listeners sit on the SVG itself, so the figure can be
   * redrawn during a drag without losing it.
   */
  function drag(svg, handlers) {
    if (svg.__mipDrag) { svg.__mipDrag.handlers = handlers; return; }
    var state = { handlers: handlers, active: false };
    svg.__mipDrag = state;
    svg.addEventListener('pointerdown', function (evt) {
      if (state.handlers.start(pointIn(svg, evt), evt)) {
        state.active = true;
        try { svg.setPointerCapture(evt.pointerId); } catch (e) { /* older browsers */ }
        evt.preventDefault();
      }
    });
    svg.addEventListener('pointermove', function (evt) {
      if (state.active) { state.handlers.move(pointIn(svg, evt), evt); evt.preventDefault(); }
      else if (state.handlers.hover) state.handlers.hover(pointIn(svg, evt), evt);
    });
    function finish(evt) {
      if (!state.active) return;
      state.active = false;
      try { svg.releasePointerCapture(evt.pointerId); } catch (e) { /* ignore */ }
      if (state.handlers.end) state.handlers.end();
    }
    svg.addEventListener('pointerup', finish);
    svg.addEventListener('pointercancel', finish);
    svg.addEventListener('pointerleave', function (evt) { if (!state.active && state.handlers.leave) state.handlers.leave(evt); });
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /** Call cb whenever the element's width changes (and once now). */
  function onResize(el, cb) {
    var last = -1;
    var pending = false;
    function check() {
      pending = false;
      var w = Math.floor(el.clientWidth);
      if (w > 0 && w !== last) { last = w; cb(w); }
    }
    function schedule() { if (!pending) { pending = true; window.requestAnimationFrame(check); } }
    if (window.ResizeObserver) new ResizeObserver(schedule).observe(el);
    else window.addEventListener('resize', schedule);
    check();
  }

  // ==== the standard frame and controls of a figure =============================================

  function frame(el, opts) {
    opts = opts || {};
    clear(el);
    el.classList.add('is-live');
    var title = opts.title || el.getAttribute('data-title');
    if (title) htmlEl('p', { class: 'mip-w-title' }, el, title);
    if (opts.sub) htmlEl('p', { class: 'mip-w-sub' }, el, opts.sub);
    var out = {};
    out.stage = htmlEl('div', { class: 'mip-w-stage' }, el);
    out.controls = htmlEl('div', { class: 'mip-w-controls' }, el);
    out.status = htmlEl('p', { class: 'mip-w-status', role: 'status', 'aria-live': 'polite' }, el);
    return out;
  }

  function button(parent, text, onClick, opts) {
    var b = htmlEl('button', { type: 'button', class: 'mip-btn' + (opts && opts.primary ? ' is-primary' : '') }, parent, text);
    b.addEventListener('click', onClick);
    return b;
  }

  function slider(parent, o) {
    var wrap = htmlEl('label', null, parent);
    htmlEl('span', null, wrap, o.label);
    var input = htmlEl('input', { type: 'range', min: o.min, max: o.max, step: o.step || 1, value: o.value }, wrap);
    var out = htmlEl('output', null, wrap, (o.format || String)(o.value));
    input.addEventListener('input', function () {
      var v = parseFloat(input.value);
      out.textContent = (o.format || String)(v);
      o.onInput(v);
    });
    return {
      input: input,
      set: function (v) { input.value = v; out.textContent = (o.format || String)(v); }
    };
  }

  function segmented(parent, options, current, onChange, labelText) {
    var wrap = htmlEl('div', { class: 'mip-w-seg', role: 'group', 'aria-label': labelText || 'Choose' }, parent);
    var buttons = options.map(function (opt) {
      var b = htmlEl('button', { type: 'button', 'aria-pressed': opt.value === current ? 'true' : 'false' }, wrap, opt.label);
      b.addEventListener('click', function () {
        buttons.forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        onChange(opt.value);
      });
      return b;
    });
    return wrap;
  }

  function legend(parent, items) {
    var ul = htmlEl('ul', { class: 'mip-w-legend' }, parent);
    items.forEach(function (it) {
      var li = htmlEl('li', null, ul);
      var key = htmlEl('span', { class: 'mip-w-key' + (it.kind ? ' is-' + it.kind : ''), 'aria-hidden': 'true' }, li);
      if (it.kind === 'line') { key.style.color = it.color; if (it.dash) key.style.borderTopStyle = 'dashed'; }
      else { key.style.background = it.color; if (it.border) key.style.border = it.border; }
      htmlEl('span', null, li, it.label);
    });
    return ul;
  }

  /**
   * Step-by-step playback. o.step() advances one step and returns false when there is nothing left.
   * Under "reduce motion" nothing ever plays by itself; pressing Play still works because the
   * reader asked for it.
   */
  function player(o) {
    var timer = null;
    function stop() {
      if (timer !== null) { window.clearInterval(timer); timer = null; }
      if (o.onState) o.onState(false);
    }
    function start() {
      if (timer !== null) return;
      if (o.onState) o.onState(true);
      timer = window.setInterval(function () { if (o.step() === false) stop(); }, o.interval || 900);
    }
    return { start: start, stop: stop, toggle: function () { if (timer === null) start(); else stop(); }, playing: function () { return timer !== null; } };
  }

  MIP.svg = { el: svgEl, clear: clear, scale: scale, plot: plot, label: label, labelClear: labelClear, firstClear: firstClear, box: box, region: region, segmentInBox: segmentInBox, pointIn: pointIn, drag: drag, ticks: ticks, colours: colours };
  MIP.ui = { el: htmlEl, frame: frame, button: button, slider: slider, segmented: segmented, legend: legend, player: player, onResize: onResize, reducedMotion: reducedMotion, fmt: fmt, big: big };
})();
