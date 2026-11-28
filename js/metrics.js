/*
 * Marketplace ops dashboard - metrics and rules.
 * Pure functions, no DOM. Loaded in the browser as window.Ops and in Node for tests.
 * All thresholds live in CONFIG so the rules are easy to read and change.
 */
(function (root) {
  "use strict";

  var CONFIG = {
    targets: {
      onTime: 0.92,          // share of orders delivered inside SLA
      qcFirstPass: 0.85,     // share of orders that pass internal QC on the first review
      revisionRate: 0.12,    // share of orders where the customer asked for a revision (max)
      utilisationMax: 0.85   // demand / capacity above this is "tight"
    },
    // warning bands used for KPI colour: [ok, warn] - anything beyond warn is "bad"
    bands: {
      onTime: [0.92, 0.88],
      qcFirstPass: [0.85, 0.80],
      revisionRate: [0.12, 0.18]
    },
    reworkShare: 0.30,       // a customer revision costs 30% of the original talent cost
    trendWindowWeeks: 4,     // "latest 4 weeks" vs "the 4 before"
    actions: {
      utilisationHigh: 0.85,   // recruit when demand / capacity is above this
      utilisationRecruitTo: 0.80, // size the hire so utilisation lands here
      utilisationIdle: 0.50,   // below this, hold recruiting
      minOrdersTalent: 8,      // min orders in a window before judging a person
      minOrdersLate: 10,
      latePeerGap: 0.10,       // late = under the floor AND 10 pp worse than the language average
      qcZ: 1.96,               // QC drop must also be unlikely to be luck (two-proportion z-test)
      qcDropPoints: 0.10,      // falling QC: drop of at least 10 pp ...
      qcFloor: 0.80,           // ... to below 80%
      qcCritical: 0.70,        // below 70% is "high" severity
      talentOnTimeFloor: 0.80, // late deliveries: on-time below 80%
      talentOnTimeCritical: 0.65,
      langOnTimeFloor: 0.90,   // a language below 90% on-time needs dispatch escalation
      minOrdersLang: 20,
      langRevisionCeiling: 0.18,
      marginGapPoints: 0.05,   // net margin 5 pp under tier target triggers a pricing review
      marginGapCritical: 0.10,
      minOrdersMargin: 15,
      promoteMinOrders: 8,     // trial talent: promote after 8 orders ...
      promoteMinQc: 0.90,      // ... with QC >= 90% ...
      promoteMinOnTime: 0.90   // ... and on-time >= 90%
    },
    score: { qc: 0.40, onTime: 0.30, revisions: 0.15, turnaround: 0.15, lowScore: 65 }
  };

  var TIER_RANK = { standard: 1, pro: 2, studio: 3 };

  // ---------- small helpers
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function quantile(arr, q) {
    if (!arr.length) return null;
    var s = arr.slice().sort(function (a, b) { return a - b; });
    var pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  }
  function median(arr) { return quantile(arr, 0.5); }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  // ---------- model
  function buildModel(raw) {
    var cols = raw.order_columns;
    var orders = raw.orders.map(function (row) {
      var o = {};
      for (var i = 0; i < cols.length; i++) o[cols[i]] = row[i];
      o.revenue = o.price_pm * o.minutes;
      o.cost = o.cost_pm * o.minutes;
      o.rework = o.revisions * CONFIG.reworkShare * o.cost;
      return o;
    });
    var talentById = {}, langByCode = {}, tierById = {};
    raw.talent.forEach(function (t) { talentById[t.id] = t; });
    raw.languages.forEach(function (l) { langByCode[l.code] = l; });
    raw.tiers.forEach(function (t) { tierById[t.id] = t; });
    return {
      meta: raw.meta, weeks: raw.weeks, languages: raw.languages, tiers: raw.tiers,
      talent: raw.talent, talentById: talentById, langByCode: langByCode, tierById: tierById,
      orders: orders, lastWeek: raw.weeks[raw.weeks.length - 1].id
    };
  }

  // ---------- filtering
  // filters: { lang: 'all'|code, tier: 'all'|id, from: weekId, to: weekId }
  function selectOrders(model, f, opts) {
    opts = opts || {};
    var from = opts.from != null ? opts.from : f.from;
    var to = opts.to != null ? opts.to : f.to;
    var ignoreWeeks = opts.ignoreWeeks;
    return model.orders.filter(function (o) {
      if (f.lang !== "all" && o.lang !== f.lang) return false;
      if (f.tier !== "all" && o.tier !== f.tier) return false;
      if (!ignoreWeeks && (o.week < from || o.week > to)) return false;
      return true;
    });
  }

  function agg(list) {
    var n = list.length;
    var r = { n: n, minutes: 0, revenue: 0, cost: 0, rework: 0, onTime: null, fp: null, revRate: null,
      medTurn: null, medSla: null, medPct: null, p90Pct: null, gross: null, net: null,
      priceAvg: null, costAvg: null };
    if (!n) return r;
    var on = 0, fp = 0, rev = 0, turn = [], sla = [], pct = [];
    for (var i = 0; i < n; i++) {
      var o = list[i];
      r.minutes += o.minutes; r.revenue += o.revenue; r.cost += o.cost; r.rework += o.rework;
      on += o.on_time; fp += o.qc_fp; if (o.revisions > 0) rev++;
      turn.push(o.turnaround_h); sla.push(o.sla_h); pct.push(o.turnaround_h / o.sla_h);
    }
    r.onTime = on / n; r.fp = fp / n; r.revRate = rev / n;
    r.medTurn = median(turn); r.medSla = median(sla); r.medPct = median(pct); r.p90Pct = quantile(pct, 0.9);
    r.gross = (r.revenue - r.cost) / r.revenue;
    r.net = (r.revenue - r.cost - r.rework) / r.revenue;
    r.priceAvg = r.revenue / r.minutes; r.costAvg = r.cost / r.minutes;
    return r;
  }

  // ---------- windows
  function latestWindow(model) {
    var k = CONFIG.trendWindowWeeks, last = model.lastWeek;
    return { from: last - k + 1, to: last, priorFrom: last - 2 * k + 1, priorTo: last - k };
  }
  function previousWindow(model, f) {
    var len = f.to - f.from + 1;
    if (f.from - len < 1) return null;
    return { from: f.from - len, to: f.from - 1 };
  }

  // ---------- weekly series
  function weeklySeries(model, f) {
    var byWeek = {};
    selectOrders(model, f, { ignoreWeeks: true }).forEach(function (o) { (byWeek[o.week] = byWeek[o.week] || []).push(o); });
    return model.weeks.map(function (w) {
      var a = agg(byWeek[w.id] || []);
      return { week: w.id, start: w.start, n: a.n, onTime: a.onTime, fp: a.fp, revRate: a.revRate, net: a.net };
    });
  }

  // ---------- capacity vs demand (all tiers: talent flex across tiers)
  function capacityForWeek(model, lang, w) {
    var cap = 0;
    model.talent.forEach(function (t) {
      if (lang !== "all" && t.lang !== lang) return;
      if (t.join_week > w) return;
      if (t.end_week != null && w > t.end_week) return;
      cap += t.capacity;
    });
    return cap;
  }
  function capacityDemand(model, lang, from, to) {
    var weeks = to - from + 1;
    var codes = lang === "all" ? model.languages.map(function (l) { return l.code; }) : [lang];
    return codes.map(function (code) {
      var demand = 0, cap = 0, k;
      for (var w = from; w <= to; w++) cap += capacityForWeek(model, code, w);
      model.orders.forEach(function (o) { if (o.lang === code && o.week >= from && o.week <= to) demand += o.minutes; });
      var talentNow = model.talent.filter(function (t) {
        return t.lang === code && t.status === "active";
      });
      var avgCap = talentNow.length ? sum(talentNow.map(function (t) { return t.capacity; })) / talentNow.length : 0;
      var demandWk = demand / weeks, capWk = cap / weeks;
      var util = capWk > 0 ? demandWk / capWk : null;
      var need = 0;
      if (util != null && util > CONFIG.actions.utilisationHigh && avgCap > 0) {
        need = Math.max(1, Math.ceil((demandWk / CONFIG.actions.utilisationRecruitTo - capWk) / avgCap));
      }
      return { code: code, name: model.langByCode[code].name, demandWk: demandWk, capWk: capWk,
        util: util, avgCap: avgCap, need: need, activeTalent: talentNow.length };
    });
  }

  // ---------- talent scorecards
  function score(a) {
    if (!a.n) return null;
    var S = CONFIG.score;
    var revC = 1 - clamp(a.revRate / 0.40, 0, 1);
    var turnC = 1 - clamp((a.medPct - 0.6) / 0.4, 0, 1); // <=60% of SLA scores full marks, >=100% scores zero
    return Math.round(100 * (S.qc * a.fp + S.onTime * a.onTime + S.revisions * revC + S.turnaround * turnC));
  }

  function talentWeekly(model, talentId, orders) {
    var rows = model.weeks.map(function (w) { return { week: w.id, n: 0, fp: 0, on: 0 }; });
    (orders || model.orders).forEach(function (o) {
      if (o.talent !== talentId) return;
      var r = rows[o.week - 1]; r.n++; r.fp += o.qc_fp; r.on += o.on_time;
    });
    return rows.map(function (r) { return { week: r.week, n: r.n, fp: r.n ? r.fp / r.n : null, onTime: r.n ? r.on / r.n : null }; });
  }

  // Flags always compare the latest 4 weeks with the 4 before (ops decisions are about now).
  function talentFlags(model, t, f) {
    var A = CONFIG.actions, win = latestWindow(model);
    var base = { lang: f.lang, tier: f.tier };
    var lst = selectOrders(model, base, { from: win.from, to: win.to }).filter(function (o) { return o.talent === t.id; });
    var pri = selectOrders(model, base, { from: win.priorFrom, to: win.priorTo }).filter(function (o) { return o.talent === t.id; });
    var L = agg(lst), P = agg(pri), flags = [];
    if (t.status === "paused") return { flags: [{ id: "paused", label: "Paused", tone: "muted" }], L: L, P: P };
    if (L.n >= A.minOrdersTalent && P.n >= A.minOrdersTalent && P.fp - L.fp >= A.qcDropPoints && L.fp < A.qcFloor &&
        zDrop(P.fp, P.n, L.fp, L.n) >= A.qcZ) {
      flags.push({ id: "falling_qc", label: "Falling QC", tone: L.fp < A.qcCritical ? "bad" : "warn",
        detail: "QC first-pass " + pct(P.fp) + " to " + pct(L.fp) });
    }
    var peers = agg(selectOrders(model, base, { from: win.from, to: win.to }).filter(function (o) { return o.lang === t.lang; }));
    if (L.n >= A.minOrdersLate && L.onTime < A.talentOnTimeFloor && L.onTime <= peers.onTime - A.latePeerGap) {
      flags.push({ id: "late", label: "Late deliveries", tone: L.onTime < A.talentOnTimeCritical ? "bad" : "warn",
        detail: "On-time " + pct(L.onTime) + " vs " + pct(peers.onTime) + " for " + t.lang + " overall" });
    }
    if (t.status === "active" && L.n === 0 && f.tier === "all") {
      flags.push({ id: "idle", label: "No recent orders", tone: "muted", detail: "0 orders in the latest 4 weeks" });
    }
    if (t.status === "trial" && L.n >= A.promoteMinOrders && L.fp >= A.promoteMinQc && L.onTime >= A.promoteMinOnTime) {
      flags.push({ id: "promote", label: "Ready to promote", tone: "good",
        detail: L.n + " orders, QC " + pct(L.fp) + ", on-time " + pct(L.onTime) });
    }
    return { flags: flags, L: L, P: P };
  }

  // two-proportion z statistic for "p1 is higher than p2"
  function zDrop(p1, n1, p2, n2) {
    var p = (p1 * n1 + p2 * n2) / (n1 + n2);
    var se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
    return se > 0 ? (p1 - p2) / se : 0;
  }

  function pct(x) { return x == null ? "-" : Math.round(x * 100) + "%"; }

  function talentTable(model, f) {
    var rank = f.tier === "all" ? 0 : TIER_RANK[f.tier];
    var win = selectOrders(model, f);
    var byTalent = {};
    win.forEach(function (o) { (byTalent[o.talent] = byTalent[o.talent] || []).push(o); });
    return model.talent.filter(function (t) {
      if (f.lang !== "all" && t.lang !== f.lang) return false;
      if (rank && TIER_RANK[t.tier] < rank) return false;
      return true;
    }).map(function (t) {
      var a = agg(byTalent[t.id] || []);
      var fl = talentFlags(model, t, f);
      return { talent: t, stats: a, score: score(a), flags: fl.flags, weekly: talentWeekly(model, t.id, selectOrders(model, { lang: f.lang, tier: f.tier }, { ignoreWeeks: true })) };
    });
  }

  // ---------- pricing
  function pricing(model, f) {
    var list = selectOrders(model, f);
    var tiers = model.tiers.map(function (t) {
      var a = agg(list.filter(function (o) { return o.tier === t.id; }));
      return { tier: t, stats: a, target: t.target_margin, gap: a.n ? a.net - t.target_margin : null };
    });
    var langs = f.lang === "all" ? model.languages : model.languages.filter(function (l) { return l.code === f.lang; });
    var cells = langs.map(function (l) {
      return {
        lang: l, tiers: model.tiers.map(function (t) {
          var a = agg(list.filter(function (o) { return o.lang === l.code && o.tier === t.id; }));
          return { tier: t, stats: a, gap: a.n ? a.net - t.target_margin : null };
        })
      };
    });
    return { tiers: tiers, cells: cells };
  }

  // price rise needed for a group to reach its target net margin, holding cost and rework flat
  function priceRiseToTarget(stats, target) {
    var needed = (stats.cost + stats.rework) / (1 - target);
    return needed / stats.revenue - 1;
  }

  // ---------- ops actions (latest 4 weeks vs the 4 before; language + tier filters apply)
  var SEV_RANK = { high: 0, medium: 1, low: 2, positive: 3 };

  function actions(model, f) {
    var A = CONFIG.actions, win = latestWindow(model), out = [];
    var base = { lang: f.lang, tier: f.tier };
    var recent = selectOrders(model, base, { from: win.from, to: win.to });

    // 1. capacity (all tiers)
    capacityDemand(model, f.lang, win.from, win.to).forEach(function (c) {
      if (c.util == null) return;
      if (c.util > A.utilisationHigh) {
        out.push({ kind: "capacity", severity: c.util > 1 ? "high" : "medium", lang: c.code, weight: c.util,
          title: "Recruit " + c.need + " more " + c.name + " voice talent",
          detail: "Demand is " + Math.round(c.demandWk).toLocaleString("en-US") + " min/week against " +
            Math.round(c.capWk).toLocaleString("en-US") + " min of capacity (" + pct(c.util) + " utilised, limit " + pct(A.utilisationHigh) + "). " +
            "Sized so utilisation lands near " + pct(A.utilisationRecruitTo) + ".",
          rule: "Utilisation > " + pct(A.utilisationHigh) });
      } else if (c.util < A.utilisationIdle && c.activeTalent >= 3) {
        out.push({ kind: "capacity", severity: "low", lang: c.code, weight: 1 - c.util,
          title: "Hold " + c.name + " recruiting; capacity is ahead of demand",
          detail: "Only " + pct(c.util) + " utilised across " + c.activeTalent + " active talent.",
          rule: "Utilisation < " + pct(A.utilisationIdle) });
      }
    });

    // 2-4, 7-8. people
    model.talent.forEach(function (t) {
      if (f.lang !== "all" && t.lang !== f.lang) return;
      var r = talentFlags(model, t, f);
      r.flags.forEach(function (fl) {
        if (fl.id === "falling_qc") {
          out.push({ kind: "talent", severity: fl.tone === "bad" ? "high" : "medium", lang: t.lang, talentId: t.id, weight: r.P.fp - r.L.fp,
            title: "Pause " + t.name + " (" + t.lang + ") on new orders pending QC review",
            detail: "QC first-pass fell from " + pct(r.P.fp) + " to " + pct(r.L.fp) + " (" + Math.round((r.L.fp - r.P.fp) * 100) +
              " pp) over " + r.P.n + " and " + r.L.n + " orders. Re-listen to the last 10 deliveries, then retrain or retire.",
            rule: "QC first-pass down >= " + Math.round(A.qcDropPoints * 100) + " pp and below " + pct(A.qcFloor) });
        } else if (fl.id === "late") {
          out.push({ kind: "talent", severity: fl.tone === "bad" ? "high" : "medium", lang: t.lang, talentId: t.id, weight: 1 - r.L.onTime,
            title: "Cap " + t.name + "'s queue (" + t.lang + ") and check workload",
            detail: "Only " + pct(r.L.onTime) + " of " + r.L.n + " recent orders were on time (floor " + pct(A.talentOnTimeFloor) +
              "). Ask what changed, move the next orders to a backup, and confirm real availability.",
            rule: "Talent on-time < " + pct(A.talentOnTimeFloor) });
        } else if (fl.id === "promote") {
          out.push({ kind: "talent", severity: "positive", lang: t.lang, talentId: t.id, weight: r.L.fp,
            title: "Promote " + t.name + " (" + t.lang + ") from trial to active",
            detail: fl.detail + ". Meets the promotion bar of " + A.promoteMinOrders + "+ orders, QC >= " + pct(A.promoteMinQc) +
              ", on-time >= " + pct(A.promoteMinOnTime) + ".",
            rule: "Trial talent clears the promotion bar" });
        } else if (fl.id === "idle") {
          out.push({ kind: "talent", severity: "low", lang: t.lang, talentId: t.id, weight: 0,
            title: "Re-engage or archive " + t.name + " (" + t.lang + ")",
            detail: "Active on the roster but no orders in the last 4 weeks. Check availability, then re-engage or archive so capacity numbers stay honest.",
            rule: "Active talent with 0 orders in 4 weeks" });
        }
      });
    });

    // 5. language-level delivery + revisions
    var langs = f.lang === "all" ? model.languages : model.languages.filter(function (l) { return l.code === f.lang; });
    langs.forEach(function (l) {
      var a = agg(recent.filter(function (o) { return o.lang === l.code; }));
      if (a.n >= A.minOrdersLang && a.onTime < A.langOnTimeFloor) {
        out.push({ kind: "delivery", severity: a.onTime < 0.85 ? "high" : "medium", lang: l.code, weight: 1 - a.onTime,
          title: "Escalate " + l.name + " dispatch: add a backup vendor",
          detail: "On-time delivery is " + pct(a.onTime) + " over " + a.n + " orders (floor " + pct(A.langOnTimeFloor) +
            "). Route urgent orders to the most reliable talent and line up a backup.",
          rule: "Language on-time < " + pct(A.langOnTimeFloor) });
      }
      if (a.n >= A.minOrdersLang && a.revRate > A.langRevisionCeiling) {
        out.push({ kind: "quality", severity: "medium", lang: l.code, weight: a.revRate,
          title: "Refresh the " + l.name + " QC brief and pronunciation guide",
          detail: pct(a.revRate) + " of " + a.n + " recent orders needed a customer revision (ceiling " + pct(A.langRevisionCeiling) +
            "). Collect the revision reasons and update the brief before more volume arrives.",
          rule: "Revision rate > " + pct(A.langRevisionCeiling) });
      }
    });

    // 6. pricing: one action per language, listing every tier that is under target
    langs.forEach(function (l) {
      var under = [];
      model.tiers.forEach(function (t) {
        if (f.tier !== "all" && f.tier !== t.id) return;
        var a = agg(recent.filter(function (o) { return o.lang === l.code && o.tier === t.id; }));
        if (a.n < A.minOrdersMargin) return;
        var gap = a.net - t.target_margin;
        if (gap <= -A.marginGapPoints) under.push({ tier: t, a: a, gap: gap });
      });
      if (!under.length) return;
      var worst = Math.min.apply(null, under.map(function (u) { return u.gap; }));
      out.push({ kind: "pricing", severity: worst <= -A.marginGapCritical ? "high" : "medium", lang: l.code, weight: -worst,
        title: "Review " + l.name + " pricing (" + under.map(function (u) { return u.tier.name; }).join(", ") + ")",
        detail: under.map(function (u) {
          return u.tier.name + " net margin " + pct(u.a.net) + " vs " + pct(u.tier.target_margin) + " target (" + Math.round(u.gap * 100) +
            " pp, " + u.a.n + " orders; about +" + Math.ceil(priceRiseToTarget(u.a, u.tier.target_margin) * 100) + "% price would close it)";
        }).join(". ") + ". Raise the price, or renegotiate talent rates.",
        rule: "Net margin >= " + Math.round(A.marginGapPoints * 100) + " pp under tier target" });
    });

    out.sort(function (a, b) {
      return SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.weight - a.weight;
    });
    out.forEach(function (a, i) { a.key = a.kind + "-" + (a.talentId || a.lang) + "-" + i; });
    return out;
  }

  // ---------- KPI summary
  function kpis(model, f) {
    var cur = agg(selectOrders(model, f));
    var pw = previousWindow(model, f);
    var prev = pw ? agg(selectOrders(model, f, { from: pw.from, to: pw.to })) : null;
    var cd = capacityDemand(model, f.lang, f.from, f.to);
    var demand = sum(cd.map(function (c) { return c.demandWk; })), cap = sum(cd.map(function (c) { return c.capWk; }));
    var rank = f.tier === "all" ? 0 : TIER_RANK[f.tier];
    var pool = model.talent.filter(function (t) {
      return (f.lang === "all" || t.lang === f.lang) && (!rank || TIER_RANK[t.tier] >= rank);
    });
    return {
      cur: cur, prev: prev, prevWindow: pw,
      utilisation: cap > 0 ? demand / cap : null,
      active: pool.filter(function (t) { return t.status === "active"; }).length,
      trial: pool.filter(function (t) { return t.status === "trial"; }).length,
      paused: pool.filter(function (t) { return t.status === "paused"; }).length
    };
  }

  var Ops = {
    CONFIG: CONFIG, TIER_RANK: TIER_RANK, buildModel: buildModel, selectOrders: selectOrders, agg: agg,
    median: median, quantile: quantile, latestWindow: latestWindow, previousWindow: previousWindow,
    weeklySeries: weeklySeries, capacityDemand: capacityDemand, capacityForWeek: capacityForWeek,
    score: score, talentTable: talentTable, talentFlags: talentFlags, talentWeekly: talentWeekly,
    pricing: pricing, priceRiseToTarget: priceRiseToTarget, actions: actions, kpis: kpis, pct: pct
  };
  if (typeof module !== "undefined" && module.exports) module.exports = Ops;
  root.Ops = Ops;
})(typeof window !== "undefined" ? window : globalThis);
