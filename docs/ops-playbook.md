# Marketplace ops playbook

A short, practical playbook for running the supply, quality and turnaround of a voice and audio productions marketplace. It goes with the [dashboard](../README.md), and the numbers in it are the same thresholds the dashboard uses.

This is a fictional marketplace, and the playbook is my own starting point, not a copy of any company's process. I'd tune every number against real history.

## 1. Onboarding and vetting

The goal is to add capacity without lowering the quality bar. Treat it as a funnel and measure each stage.

**Funnel stages:** applied → screened → audition → paid test project → trial → active.

**Screen (10 minutes, pass or fail)**
- [ ] Language and accent match the need. Native or near-native for the target language.
- [ ] Demo reel or samples are recent and relevant to the work (dubbing, audiobook or voice design).
- [ ] Recording setup: quiet room, usable microphone, can deliver clean files in the required format.
- [ ] Availability: hours per week they can really commit, and time zone overlap with the queue.
- [ ] Rate expectation is inside the band for the tier they would join.

**Audition and paid test project**
- [ ] Same script for every candidate in a language, so scores are comparable.
- [ ] Score with the QC rubric below, using two reviewers, with at least one native speaker.
- [ ] Pay for the test. It respects people's time and widens the pool.
- [ ] Pass bar: no critical defect, and 4 out of 5 or better on accuracy, pronunciation and performance.

**Trial (first 8 or more orders)**
- [ ] Start with Standard-tier orders and a shorter queue.
- [ ] Every trial delivery gets a full QC review, not a spot check.
- [ ] Review at 8 orders. Promote when QC first-pass is at least 90% and on-time is at least 90%. This is the rule behind the "Promote to active" action. Extend or release otherwise.
- [ ] Give feedback in writing after the first 3 orders.

**Active and tier changes**
- [ ] Move up a tier after sustained results, for example a Pro-level score over 8 weeks.
- [ ] Capture capacity (hours per week), languages, specialities and time off in the roster. Capacity numbers are only as good as this data.
- [ ] Archive people who go quiet for 4 weeks, after asking them. Honest rosters make honest capacity numbers.

**Recruiting rhythm:** recruit ahead of demand, not after. The dashboard flags a language above 85% capacity used. By then the hire is already late, because vetting takes weeks. I would also watch demand growth per language so I can start the funnel before the flag.

## 2. QC rubric

Score each delivery on the same short rubric. Each core criterion gets 1 to 5. A critical defect is an automatic fail whatever the scores.

| Criterion | What good looks like | Critical defect (auto-fail) |
| --- | --- | --- |
| **Accuracy** | Matches the script or approved translation. Nothing added, dropped or changed. | Missing or wrong content, wrong name or number. |
| **Pronunciation** | Names, brand terms and loan words are right. Follows the customer's pronunciation guide. | Repeated mispronunciation of key terms. |
| **Performance** | Natural, fits the character or narrator, consistent energy, no robotic reading. | Wrong tone for the brief, wrong voice for the character. |
| **Timing and sync** | (Dubbing) lines fit the picture and the pauses. (Audiobook) pace is steady and chapter breaks are clean. | Lines clearly out of sync, or cut off. |
| **Audio technical** | Clean, consistent levels, no clipping, noise, mouth clicks or room echo. Meets the file spec. | Distortion, dropouts, wrong file format or sample rate. |
| **Consistency** | Same voice, level and room tone across the whole job and across sessions. | Obvious change of voice or room between takes. |

**Pass for first-pass purposes:** no critical defect and at least 4 out of 5 on accuracy, pronunciation and performance. Everything else is logged and coached but doesn't fail the order.

**Practice**
- Log the reason for every fail and every customer revision using a fixed list. The revision reasons are what feed back into the brief, and the dashboard's "Refresh the QC brief" action points at them.
- Calibrate reviewers monthly. Everyone scores the same 5 deliveries and we discuss differences.
- Sample more when risk is higher: trial talent (100%), a falling trend (last 10 deliveries), a new customer or a new language.
- Keep a short pronunciation and style guide per customer and per language. It prevents more revisions than anything else.

## 3. SLA and escalation rules

| Tier | SLA (order to delivery) | Typical use |
| --- | --- | --- |
| Standard | 96 hours | Straightforward content, flexible deadline. |
| Pro | 72 hours | Higher polish, more demanding customers. |
| Studio | 48 hours | Premium, most senior talent, tightest turnaround. |

**Early warning, before an order is late**
- At 60% of the SLA clock with no draft in QC, the order manager checks in with the talent.
- At 80% with nothing delivered, move to a backup talent or split the order. Tell the customer if the date is at risk. Don't wait for the miss.

**When something is late**
1. The order owner tells the customer straight away, with a new date.
2. Log the cause: talent, QC rework, unclear brief, tooling or capacity.
3. If it was a capacity problem, it goes into the recruiting plan.

**Escalation ladder**

| Trigger | Action | Owner |
| --- | --- | --- |
| One person's on-time rate below 80% over 10 or more orders, and well under their language | Talk to them, cap the queue, move urgent orders | Producer / ops |
| A language's on-time rate below 90% over 20 or more orders | Escalate dispatch, line up a backup vendor, review the queue daily | Ops lead |
| A person's QC first-pass down 10 points or more and below 80% | Pause new orders, review the last 10 deliveries, decide: retrain, reduce tier or retire | Ops lead + QC reviewer |
| A language above 100% capacity | Recruit now, rebalance orders, consider a temporary delivery-time quote | Ops lead |
| Repeated misses for the same customer | Account review with sales and the production manager | Ops lead + sales |

**Tone with talent:** these are people with other options. Pause with a clear reason, a way back, and quick payment for work already done.

## 4. Pricing review cadence

Price is the marketplace's third lever with supply and quality, and it should be looked at on a schedule, not when margin is already gone.

**Weekly (10 minutes):** look at net margin by language and tier. Flag any cell 5 or more points under its tier target.

**Monthly (the main review):**
- [ ] Net margin by tier and by language, against target (Standard 42%, Pro 44%, Studio 48% in the demo).
- [ ] Talent rates paid per language and tier. Where rates have risen, check that prices followed.
- [ ] Rework cost. High revision rates are a hidden cost, and the net margin figure includes them.
- [ ] Capacity pressure. A language running above capacity can carry a higher price, a surcharge for fast delivery, or both.
- [ ] Win and loss notes from sales. Is price the reason, or is it turnaround or quality?

**Decision rules**
- Margin gap of 5 points or more over at least 15 orders: review. The dashboard shows the price rise that would close the gap.
- Prefer a targeted change (one language, one tier) over a blanket one.
- When raising prices, protect the quality tier first, give customers notice, and watch order volume for 4 weeks.
- When cutting talent rates is the idea, check the effect on first-pass quality and on-time first. Cheap supply that fails QC costs more.

**Quarterly:** review the tier definitions and SLAs. Move the thresholds if the history says they're wrong.

## 5. Weekly operating rhythm

| When | What | Output |
| --- | --- | --- |
| Monday | Read the ops actions and the flagged scorecard. Pick the top three. | An owner and a date for each action. |
| Tuesday to Thursday | Talk to flagged talent, run QC reviews, move at-risk orders, work the recruiting funnel. | Actions closed or escalated. |
| Friday | Weekly trend review, compare with last week. | Short note: what moved, what didn't, what's next. |
| Monthly | Pricing review, vetting funnel review, QC rubric calibration. | Changes to prices, thresholds, or the rubric. |

## 6. What I'd automate

- The dashboard itself, refreshed daily from the order system.
- Alerts when a language crosses 85% capacity or a person trips a flag, so nobody has to wait for Monday.
- Roster hygiene: prompt people to confirm their availability monthly.
- Revision reasons captured as a dropdown, not free text, so the QC brief can be improved with data.
- A dispatch rule that weights reliability, tier and current load. A first version could be a short script, then a proper function built with engineering.
