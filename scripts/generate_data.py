#!/usr/bin/env python3
"""Generate the FICTIONAL data behind the marketplace ops dashboard.

Everything here is invented: people, studios, prices, volumes. Nothing is
scraped, copied, or connected to a real business. The output is deterministic:
the same seed always produces byte-identical files.

    python3 scripts/generate_data.py            # writes data/*.csv and data/data.js
    python3 scripts/generate_data.py --seed 7   # a different (still fictional) world

Only the standard library is used, and only `random.random()` / `gauss()` so
the output does not depend on the Python version.
"""
import argparse
import csv
import datetime as dt
import json
import math
import os
import random

SEED = 2036
N_WEEKS = 12
FIRST_MONDAY = dt.date(2026, 8, 31)

TIERS = {
    # id: (name, SLA hours, list price per finished minute USD, base talent cost, target net margin)
    "standard": ("Standard", 96, 6.0, 3.30, 0.42),
    "pro": ("Pro", 72, 9.0, 4.80, 0.44),
    "studio": ("Studio", 48, 14.0, 7.00, 0.48),
}
TIER_RANK = {"standard": 1, "pro": 2, "studio": 3}
TIER_MIX = [("standard", 0.55), ("pro", 0.33), ("studio", 0.12)]

PRODUCTS = [  # name, share, price multiplier, minutes ~ lognormal(mu, sigma)
    ("Dubbing", 0.55, 1.00, 2.7, 0.70),
    ("Audiobook", 0.30, 0.85, 3.6, 0.60),
    ("Voice design", 0.15, 1.30, 1.6, 0.50),
]

# code, name, orders in week 1, weekly growth, price mult, cost mult,
# target utilisation of capacity in the latest 4 weeks, extra revision probability
LANGS = [
    ("EN", "English",    40, 1.015, 1.00, 1.00, 0.68, 0.00),
    ("ES", "Spanish",    28, 1.020, 0.90, 0.88, 0.78, 0.00),
    ("JP", "Japanese",   14, 1.100, 1.25, 1.42, 1.24, 0.00),
    ("DE", "German",     19, 1.020, 1.10, 1.05, 0.72, 0.00),
    ("FR", "French",     17, 1.015, 1.05, 1.02, 0.80, 0.00),
    ("PT", "Portuguese", 12, 1.060, 0.85, 0.84, 0.92, 0.00),
    ("HI", "Hindi",      11, 1.030, 0.80, 0.80, 0.80, 0.13),
    ("KO", "Korean",      8, 1.030, 1.10, 1.12, 0.76, 0.00),
    ("IT", "Italian",     7, 1.010, 0.95, 0.93, 0.62, 0.00),
    ("PL", "Polish",      4, 1.020, 0.85, 0.82, 0.55, 0.00),
]

# lang, name, type, tier, join_week (<=0 = before the data starts), end_week (None = still active),
# status, assignment weight, QC first-pass base, late base, rate factor, story profile
T = [
    ("EN", "Northline Audio", "Studio", "studio", -20, None, "active", 1.6, .95, .04, 1.10, None),
    ("EN", "Harper T.", "Freelancer", "studio", -10, None, "active", 1.2, .93, .05, 1.05, None),
    ("EN", "Priya S.", "Freelancer", "pro", -12, None, "active", 1.1, .92, .05, 1.00, None),
    ("EN", "Marcus L.", "Freelancer", "pro", -8, None, "active", 1.0, .90, .06, .98, None),
    ("EN", "Nora W.", "Freelancer", "pro", -6, None, "active", 1.0, .91, .06, 1.00, None),
    ("EN", "Theo G.", "Freelancer", "standard", -6, None, "active", 1.0, .88, .07, .95, None),
    ("EN", "Imani D.", "Freelancer", "standard", -4, None, "active", .9, .89, .07, .95, None),
    ("EN", "Callum R.", "Freelancer", "standard", 3, None, "active", .9, .87, .08, .92, None),
    ("EN", "June A.", "Freelancer", "standard", 11, None, "trial", .5, .86, .08, .92, None),

    ("ES", "Estudio Sol", "Studio", "studio", -18, None, "active", 1.5, .91, .05, 1.08, None),
    ("ES", "Lucía M.", "Freelancer", "pro", -10, None, "active", 1.1, .90, .06, 1.00, None),
    ("ES", "Mateo R.", "Freelancer", "pro", -7, None, "active", 1.0, .91, .06, 1.00, None),
    ("ES", "Sofía V.", "Freelancer", "standard", -6, None, "active", 1.0, .89, .07, .95, None),
    ("ES", "Diego H.", "Freelancer", "standard", -3, None, "active", 1.0, .88, .07, .95, None),
    ("ES", "Camila O.", "Freelancer", "standard", 5, None, "active", .8, .87, .08, .92, None),
    ("ES", "Andrés P.", "Freelancer", "standard", 11, None, "trial", .5, .85, .08, .92, None),

    ("JP", "Haruto S.", "Freelancer", "studio", -14, None, "active", 1.4, .94, .04, 1.08, None),
    ("JP", "Kanata Sound", "Studio", "pro", -9, None, "active", 1.3, .92, .05, 1.06, None),
    ("JP", "Yui K.", "Freelancer", "pro", -7, None, "active", 1.1, .91, .05, 1.02, None),
    ("JP", "Sota M.", "Freelancer", "standard", -3, None, "active", 1.0, .89, .06, .98, None),
    ("JP", "Mio T.", "Freelancer", "standard", 10, None, "trial", 1.8, .96, .03, .98, None),

    ("DE", "Klangwerk", "Studio", "studio", -16, None, "active", 1.4, .94, .04, 1.05, None),
    ("DE", "Jonas K.", "Freelancer", "pro", -9, None, "active", 2.0, .91, .05, 1.02, "falling_qc"),
    ("DE", "Lena H.", "Freelancer", "pro", -6, None, "active", 1.0, .92, .05, 1.00, None),
    ("DE", "Felix B.", "Freelancer", "standard", -4, None, "active", 1.0, .89, .06, .95, None),
    ("DE", "Marie W.", "Freelancer", "standard", 2, None, "active", .9, .88, .07, .95, None),

    ("FR", "Studio Marée", "Studio", "studio", -15, None, "active", 1.4, .94, .04, 1.05, None),
    ("FR", "Camille D.", "Freelancer", "pro", -8, None, "active", 1.1, .92, .05, 1.00, None),
    ("FR", "Hugo L.", "Freelancer", "standard", -5, None, "active", 1.0, .89, .06, .95, None),
    ("FR", "Inès B.", "Freelancer", "standard", -4, None, "active", 1.0, .88, .06, .95, "idle"),
    ("FR", "Léo M.", "Freelancer", "standard", 1, None, "active", .9, .88, .07, .94, None),

    ("PT", "Beatriz C.", "Freelancer", "studio", -9, None, "active", 1.4, .93, .05, 1.04, None),
    ("PT", "Rafael S.", "Freelancer", "pro", -6, None, "active", 1.1, .91, .06, 1.00, None),
    ("PT", "Tiago A.", "Freelancer", "standard", -3, None, "active", 1.0, .88, .07, .95, None),
    ("PT", "Marina L.", "Freelancer", "standard", 10, None, "trial", 2.2, .96, .03, .95, None),

    ("HI", "Aarav M.", "Freelancer", "studio", -8, None, "active", 1.3, .92, .05, 1.04, None),
    ("HI", "Diya S.", "Freelancer", "pro", -6, None, "active", 1.1, .90, .06, 1.00, None),
    ("HI", "Kabir N.", "Freelancer", "standard", -3, None, "active", 1.0, .88, .07, .95, None),
    ("HI", "Anika R.", "Freelancer", "standard", 2, None, "active", .9, .87, .07, .95, None),

    ("KO", "Seo-yeon L.", "Freelancer", "studio", -8, None, "active", 1.2, .93, .05, 1.05, None),
    ("KO", "Min-jun P.", "Freelancer", "pro", -6, None, "active", 1.6, .91, .05, 1.02, "late_ramp"),
    ("KO", "Do-hyun C.", "Freelancer", "standard", -2, None, "active", 1.0, .89, .06, .96, None),

    ("IT", "Giulia R.", "Freelancer", "studio", -9, None, "active", 1.3, .93, .05, 1.04, None),
    ("IT", "Matteo C.", "Freelancer", "pro", -6, None, "active", 1.1, .91, .06, 1.00, None),
    ("IT", "Elena F.", "Freelancer", "standard", -2, None, "active", 1.0, .89, .07, .95, None),

    ("PL", "Kasia N.", "Freelancer", "studio", -8, None, "active", 1.3, .92, .05, 1.02, None),
    ("PL", "Piotr W.", "Freelancer", "standard", -4, 9, "paused", 1.0, .80, .12, .95, None),
    ("PL", "Zofia B.", "Freelancer", "standard", 1, None, "active", 1.0, .89, .07, .95, None),
]

REWORK_SHARE = 0.30  # each customer revision costs 30% of the original talent cost


def pick(rng, pairs):
    r, acc = rng.random(), 0.0
    for key, p in pairs:
        acc += p
        if r < acc:
            return key
    return pairs[-1][0]


def clamp(x, lo, hi):
    return max(lo, min(hi, x))


def build(seed):
    rng = random.Random(seed)
    langs = {l[0]: l for l in LANGS}
    talent = []
    for i, t in enumerate(T):
        (lang, name, ttype, tier, join, end, status, weight, fp, late, rate, profile) = t
        talent.append(dict(id="T-%04d" % (1001 + i), lang=lang, name=name, type=ttype, tier=tier,
                           join_week=join, end_week=end, status=status, weight=weight, fp=fp,
                           late=late, rate=rate, profile=profile))
    by_lang = {}
    for t in talent:
        by_lang.setdefault(t["lang"], []).append(t)

    orders = []
    oid = 50000
    for w in range(1, N_WEEKS + 1):
        week_start = FIRST_MONDAY + dt.timedelta(days=7 * (w - 1))
        for code, _n, base, growth, pmult, cmult, util, rev_extra in LANGS:
            n = int(round(base * growth ** (w - 1) * (0.92 + 0.16 * rng.random())))
            stress = max(0.0, util - 0.85)  # an over-stretched language runs late more often
            for _ in range(n):
                tier = pick(rng, TIER_MIX)
                product, _s, prod_mult, mu, sigma = PRODUCTS[0]
                r, acc = rng.random(), 0.0
                for p in PRODUCTS:
                    acc += p[1]
                    if r < acc:
                        product, _s, prod_mult, mu, sigma = p
                        break
                minutes = int(clamp(round(math.exp(rng.gauss(mu, sigma))), 2, 150))

                pool = []
                for t in by_lang[code]:
                    if t["join_week"] > w or (t["end_week"] is not None and w > t["end_week"]):
                        continue
                    if t["profile"] == "idle" and w > 7:
                        continue
                    if TIER_RANK[t["tier"]] < TIER_RANK[tier]:
                        continue
                    wt = t["weight"] * (1.5 if t["tier"] == tier else 1.0)
                    if t["status"] == "trial":
                        wt *= 0.6
                    pool.append((t, wt))
                total = sum(x[1] for x in pool)
                r, acc, chosen = rng.random() * total, 0.0, pool[-1][0]
                for t, wt in pool:
                    acc += wt
                    if r < acc:
                        chosen = t
                        break
                t = chosen

                # --- quality
                fp_p = t["fp"]
                if t["profile"] == "falling_qc" and w > 7:
                    fp_p = 0.93 - (0.93 - 0.35) * (w - 7) / 5.0
                qc_fp = 1 if rng.random() < fp_p else 0
                rev_p = (0.07 if qc_fp else 0.25) + rev_extra
                rev_roll = rng.random()
                revisions = 0 if rev_roll >= rev_p else (1 if rng.random() < 0.8 else 2)

                # --- turnaround
                late_p = t["late"] * 0.7 * (1 + 4.0 * stress)
                if t["profile"] == "late_ramp" and w > 5:
                    late_p = 0.06 + 0.50 * (w - 5) / 7.0
                if w == 6:
                    late_p += 0.07  # a one-off bad week for everyone
                sla = TIERS[tier][1]
                if rng.random() < late_p:
                    frac = 1.03 + abs(rng.gauss(0, 0.22))
                else:
                    frac = clamp(rng.gauss(0.60, 0.15), 0.18, 0.99)
                turnaround = round(sla * frac, 1)
                on_time = 1 if turnaround <= sla else 0

                _tn, _sla, base_price, base_cost, _tm = TIERS[tier]
                price = round(base_price * pmult * prod_mult, 2)
                cost = round(base_cost * cmult * t["rate"] * prod_mult, 2)
                day = int(rng.random() * 5)
                oid += 1
                orders.append(dict(id="O-%d" % oid, week=w,
                                   date=(week_start + dt.timedelta(days=day)).isoformat(),
                                   lang=code, tier=tier, product=product, minutes=minutes,
                                   talent=t["id"], price_pm=price, cost_pm=cost, sla_h=sla,
                                   turnaround_h=turnaround, on_time=on_time, qc_fp=qc_fp,
                                   revisions=revisions))

    # Capacity is set from each person's recent load so every language lands near its target
    # utilisation (JP deliberately short, PT tight, the rest comfortable).
    last4 = {}
    for o in orders:
        if o["week"] > N_WEEKS - 4:
            last4[o["talent"]] = last4.get(o["talent"], 0) + o["minutes"]
    for code, group in by_lang.items():
        util = langs[code][6]
        caps = []
        for t in group:
            load = last4.get(t["id"], 0) / 4.0
            if load > 0:
                jitter = 0.9 + 0.2 * rng.random()
                t["cap"] = load / (util * jitter)
                caps.append(t["cap"])
        peer = sorted(caps)[len(caps) // 2]
        for t in group:
            if "cap" not in t:  # idle / paused: nominal capacity of a typical peer
                t["cap"] = peer * 0.8
            if t["status"] == "trial":
                t["cap"] = min(t["cap"], peer * 0.7)
            t["cap"] = int(round(t["cap"] / 10.0) * 10)

    return talent, orders


def write(out_dir, seed):
    talent, orders = build(seed)
    os.makedirs(out_dir, exist_ok=True)
    today_week_end = FIRST_MONDAY + dt.timedelta(days=7 * N_WEEKS - 1)

    t_cols = ["id", "name", "type", "language", "tier", "status", "join_week", "end_week",
              "weekly_capacity_min", "rate_factor"]
    with open(os.path.join(out_dir, "talent.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(t_cols)
        for t in talent:
            w.writerow([t["id"], t["name"], t["type"], t["lang"], t["tier"], t["status"],
                        t["join_week"], "" if t["end_week"] is None else t["end_week"],
                        t["cap"], t["rate"]])

    o_cols = ["id", "week", "date", "language", "tier", "product", "minutes", "talent_id",
              "price_per_min", "cost_per_min", "sla_hours", "turnaround_hours", "on_time",
              "qc_first_pass", "customer_revisions"]
    with open(os.path.join(out_dir, "orders.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(o_cols)
        for o in orders:
            w.writerow([o["id"], o["week"], o["date"], o["lang"], o["tier"], o["product"],
                        o["minutes"], o["talent"], o["price_pm"], o["cost_pm"], o["sla_h"],
                        o["turnaround_h"], o["on_time"], o["qc_fp"], o["revisions"]])

    bundle = {
        "meta": {
            "fictional": True,
            "label": "FICTIONAL DATA - generated by scripts/generate_data.py, seed %d" % seed,
            "seed": seed,
            "rework_share": REWORK_SHARE,
            "first_monday": FIRST_MONDAY.isoformat(),
            "last_day": today_week_end.isoformat(),
        },
        "languages": [{"code": l[0], "name": l[1]} for l in LANGS],
        "tiers": [{"id": k, "name": v[0], "sla_hours": v[1], "target_margin": v[4]}
                  for k, v in TIERS.items()],
        "weeks": [{"id": i + 1, "start": (FIRST_MONDAY + dt.timedelta(days=7 * i)).isoformat()}
                  for i in range(N_WEEKS)],
        "talent": [{"id": t["id"], "name": t["name"], "type": t["type"], "lang": t["lang"],
                    "tier": t["tier"], "status": t["status"], "join_week": t["join_week"],
                    "end_week": t["end_week"], "capacity": t["cap"]} for t in talent],
        "order_columns": ["id", "week", "date", "lang", "tier", "product", "minutes", "talent",
                          "price_pm", "cost_pm", "sla_h", "turnaround_h", "on_time", "qc_fp",
                          "revisions"],
        "orders": [[o["id"], o["week"], o["date"], o["lang"], o["tier"], o["product"],
                    o["minutes"], o["talent"], o["price_pm"], o["cost_pm"], o["sla_h"],
                    o["turnaround_h"], o["on_time"], o["qc_fp"], o["revisions"]] for o in orders],
    }
    with open(os.path.join(out_dir, "data.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("// FICTIONAL DATA. Generated by scripts/generate_data.py - do not edit by hand.\n")
        f.write("window.MARKETPLACE_DATA = ")
        json.dump(bundle, f, separators=(",", ":"), ensure_ascii=False)
        f.write(";\n")
    print("wrote %d talent, %d orders (seed %d)" % (len(talent), len(orders), seed))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--seed", type=int, default=SEED)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data"))
    a = ap.parse_args()
    write(os.path.abspath(a.out), a.seed)
