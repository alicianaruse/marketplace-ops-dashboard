/* Marketplace ops dashboard - UI. Reads window.MARKETPLACE_DATA (fictional) and renders everything. */
(function () {
  "use strict";
  var Ops = window.Ops, Charts = window.Charts, esc = Charts.esc;
  var C = Ops.CONFIG;
  var model = Ops.buildModel(window.MARKETPLACE_DATA);
  var $ = function (id) { return document.getElementById(id); };

  // ---------- formatting
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dateOf(iso) { var p = iso.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function fmtDay(d) { return MONTHS[d.getUTCMonth()] + " " + d.getUTCDate(); }
  function weekRange(w) {
    var s = dateOf(model.weeks[w - 1].start), e = new Date(s.getTime() + 6 * 864e5);
    return fmtDay(s) + "-" + (e.getUTCMonth() === s.getUTCMonth() ? e.getUTCDate() : fmtDay(e));
  }
  function pct(x, d) { return x == null ? "-" : (x * 100).toFixed(d || 0) + "%"; }
  function num(x) { return Math.round(x).toLocaleString("en-US"); }
  function usd(x, d) { return "$" + x.toFixed(d == null ? 2 : d); }
  var tierName = function (id) { return model.tierById[id].name; };
  var langName = function (c) { return model.langByCode[c].name; };

  // ---------- state (kept in the URL hash so a view can be shared)
  var DEFAULTS = { lang: "all", tier: "all", from: model.lastWeek - 3, to: model.lastWeek };
  var state = Object.assign({}, DEFAULTS);
  var ui = { sort: { key: "attention", dir: 1 }, showAll: false, flaggedOnly: false, search: "" };

  function readHash() {
    var h = new URLSearchParams(location.hash.replace(/^#/, ""));
    var lang = h.get("lang"), tier = h.get("tier"), weeks = h.get("weeks");
    if (lang && (lang === "all" || model.langByCode[lang])) state.lang = lang;
    if (tier && (tier === "all" || model.tierById[tier])) state.tier = tier;
    if (weeks && /^\d+-\d+$/.test(weeks)) {
      var p = weeks.split("-").map(Number);
      if (p[0] >= 1 && p[1] <= model.lastWeek && p[0] <= p[1]) { state.from = p[0]; state.to = p[1]; }
    }
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (state.lang !== "all") h.set("lang", state.lang);
    if (state.tier !== "all") h.set("tier", state.tier);
    if (state.from !== DEFAULTS.from || state.to !== DEFAULTS.to) h.set("weeks", state.from + "-" + state.to);
    var s = h.toString();
    history.replaceState(null, "", s ? "#" + s : location.pathname + location.search);
  }

  // ---------- filter controls
  function initFilters() {
    var l = ['<option value="all">All languages</option>'].concat(model.languages.map(function (x) {
      return '<option value="' + x.code + '">' + esc(x.name) + "</option>";
    }));
    $("f-lang").innerHTML = l.join("");
    $("f-tier").innerHTML = ['<option value="all">All tiers</option>'].concat(model.tiers.map(function (t) {
      return '<option value="' + t.id + '">' + esc(t.name) + " (SLA " + t.sla_hours + " h)</option>";
    })).join("");
    var opts = ['<option value="' + DEFAULTS.from + "-" + DEFAULTS.to + '">Latest 4 weeks (W' + DEFAULTS.from + "-W" + DEFAULTS.to + ")</option>",
      '<option value="1-' + model.lastWeek + '">All ' + model.lastWeek + " weeks</option>"];
    for (var w = model.lastWeek; w >= 1; w--) opts.push('<option value="' + w + "-" + w + '">W' + w + " &middot; " + weekRange(w) + "</option>");
    $("f-weeks").innerHTML = opts.join("");
    $("f-lang").addEventListener("change", function () { state.lang = this.value; update(); });
    $("f-tier").addEventListener("change", function () { state.tier = this.value; update(); });
    $("f-weeks").addEventListener("change", function () { var p = this.value.split("-").map(Number); state.from = p[0]; state.to = p[1]; update(); });
    $("f-reset").addEventListener("click", function () { Object.assign(state, DEFAULTS); update(); });
  }
  function syncControls() {
    $("f-lang").value = state.lang; $("f-tier").value = state.tier; $("f-weeks").value = state.from + "-" + state.to;
    var s0 = dateOf(model.weeks[state.from - 1].start), e1 = new Date(dateOf(model.weeks[state.to - 1].start).getTime() + 6 * 864e5);
    $("filters-note").textContent = (state.lang === "all" ? "All languages" : langName(state.lang)) + " · " +
      (state.tier === "all" ? "all tiers" : tierName(state.tier) + " tier") + " · " +
      (state.from === state.to ? "W" + state.from : "W" + state.from + "-W" + state.to) + " (" + fmtDay(s0) + " to " + fmtDay(e1) + ")";
  }

  // ---------- KPIs
  function tone(v, band, higherIsBetter) {
    if (v == null) return "";
    if (higherIsBetter) return v >= band[0] ? "good" : v >= band[1] ? "warn" : "bad";
    return v <= band[0] ? "good" : v <= band[1] ? "warn" : "bad";
  }
  function delta(cur, prev, kind, higherIsBetter, pw) {
    if (cur == null || prev == null || !pw) return "";
    var d = cur - prev, txt, good;
    if (kind === "pp") { d *= 100; txt = (d >= 0 ? "+" : "") + d.toFixed(1) + " pp"; }
    else if (kind === "pctchg") { d = (cur / prev - 1) * 100; txt = (d >= 0 ? "+" : "") + d.toFixed(0) + "%"; }
    else { txt = (d >= 0 ? "+" : "") + d.toFixed(0) + " h"; }
    if (/^[+-]?0(\.0)?( pp| h|%)?$/.test(txt)) txt = "0" + (kind === "pp" ? " pp" : kind === "h" ? " h" : "%");
    good = Math.abs(d) < (kind === "pp" ? 0.05 : 0.5) ? "flat" : ((d > 0) === higherIsBetter ? "good" : "bad");
    var arrow = good === "flat" ? "▬" : d > 0 ? "▲" : "▼";
    return '<span class="delta ' + good + '">' + arrow + " " + txt + '</span> <span class="vs">vs W' + pw.from + (pw.to > pw.from ? "-W" + pw.to : "") + "</span>";
  }
  function renderKpis() {
    var k = Ops.kpis(model, state), c = k.cur, p = k.prev, pw = k.prevWindow;
    var pr = Ops.pricing(model, state);
    var rev = 0, tgt = 0;
    pr.tiers.forEach(function (t) { rev += t.stats.revenue; tgt += t.stats.revenue * t.target; });
    var target = rev ? tgt / rev : null;
    var cards = [
      { label: "Orders", value: num(c.n), sub: num(c.minutes) + " finished minutes", d: delta(c.n, p && p.n, "pctchg", true, pw), tip: "Orders created in the selected weeks." },
      { label: "On-time delivery", value: pct(c.onTime, 1), tone: tone(c.onTime, C.bands.onTime, true), sub: "Target " + pct(C.targets.onTime), d: delta(c.onTime, p && p.onTime, "pp", true, pw), tip: "Share of orders delivered inside the tier SLA." },
      { label: "Median turnaround", value: c.n ? Math.round(c.medTurn) + " h" : "-", tone: c.n ? (c.medPct <= 0.75 ? "good" : c.medPct <= 0.9 ? "warn" : "bad") : "", sub: c.n ? "SLA " + Math.round(c.medSla) + " h · " + pct(c.medPct) + " of clock used" : "", d: delta(c.medTurn, p && p.medTurn, "h", false, pw), tip: "Median hours from order to delivery, against the median SLA of the same orders." },
      { label: "QC first-pass rate", value: pct(c.fp, 1), tone: tone(c.fp, C.bands.qcFirstPass, true), sub: "Target " + pct(C.targets.qcFirstPass), d: delta(c.fp, p && p.fp, "pp", true, pw), tip: "Share of orders that pass internal QC on the first review." },
      { label: "Revision rate", value: pct(c.revRate, 1), tone: tone(c.revRate, C.bands.revisionRate, false), sub: "Target ≤ " + pct(C.targets.revisionRate), d: delta(c.revRate, p && p.revRate, "pp", false, pw), tip: "Share of delivered orders where the customer asked for at least one revision." },
      { label: "Active vetted talent", value: String(k.active), sub: "+" + k.trial + " in trial" + (k.paused ? " · " + k.paused + " paused" : ""), d: "", tip: "Talent and vendors with status active (language filter applies; tier filter shows people qualified for that tier)." },
      { label: "Capacity used", value: k.utilisation == null ? "-" : pct(k.utilisation), tone: k.utilisation == null ? "" : k.utilisation <= C.targets.utilisationMax ? "good" : k.utilisation <= 1 ? "warn" : "bad", sub: "Limit " + pct(C.targets.utilisationMax) + " · all tiers", d: "", tip: "Weekly demand in finished minutes divided by weekly talent capacity." },
      { label: "Net margin", value: pct(c.net, 1), tone: c.net == null || target == null ? "" : c.net >= target - 0.02 ? "good" : c.net >= target - 0.05 ? "warn" : "bad", sub: c.n ? "Gross " + pct(c.gross, 1) + (target ? " · target " + pct(target) : "") : "", d: delta(c.net, p && p.net, "pp", true, pw), tip: "After talent cost and rework for revisions." }
    ];
    $("kpis").innerHTML = cards.map(function (x) {
      return '<article class="kpi ' + (x.tone || "") + '" title="' + esc(x.tip) + '"><p class="kpi-label">' + esc(x.label) + '</p><p class="kpi-value">' + x.value +
        '</p><p class="kpi-sub">' + esc(x.sub || "") + '</p><p class="kpi-delta">' + (x.d || "&nbsp;") + "</p></article>";
    }).join("");
  }

  // ---------- ops actions
  var SEV_LABEL = { high: "High", medium: "Medium", low: "Low", positive: "Good news" };
  function renderActions() {
    var list = Ops.actions(model, state);
    var counts = { high: 0, medium: 0, low: 0, positive: 0 };
    list.forEach(function (a) { counts[a.severity]++; });
    $("act-summary").innerHTML = ["high", "medium", "low", "positive"].filter(function (s) { return counts[s]; }).map(function (s) {
      return '<span class="chip sev-' + s + '">' + counts[s] + " " + SEV_LABEL[s].toLowerCase() + "</span>";
    }).join("");
    var LIMIT = 6, shown = ui.showAll ? list : list.slice(0, LIMIT);
    $("actions").innerHTML = list.length ? shown.map(function (a) {
      return '<li class="action sev-' + a.severity + '"><div class="action-top"><span class="chip sev-' + a.severity + '">' + SEV_LABEL[a.severity] +
        '</span><h3>' + esc(a.title) + '</h3></div><p>' + esc(a.detail) + '</p><p class="rule">Rule: ' + esc(a.rule) + "</p>" +
        (a.talentId ? '<button type="button" class="btn link" data-talent="' + a.talentId + '">Open scorecard</button>' : "") + "</li>";
    }).join("") : '<li class="empty">No thresholds are tripped for this view.</li>';
    var tog = $("act-toggle");
    if (list.length > LIMIT) { tog.hidden = false; tog.textContent = ui.showAll ? "Show fewer" : "Show all " + list.length + " actions"; } else tog.hidden = true;
  }

  // ---------- capacity vs demand
  function renderCapacity() {
    var rows = Ops.capacityDemand(model, state.lang, state.from, state.to).filter(function (r) { return r.capWk > 0 || r.demandWk > 0; })
      .sort(function (a, b) { return (b.util || 0) - (a.util || 0); });
    $("capacity").innerHTML = rows.map(function (r) {
      var max = Math.max(r.capWk, r.demandWk) * 1.04 || 1;
      var cls = r.util == null ? "" : r.util <= C.targets.utilisationMax ? "ok" : r.util <= 1 ? "warn" : "bad";
      return '<div class="cap-row"><div class="cap-name">' + esc(r.name) + '</div><div class="cap-track" role="img" aria-label="' + esc(r.name) + ": demand " + num(r.demandWk) +
        " minutes per week against capacity " + num(r.capWk) + '"><div class="cap-bar" style="width:' + (r.capWk / max * 100).toFixed(1) + '%"></div>' +
        '<div class="dem-bar ' + cls + '" style="width:' + (r.demandWk / max * 100).toFixed(1) + '%"></div>' +
        '<div class="cap-tick" style="left:' + (r.capWk * C.targets.utilisationMax / max * 100).toFixed(1) + '%"></div></div>' +
        '<div class="cap-val"><strong class="' + cls + '">' + (r.util == null ? "-" : pct(r.util)) + "</strong><span>" + num(r.demandWk) + " / " + num(r.capWk) + "</span></div></div>";
    }).join("");
  }

  // ---------- trend chart
  function renderTrend() {
    var s = Ops.weeklySeries(model, state);
    var labels = s.map(function (r) { return "W" + r.week; });
    $("trend-legend").innerHTML = '<span class="sw line a"></span>On-time delivery (target ' + pct(C.targets.onTime) + ') <span class="sw line b"></span>QC first-pass (target ' + pct(C.targets.qcFirstPass) + ")";
    $("trend").innerHTML = Charts.lineChart({
      aria: "Weekly on-time delivery and QC first-pass rate", labels: labels, band: [state.from - 1, state.to - 1],
      series: [{ label: "On-time", color: "#4f46e5", values: s.map(function (r) { return r.onTime; }), target: C.targets.onTime },
        { label: "QC first-pass", color: "#0d9488", values: s.map(function (r) { return r.fp; }), target: C.targets.qcFirstPass }],
      titles: function (si, i) { var r = s[i]; return "W" + r.week + " (" + weekRange(r.week) + "): " + (si ? "QC first-pass " + pct(r.fp, 1) : "on-time " + pct(r.onTime, 1)) + ", " + r.n + " orders"; }
    });
  }

  // ---------- SLA by tier
  function renderSla() {
    var list = Ops.selectOrders(model, state);
    var rows = model.tiers.filter(function (t) { return state.tier === "all" || state.tier === t.id; }).map(function (t) {
      return { t: t, a: Ops.agg(list.filter(function (o) { return o.tier === t.id; })) };
    });
    $("sla").innerHTML = rows.map(function (r) {
      if (!r.a.n) return '<div class="sla-row"><div class="sla-name">' + esc(r.t.name) + '</div><div class="sla-empty">No orders</div></div>';
      var scale = 1.3, med = r.a.medPct / scale * 100, p90 = Math.min(r.a.p90Pct, scale) / scale * 100;
      var cls = r.a.medPct <= 0.75 ? "ok" : r.a.medPct <= 0.9 ? "warn" : "bad";
      return '<div class="sla-row"><div class="sla-name">' + esc(r.t.name) + "<small>SLA " + r.t.sla_hours + ' h</small></div>' +
        '<div class="sla-track" role="img" aria-label="' + esc(r.t.name) + ": median " + pct(r.a.medPct) + " of SLA, slowest 10% " + pct(r.a.p90Pct) + '">' +
        '<div class="sla-bar ' + cls + '" style="width:' + med.toFixed(1) + '%"></div><div class="sla-p90" style="left:' + p90.toFixed(1) + '%"></div>' +
        '<div class="sla-line" style="left:' + (100 / scale).toFixed(1) + '%"><span>SLA</span></div></div>' +
        '<div class="sla-val"><strong>' + pct(r.a.medPct) + "</strong><span>p90 " + pct(r.a.p90Pct) + " · " + Math.round(r.a.medTurn) + " h median</span></div></div>";
    }).join("");
  }

  // ---------- talent table
  var COLS = [
    { key: "name", label: "Talent / vendor", get: function (r) { return r.talent.name.toLowerCase(); } },
    { key: "lang", label: "Language", get: function (r) { return langName(r.talent.lang); } },
    { key: "tier", label: "Tier", get: function (r) { return Ops.TIER_RANK[r.talent.tier]; } },
    { key: "orders", label: "Orders", num: true, get: function (r) { return r.stats.n; } },
    { key: "onTime", label: "On-time", num: true, get: function (r) { return r.stats.onTime; } },
    { key: "turn", label: "Turnaround (% SLA)", num: true, get: function (r) { return r.stats.medPct; } },
    { key: "fp", label: "QC first-pass", num: true, get: function (r) { return r.stats.fp; } },
    { key: "rev", label: "Revisions", num: true, get: function (r) { return r.stats.revRate; } },
    { key: "score", label: "Score", num: true, get: function (r) { return r.score; } },
    { key: "trend", label: "QC trend (W1-W12)", nosort: true },
    { key: "attention", label: "Flags", get: function (r) { return -attentionRank(r); } }
  ];
  var TONE_RANK = { bad: 3, warn: 2, good: 1, muted: 0 };
  function attentionRank(r) {
    var m = 0; r.flags.forEach(function (f) { if (f.id !== "paused") m = Math.max(m, TONE_RANK[f.tone] + 0.1 * (f.tone !== "good" && f.tone !== "muted")); });
    return m * 1000 + (100 - (r.score == null ? 100 : r.score));
  }
  function scoreClass(s) { return s == null ? "" : s >= 85 ? "good" : s >= C.score.lowScore ? "warn" : "bad"; }
  var tableRows = [];

  function renderTable() {
    var rows = Ops.talentTable(model, state);
    rows.forEach(function (r) {
      if (r.score != null && r.score < C.score.lowScore && r.stats.n >= C.actions.minOrdersTalent && !r.flags.some(function (f) { return f.id === "low_score"; }) && r.talent.status !== "paused") {
        r.flags.push({ id: "low_score", label: "Low score", tone: "warn", detail: "Score " + r.score + " (below " + C.score.lowScore + ")" });
      }
    });
    var q = ui.search.trim().toLowerCase();
    if (q) rows = rows.filter(function (r) { return r.talent.name.toLowerCase().indexOf(q) >= 0 || r.talent.id.toLowerCase().indexOf(q) >= 0; });
    if (ui.flaggedOnly) rows = rows.filter(function (r) { return r.flags.some(function (f) { return f.tone !== "muted" || f.id === "idle"; }); });
    var col = COLS.filter(function (c) { return c.key === ui.sort.key; })[0] || COLS[0];
    rows.sort(function (a, b) {
      var x = col.get(a), y = col.get(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      var d = x < y ? -1 : x > y ? 1 : 0;
      if (d === 0) d = a.talent.name < b.talent.name ? -1 : 1;
      return d * ui.sort.dir;
    });
    tableRows = rows;
    $("talent").querySelector("thead").innerHTML = "<tr>" + COLS.map(function (c) {
      var sorted = ui.sort.key === c.key, aria = sorted ? (ui.sort.dir > 0 ? "ascending" : "descending") : "none";
      return '<th scope="col"' + (c.num ? ' class="num"' : "") + (c.nosort ? "" : ' aria-sort="' + aria + '"') + ">" +
        (c.nosort ? esc(c.label) : '<button type="button" class="th-btn" data-sort="' + c.key + '">' + esc(c.label) + '<span class="arrow">' + (sorted ? (ui.sort.dir > 0 ? "▲" : "▼") : "") + "</span></button>") + "</th>";
    }).join("") + "</tr>";
    $("talent").querySelector("tbody").innerHTML = rows.map(function (r) {
      var t = r.talent, s = r.stats;
      var spark = Charts.sparkline(r.weekly.map(function (w) { return w.fp; }), "#0d9488");
      var flags = r.flags.map(function (f) { return '<span class="chip tone-' + f.tone + '" title="' + esc(f.detail || f.label) + '">' + esc(f.label) + "</span>"; }).join(" ");
      return '<tr data-talent="' + t.id + '" tabindex="0" class="' + (t.status === "paused" ? "paused" : "") + '"><th scope="row"><span class="tname">' + esc(t.name) + "</span><small>" + esc(t.id) + " · " + esc(t.type) +
        '</small></th><td>' + esc(langName(t.lang)) + "</td><td>" + esc(tierName(t.tier)) + (t.status !== "active" ? ' <span class="chip tone-muted">' + esc(t.status) + "</span>" : "") + "</td>" +
        '<td class="num">' + s.n + '</td><td class="num">' + (s.n ? pct(s.onTime) : "-") + '</td><td class="num">' + (s.n ? pct(s.medPct) : "-") + '</td><td class="num">' + (s.n ? pct(s.fp) : "-") +
        '</td><td class="num">' + (s.n ? pct(s.revRate) : "-") + '</td><td class="num">' + (r.score == null ? "-" : '<span class="score ' + scoreClass(r.score) + '"><i style="width:' + r.score + '%"></i></span> <b>' + r.score + "</b>") +
        "</td><td>" + spark + "</td><td>" + (flags || '<span class="muted">-</span>') + "</td></tr>";
    }).join("") || '<tr><td colspan="' + COLS.length + '" class="empty">Nobody matches this view.</td></tr>';
    $("talent-count").textContent = rows.length + " of " + Ops.talentTable(model, state).length + " people shown. Score = 40% QC first-pass, 30% on-time, 15% revisions, 15% turnaround.";
  }

  // ---------- scorecard dialog
  function openTalent(id) {
    var r = tableRows.filter(function (x) { return x.talent.id === id; })[0] ||
      Ops.talentTable(model, { lang: "all", tier: "all", from: state.from, to: state.to }).filter(function (x) { return x.talent.id === id; })[0];
    if (!r) return;
    var t = r.talent, s = r.stats;
    var acts = Ops.actions(model, { lang: t.lang, tier: "all", from: state.from, to: state.to }).filter(function (a) { return a.talentId === id; });
    var labels = r.weekly.map(function (w) { return "W" + w.week + " (" + w.n + " orders)"; });
    var cells = [["Orders", s.n], ["On-time", s.n ? pct(s.onTime) : "-"], ["Median turnaround", s.n ? pct(s.medPct) + " of SLA" : "-"], ["QC first-pass", s.n ? pct(s.fp) : "-"],
      ["Revision rate", s.n ? pct(s.revRate) : "-"], ["Score", r.score == null ? "-" : r.score], ["Weekly capacity", num(t.capacity) + " min"], ["Net margin", s.n ? pct(s.net) : "-"]];
    $("dlg-body").innerHTML =
      '<div class="dlg-head"><div><h2 id="dlg-title">' + esc(t.name) + '</h2><p class="sub">' + esc(t.id) + " · " + esc(t.type) + " · " + esc(tierName(t.tier)) + " tier · " + esc(langName(t.lang)) +
      " · " + esc(t.status) + '</p></div><button type="button" class="btn" data-close>Close</button></div>' +
      '<p class="sub">Stats for W' + state.from + (state.to > state.from ? "-W" + state.to : "") + " with the current filters. Weekly charts show all 12 weeks.</p>" +
      '<dl class="dlg-stats">' + cells.map(function (c) { return "<div><dt>" + esc(c[0]) + "</dt><dd>" + esc(String(c[1])) + "</dd></div>"; }).join("") + "</dl>" +
      '<div class="dlg-charts"><figure><figcaption>QC first-pass by week (target ' + pct(C.targets.qcFirstPass) + ")</figcaption>" +
      Charts.miniBars(r.weekly.map(function (w) { return w.fp; }), labels, C.targets.qcFirstPass, "#0d9488", "QC first-pass by week for " + t.name) + "</figure>" +
      '<figure><figcaption>On-time delivery by week (target ' + pct(C.targets.onTime) + ")</figcaption>" +
      Charts.miniBars(r.weekly.map(function (w) { return w.onTime; }), labels, C.targets.onTime, "#4f46e5", "On-time delivery by week for " + t.name) + "</figure></div>" +
      "<h3>Flags and suggested action</h3>" +
      (r.flags.length ? "<ul class='flaglist'>" + r.flags.map(function (f) { return '<li><span class="chip tone-' + f.tone + '">' + esc(f.label) + "</span> " + esc(f.detail || "") + "</li>"; }).join("") + "</ul>" : "<p>No flags. Nothing to do.</p>") +
      (acts.length ? acts.map(function (a) { return '<p class="dlg-action"><strong>' + esc(a.title) + ".</strong> " + esc(a.detail) + "</p>"; }).join("") : "");
    var dlg = $("dlg");
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
  }

  // ---------- pricing
  function renderPricing() {
    var p = Ops.pricing(model, state);
    $("tiers").innerHTML = p.tiers.map(function (t) {
      var a = t.stats;
      if (!a.n) return '<article class="tier"><h3>' + esc(t.tier.name) + '</h3><p class="muted">No orders in this view.</p></article>';
      var cls = t.gap >= -0.02 ? "good" : t.gap >= -0.05 ? "warn" : "bad";
      return '<article class="tier"><div class="tier-head"><h3>' + esc(t.tier.name) + '</h3><span class="chip tone-muted">SLA ' + t.tier.sla_hours + ' h</span></div>' +
        '<dl><div><dt>Avg price / min</dt><dd>' + usd(a.priceAvg) + "</dd></div><div><dt>Avg talent cost / min</dt><dd>" + usd(a.costAvg) + "</dd></div>" +
        "<div><dt>Gross margin</dt><dd>" + pct(a.gross, 1) + "</dd></div><div><dt>Net margin</dt><dd class=\"" + cls + '">' + pct(a.net, 1) + "</dd></div></dl>" +
        '<div class="meter" role="img" aria-label="Net margin ' + pct(a.net, 1) + " against target " + pct(t.target) + '"><i class="' + cls + '" style="width:' + Math.min(100, a.net / 0.6 * 100).toFixed(1) + '%"></i><b style="left:' + (t.target / 0.6 * 100).toFixed(1) + '%"></b></div>' +
        '<p class="sub">Target ' + pct(t.target) + " · " + (t.gap >= 0 ? "+" : "") + (t.gap * 100).toFixed(1) + " pp · " + num(a.n) + " orders · " + usd(a.revenue / 1000, 1) + "k revenue</p></article>";
    }).join("");
    var head = "<thead><tr><th scope='col'>Language</th>" + model.tiers.map(function (t) { return "<th scope='col' class='num'>" + esc(t.name) + " <small>target " + pct(t.target_margin) + "</small></th>"; }).join("") + "</tr></thead>";
    var body = p.cells.map(function (row) {
      return "<tr><th scope='row'>" + esc(row.lang.name) + "</th>" + row.tiers.map(function (c) {
        if (c.stats.n < 5) return "<td class='num heat none'>-<small>" + c.stats.n + " orders</small></td>";
        var cls = c.gap >= -0.02 ? "ok" : c.gap >= -0.05 ? "warn" : "bad";
        return "<td class='num heat " + cls + "'>" + pct(c.stats.net, 1) + "<small>" + (c.gap >= 0 ? "+" : "") + (c.gap * 100).toFixed(1) + " pp · " + c.stats.n + " orders</small></td>";
      }).join("") + "</tr>";
    }).join("");
    $("heat").innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  // ---------- wiring
  function update() {
    syncControls(); writeHash();
    renderKpis(); renderActions(); renderCapacity(); renderTrend(); renderSla(); renderTable(); renderPricing();
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-sort]");
    if (b) { var k = b.getAttribute("data-sort"); ui.sort = { key: k, dir: ui.sort.key === k ? -ui.sort.dir : 1 }; renderTable(); return; }
    var t = e.target.closest("[data-talent]");
    if (t) { openTalent(t.getAttribute("data-talent")); return; }
    if (e.target.closest("[data-close]")) $("dlg").close();
    if (e.target === $("dlg")) $("dlg").close();
  });
  document.addEventListener("keydown", function (e) {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("tr[data-talent]")) { e.preventDefault(); openTalent(e.target.getAttribute("data-talent")); }
  });
  $("act-toggle").addEventListener("click", function () { ui.showAll = !ui.showAll; renderActions(); });
  $("t-search").addEventListener("input", function () { ui.search = this.value; renderTable(); });
  $("t-flagged").addEventListener("change", function () { ui.flaggedOnly = this.checked; renderTable(); });
  window.addEventListener("hashchange", function () { Object.assign(state, DEFAULTS); readHash(); update(); });

  readHash();
  initFilters();
  update();
})();
