// Sanity tests for the dashboard maths. Run: node tests/test_metrics.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "data", "data.js"), "utf8"), sandbox);
const RAW = sandbox.window.MARKETPLACE_DATA;
const Ops = require(path.join(root, "js", "metrics.js"));
const model = Ops.buildModel(RAW);
const ALL = { lang: "all", tier: "all", from: 1, to: 12 };
const LATEST = { lang: "all", tier: "all", from: 9, to: 12 };
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok  - " + name); }
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + " vs " + b);

test("data is labelled fictional", () => {
  assert.equal(RAW.meta.fictional, true);
  assert.match(RAW.meta.label, /FICTIONAL/);
});

test("data.js and the CSVs agree", () => {
  const rows = fs.readFileSync(path.join(root, "data", "orders.csv"), "utf8").trim().split("\n");
  assert.equal(rows.length - 1, RAW.orders.length);
  const talent = fs.readFileSync(path.join(root, "data", "talent.csv"), "utf8").trim().split("\n");
  assert.equal(talent.length - 1, RAW.talent.length);
});

test("every order points at a real talent in the same language, qualified for the tier", () => {
  model.orders.forEach((o) => {
    const t = model.talentById[o.talent];
    assert.ok(t, o.id);
    assert.equal(t.lang, o.lang);
    assert.ok(Ops.TIER_RANK[t.tier] >= Ops.TIER_RANK[o.tier], o.id);
    assert.equal(o.on_time, o.turnaround_h <= o.sla_h ? 1 : 0, o.id);
  });
});

test("weekly series adds back up to the total", () => {
  const s = Ops.weeklySeries(model, ALL);
  assert.equal(s.reduce((a, r) => a + r.n, 0), model.orders.length);
});

test("language filter only returns that language", () => {
  const rows = Ops.selectOrders(model, { lang: "DE", tier: "all", from: 1, to: 12 });
  assert.ok(rows.length > 0);
  assert.ok(rows.every((o) => o.lang === "DE"));
});

test("aggregate maths", () => {
  const a = Ops.agg(Ops.selectOrders(model, LATEST));
  close(a.gross, (a.revenue - a.cost) / a.revenue);
  assert.ok(a.net < a.gross, "rework must lower the margin");
  assert.ok(a.onTime > 0 && a.onTime <= 1 && a.fp > 0 && a.fp <= 1);
  assert.equal(Ops.agg([]).n, 0);
});

test("a price rise from priceRiseToTarget lands exactly on the target margin", () => {
  const a = Ops.agg(Ops.selectOrders(model, { lang: "JP", tier: "standard", from: 9, to: 12 }));
  const rise = Ops.priceRiseToTarget(a, 0.42);
  const revenue = a.revenue * (1 + rise);
  close((revenue - a.cost - a.rework) / revenue, 0.42, 1e-9);
});

test("capacity respects join and pause weeks", () => {
  const piotr = model.talentById[model.talent.find((t) => t.name === "Piotr W.").id];
  const before = Ops.capacityForWeek(model, "PL", piotr.end_week);
  const after = Ops.capacityForWeek(model, "PL", piotr.end_week + 1);
  assert.equal(before - after, piotr.capacity);
});

test("scores stay between 0 and 100", () => {
  Ops.talentTable(model, ALL).forEach((r) => { if (r.score != null) assert.ok(r.score >= 0 && r.score <= 100); });
});

test("default view raises the actions the story is built around", () => {
  const titles = Ops.actions(model, LATEST).map((a) => a.title);
  assert.ok(titles.some((t) => /Recruit 3 more Japanese/.test(t)), "JP recruiting");
  assert.ok(titles.some((t) => /Pause Jonas K\./.test(t)), "falling QC vendor");
  assert.ok(titles.some((t) => /Min-jun P\./.test(t)), "late talent");
  assert.ok(titles.some((t) => /Japanese pricing/.test(t)), "JP margin");
  assert.ok(titles.some((t) => /Promote Mio T\./.test(t)), "trial promotion");
});

test("actions respect the language filter", () => {
  const acts = Ops.actions(model, { lang: "KO", tier: "all", from: 9, to: 12 });
  assert.ok(acts.length > 0);
  assert.ok(acts.every((a) => a.lang === "KO"));
});

test("actions are sorted high before medium before low", () => {
  const rank = { high: 0, medium: 1, low: 2, positive: 3 };
  const acts = Ops.actions(model, LATEST);
  for (let i = 1; i < acts.length; i++) assert.ok(rank[acts[i - 1].severity] <= rank[acts[i].severity]);
});

console.log("\n" + passed + " tests passed");
