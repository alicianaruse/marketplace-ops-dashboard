/* Tiny dependency-free SVG helpers for the dashboard charts. */
(function (root) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /**
   * Line chart over weeks.
   * opts: { width, height, series:[{label,color,values:[0..1|null],target}], labels:[..], band:[fromIdx,toIdx],
   *         titles:[fn(seriesIdx, pointIdx) -> string] }
   */
  function lineChart(opts) {
    var W = opts.width || 640, H = opts.height || 250;
    var m = { l: 40, r: 16, t: 14, b: 30 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var n = opts.labels.length;
    var vals = [];
    opts.series.forEach(function (s) {
      s.values.forEach(function (v) { if (v != null) vals.push(v); });
      if (s.target != null) vals.push(s.target);
    });
    var lo = vals.length ? Math.min.apply(null, vals) : 0.5;
    var yMin = Math.max(0, Math.floor((lo - 0.02) * 10) / 10);
    if (yMin > 0.8) yMin = 0.8;
    var yMax = 1;
    function x(i) { return m.l + (n === 1 ? iw / 2 : (iw * i) / (n - 1)); }
    function y(v) { return m.t + ih - ((v - yMin) / (yMax - yMin)) * ih; }
    var out = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opts.aria || "Line chart") + '" xmlns="' + NS + '">'];
    // band for the selected weeks
    if (opts.band) {
      var bx0 = x(opts.band[0]) - (n > 1 ? iw / (n - 1) / 2 : 20), bx1 = x(opts.band[1]) + (n > 1 ? iw / (n - 1) / 2 : 20);
      bx0 = Math.max(bx0, m.l); bx1 = Math.min(bx1, m.l + iw);
      out.push('<rect x="' + bx0 + '" y="' + m.t + '" width="' + (bx1 - bx0) + '" height="' + ih + '" class="chart-band"/>');
    }
    // grid + y labels
    var step = yMax - yMin > 0.45 ? 0.2 : 0.1;
    for (var g = yMin; g <= yMax + 0.0001; g += step) {
      var gy = y(g);
      out.push('<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + gy + '" y2="' + gy + '" class="chart-grid"/>');
      out.push('<text x="' + (m.l - 8) + '" y="' + (gy + 4) + '" text-anchor="end" class="chart-axis">' + Math.round(g * 100) + "%</text>");
    }
    // x labels
    opts.labels.forEach(function (lab, i) {
      out.push('<text x="' + x(i) + '" y="' + (H - 10) + '" text-anchor="middle" class="chart-axis">' + esc(lab) + "</text>");
    });
    // targets + lines
    opts.series.forEach(function (s) {
      if (s.target != null) {
        out.push('<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(s.target) + '" y2="' + y(s.target) +
          '" stroke="' + s.color + '" stroke-dasharray="4 4" stroke-opacity=".55" stroke-width="1.2"/>');
      }
    });
    opts.series.forEach(function (s, si) {
      var d = "", pen = false;
      s.values.forEach(function (v, i) {
        if (v == null) { pen = false; return; }
        d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1) + " ";
        pen = true;
      });
      out.push('<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>');
      s.values.forEach(function (v, i) {
        if (v == null) return;
        out.push('<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="3.6" fill="#fff" stroke="' + s.color + '" stroke-width="2"><title>' +
          esc(opts.titles(si, i)) + "</title></circle>");
      });
    });
    out.push("</svg>");
    return out.join("");
  }

  /** Little line with gaps, for table cells. values: [0..1|null] */
  function sparkline(values, color, w, h) {
    w = w || 84; h = h || 24;
    var pts = [], n = values.length;
    values.forEach(function (v, i) {
      if (v == null) { pts.push(null); return; }
      var nv = Math.max(0, Math.min(1, (v - 0.3) / 0.7)); // zoom the 30-100% range so drops are visible
      pts.push([(w - 4) * (i / (n - 1)) + 2, h - 3 - (h - 6) * nv]);
    });
    var d = "", pen = false, last = null;
    pts.forEach(function (p) {
      if (!p) { pen = false; return; }
      d += (pen ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1) + " ";
      pen = true; last = p;
    });
    var dot = last ? '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.4" fill="' + color + '"/>' : "";
    return '<svg class="spark" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '" aria-hidden="true"><path d="' + d +
      '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>' + dot + "</svg>";
  }

  /** 12 small bars (0..1) with a dashed target line, for the scorecard dialog. */
  function miniBars(values, labels, target, color, aria) {
    var W = 300, H = 90, m = { l: 4, r: 4, t: 6, b: 16 };
    var n = values.length, bw = (W - m.l - m.r) / n, ih = H - m.t - m.b;
    var out = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(aria) + '" class="minibars">'];
    values.forEach(function (v, i) {
      var x = m.l + i * bw + bw * 0.15;
      if (v == null) {
        out.push('<rect x="' + x.toFixed(1) + '" y="' + (m.t + ih - 2) + '" width="' + (bw * 0.7).toFixed(1) + '" height="2" fill="#cbd5e1"><title>' + esc(labels[i]) + ": no orders</title></rect>");
      } else {
        var bh = Math.max(2, v * ih);
        out.push('<rect x="' + x.toFixed(1) + '" y="' + (m.t + ih - bh).toFixed(1) + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + bh.toFixed(1) +
          '" rx="2" fill="' + color + '"><title>' + esc(labels[i]) + ": " + Math.round(v * 100) + "%</title></rect>");
      }
      out.push('<text x="' + (x + bw * 0.35).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="middle" class="chart-axis" font-size="8">' + (i + 1) + "</text>");
    });
    var ty = m.t + ih - target * ih;
    out.push('<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + ty + '" y2="' + ty + '" stroke="#475569" stroke-dasharray="3 3" stroke-width="1"/>');
    out.push("</svg>");
    return out.join("");
  }

  root.Charts = { esc: esc, lineChart: lineChart, sparkline: sparkline, miniBars: miniBars };
})(window);
