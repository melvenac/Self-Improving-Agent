# T-334 second look: recall trigger arms, primary outcome

**This is a second look, not a second primary reading** (plan rule: one reading of the primary; a later look says so).
Read s179, 2026-11-30 ~04:22Z, by Atlas, with the same script and no edits: `docs/loops/t334/t334-read.cjs`, `gate` mode
first, then `read`. Read-only on the live `knowledge-v2.db`; the parser self-tests passed.

**The data is cumulative.** It covers 2026-11-02T11:04:52Z to 2026-11-30T04:21:53Z and so includes every draw from
reading 1 (`docs/loops/t334-reading-1.md`). This is not an independent replication. It is reading 1 with about 1.7x the
primary draws.

## Gate

| | primary (`match:`/`error-match:`) | path | element (excluded) |
|---|---|---|---|
| injected | 180 | 25 | 8 |
| withheld | 179 | 27 | 3 |

There are 359 primary-class draws (reading 1: 215) and 422 draws in all, from 16,769 fires. No session-entry pair
appears in both arms.

## Result

| Measure | injected | withheld | diff (inj − wh) | session-cluster bootstrap 95% CI |
|---|---|---|---|---|
| **Primary:** later `match:`/`error-match:` naming the entry | 101/180 (56.1%) | 110/179 (61.5%) | −5.3 pts | [−14.9, +4.5] (82 sessions) |
| Primary without entry 299 | 101/180 | 110/179 | −5.3 pts | [−14.9, +4.5] |
| Secondary: `error-match:` only | 0/180 | 0/179 | 0 | (none observed) |
| Secondary: `path-match:` (path draws only) | 19/25 (76.0%) | 22/27 (81.5%) | −5.5 pts | [−31.4, +15.8] (27 sessions) |

Reading 1 for comparison: primary 57/106 (53.8%) vs 67/109 (61.5%), −7.7 pts, CI [−20.8, +9.1] over 52 sessions.

## What it says

- **The CI includes 0, so there is no detectable difference at this n.** That is not the same as no effect. Per the plan,
  nothing changes on this result alone.
- The point estimate stays on the same side as in reading 1: the pattern recurs slightly less after an injection. The
  interval has narrowed from about 30 pts wide to about 19. It now rules out the injected arm recurring more than about
  4.5 pts above withheld. A reduction of up to about 15 pts is still possible.
- **Limit 1 still applies:** a re-match measures whether the command shape recurred, not whether the mistake did. A
  lower rate is also consistent with work ending sooner after an injection.
- Entry 299 still has no primary draws, so removing it changes nothing. The top injected primary entries are 697 (25),
  710 (13), 816 (10), 766 (8) and 780 (8).
- `error-match:` again had 0 later hits in either arm. As reading 1 said, it cannot be read at any n the arm will reach.

## Open

The arm ruling is Aaron's: keep the arm at 0.5 or end it. Ruled 11-30 by Aaron in Atlas's window: end the arm, inject all (withhold_fraction 0).
