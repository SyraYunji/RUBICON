# RUBICON

**When is a failing robot still worth rescuing — and do our failure signals know?**

RUBICON is an interactive visualization for closed-loop branching data of a vision-language-action (VLA) robot policy.
25 failed OpenVLA-7B rollouts on LIBERO-10 were rewound to 221 earlier simulator states and re-run 4 times each (884 re-runs).
The interface aligns every failed rollout at its failure start, shows where its rescue window closes, and overlays the open-loop recovery label and the failure-score alarm so that disagreements with the closed-loop ground truth stand out.

Information Visualization term project (Fall 2026, Sungkyunkwan University), Theme 1: VIS + AI.

**Live demo:** https://syrayunji.github.io/RUBICON/

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk will not load the data; serve the folder.
Best viewed at 1600 × 1000 or larger (zoom the browser to 80–90% on a laptop).

## Files

| File | Role |
|---|---|
| `index.html`, `main.js`, `style.css` | Interface (D3.js v7, bundled in `assets/vendor/`) |
| `prep.py` | Converts the experiment CSVs into `data/rubicon.json` and `data/traj.json` (Python standard library only) |
| `data/` | Rollouts, rescue rates, seed outcomes, subsampled re-run paths |
| `assets/thumbs/` | Scene key frames for three rollouts |

## Views

- **Finding cards** — four findings computed from the data at run time; each card sets the views to show its evidence.
- **Rescue windows** — one row per failed rollout: gripper contact, failure start, last chance, alarm, and the rescue rate of every rewind point aligned at failure start.
- **Rescue rate around failure start** — mean rescue rate per failure type, fresh budget vs. time left; brush τ to filter.
- **Open-loop label vs. re-run outcome** — where the open-loop label is contradicted.
- **Rollout timeline**, **re-run paths**, **scene** — details on demand for one rollout.

## AI usage

The interface code and `prep.py` were written with Claude (Anthropic) from the author's design and data, then tested and revised. See the report for details.
