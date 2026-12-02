# RUBICON

**When is a failing robot still worth rescuing — and do our failure signals know?**

RUBICON is an interactive visualization for closed-loop branching data of a vision-language-action (VLA) robot policy.
25 failed OpenVLA-7B rollouts on LIBERO-10 (a stratified random sample of 57 failures) were rewound to 221 saved simulator states and re-run 4 times from each (884 closed-loop re-runs).
The interface aligns every failed rollout at its failure start, shows the **last observed rescue** (the last tested rewind point where at least one re-run succeeded), and overlays the open-loop recovery label and the failure-score alarm so that disagreements with the re-run outcomes stand out.
It reports what was observed at the tested rewind points; it does not establish a single irreversible boundary.

Information Visualization term project (Fall 2026, Sungkyunkwan University), Theme 1: VIS + AI.

**Live demo:** https://syrayunji.github.io/RUBICON/

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk will not load the data; serve the folder.
The layout reflows for laptop (about 1280–1600 px wide) and wide screens; no browser zoom is needed.

## Files

| File | Role |
|---|---|
| `index.html`, `main.js`, `style.css` | Interface (D3.js v7, bundled in `assets/vendor/`) |
| `prep.py` | Converts the experiment CSVs into `data/rubicon.json` and `data/traj.json` (Python standard library only) |
| `data/` | Rollouts, rescue rates, seed outcomes, subsampled re-run paths |
| `assets/thumbs/` | Scene key frames for three rollouts (frames from re-runs are labelled) |

## Views

- **Finding cards** — four findings computed from the data at run time; each card sets the views to show its evidence.
- **Rescue rate around failure start** — mean rescue rate per failure type (each rollout weighted equally), fresh budget vs. time left. Brushing τ highlights that range in the rescue windows and re-sorts the rows.
- **Open-loop label vs. re-run outcome** — never / t=0 only / before start / after start; click a cell to filter.
- **Where the 25 come from** — all 100 rollouts by task; click a task or failure type to filter.
- **Rescue windows** — one row per failed rollout, grouped by failure type: gripper contact, failure start, last observed rescue, alarm, and the rescue rate of every rewind point aligned at failure start.
- **Rollout timeline**, **re-run paths**, **scene** — details on demand for the selected rollout.

## Definitions

- **Rescue rate**: share of 4 re-runs that succeed after rewinding to step t. *Fresh*: each re-run gets a new 520-step budget. *Time left*: the same re-runs judged against 520 − t steps.
- **Last observed rescue**: last rewind point t > 0 with at least one successful re-run under the selected budget; *still open* if the last tested point still succeeds.
- **Failure start**: heuristic onset snapped to the nearest saved rewind point (timeouts: 519 → 510).

## AI usage

The interface code and `prep.py` were written with Claude (Anthropic) from the author's design and data, then tested and revised. See the report for details.
