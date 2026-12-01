#!/usr/bin/env python3
"""RUBICON data prep.

Reads ../viz_export (CSV/JSON from the recoverability pipeline) and writes
compact JSON for the browser app into ./data, plus scene thumbnails into
./assets/thumbs. Standard library only.

    python3 prep.py                 # default: ../viz_export
    python3 prep.py /path/to/viz_export
"""
import csv, gzip, json, os, re, shutil, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "viz_export"))
OUT = os.path.join(HERE, "data")
THUMB_OUT = os.path.join(HERE, "assets", "thumbs")
TRAJ_STRIDE = 3          # keep every 3rd step of each branch path
R = lambda v, d=3: None if v is None else round(v, d)

MOVABLE = ("mug", "moka_pot", "bowl", "soup", "juice", "cheese", "butter",
           "milk", "sauce", "pudding", "book")


def num(s, f=float):
    return None if s in ("", None) else f(float(s))


def contact_class(obj):
    if obj in ("", "none", None):
        return 0                       # nothing in the gripper
    if any(k in obj for k in MOVABLE):
        return 1                       # holding / touching a movable object
    return 2                           # touching a fixture (table, cabinet, stove…)


def read(name):
    with open(os.path.join(SRC, name), newline="") as f:
        return list(csv.DictReader(f))


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(THUMB_OUT, exist_ok=True)

    eps = read("episodes.csv")
    rec = read("recoverability.csv")
    br = read("branches.csv")
    steps = read("steps.csv")

    # recoverability per episode
    rec_by = defaultdict(list)
    for r in rec:
        rec_by[r["episode_id"]].append({
            "t": int(r["branch_t"]), "n": int(r["n"]),
            "pf": R(num(r["p_success_fresh"])), "lf": R(num(r["ci_low_fresh"])), "hf": R(num(r["ci_high_fresh"])),
            "pb": R(num(r["p_success_budget"])), "lb": R(num(r["ci_low_budget"])), "hb": R(num(r["ci_high_budget"])),
        })
    for v in rec_by.values():
        v.sort(key=lambda d: d["t"])

    # seed-level outcomes
    seeds_by = defaultdict(lambda: defaultdict(list))
    for b in br:
        seeds_by[b["episode_id"]][int(b["branch_t"])].append({
            "s": int(b["branch_seed"]), "ok": int(b["success"]), "okb": int(b["success_budget"]),
            "len": num(b["steps_to_end"], int), "dist": R(num(b["final_dist"])),
        })

    # base rollout steps
    steps_by = defaultdict(list)
    for s in steps:
        steps_by[s["episode_id"]].append([
            int(s["t"]), R(num(s["ee_x"])), R(num(s["ee_y"])), R(num(s["ee_z"])),
            R(num(s["gripper"]), 4), contact_class(s["contact_obj"]), s["contact_obj"],
            R(num(s["failure_score"]), 4),
        ])
    for v in steps_by.values():
        v.sort(key=lambda d: d[0])

    # thumbnails (prefer *_clean)
    thumbs_by = defaultdict(dict)
    tdir = os.path.join(SRC, "thumbs")
    if os.path.isdir(tdir):
        for fn in sorted(os.listdir(tdir)):
            m = re.match(r"(libero_10_task\d+_ep\d+)_(\d+)_(.+?)(_clean)?\.png$", fn)
            if not m:
                continue
            ep, t, label, clean = m.group(1), int(m.group(2)), m.group(3), bool(m.group(4))
            key = t
            if key in thumbs_by[ep] and not clean:
                continue
            shutil.copy2(os.path.join(tdir, fn), os.path.join(THUMB_OUT, fn))
            thumbs_by[ep][key] = {"t": t, "label": label.replace("_", " "), "file": "assets/thumbs/" + fn}

    out_eps = []
    for e in eps:
        eid = e["episode_id"]
        onset = num(e["snapped_onset_t"], int)
        rows = rec_by.get(eid, [])
        d = {
            "id": eid, "task": int(e["task_id"]), "init": int(e["init_idx"]),
            "success": int(e["success"]), "length": int(e["length"]),
            "onset": onset, "rawOnset": num(e["raw_onset_t"], int),
            "ftype": e["failure_type"] or None, "rq1": e["rq1_kind"] or None,
            "pnr": num(e["point_of_no_return"], int), "alarm": num(e["detector_alarm_t"], int),
            "lag": num(e["lag"], int), "branched": bool(rows),
        }
        if rows:
            d["rec"] = rows
            d["seeds"] = {str(t): sorted(v, key=lambda x: x["s"]) for t, v in seeds_by[eid].items()}
            for key in ("pf", "pb"):
                pre = any(r[key] > 0 for r in rows if r["t"] < onset)
                post = any(r[key] > 0 for r in rows if r["t"] >= onset)
                d["rerun_" + key] = "after" if post else ("before" if pre else "never")
            d["p0f"] = rows[0]["pf"] if rows[0]["t"] == 0 else None
            d["p0b"] = rows[0]["pb"] if rows[0]["t"] == 0 else None
            d["maxpf"] = max(r["pf"] for r in rows)
            d["maxpb"] = max(r["pb"] for r in rows)
            d["openWindow"] = rows[-1]["pf"] > 0
            pos = [r["t"] for r in rows if r["pf"] > 0]
            d["lastRecoverable"] = max(pos) if pos else None
        d["steps"] = steps_by.get(eid, [])
        if eid in thumbs_by:
            d["thumbs"] = sorted(thumbs_by[eid].values(), key=lambda x: x["t"])
        out_eps.append(d)

    tasks = {}
    for e in eps:
        tasks[int(e["task_id"])] = e["task_language"]

    data = {
        "source": SRC.split(os.sep)[-1],
        "horizon": 520,
        "tasks": [tasks[k] for k in sorted(tasks)],
        "episodes": out_eps,
    }
    with open(os.path.join(OUT, "rubicon.json"), "w") as f:
        json.dump(data, f, separators=(",", ":"))

    # branch trajectories: {ep: {branch_t: {seed: [[t,x,y,z,g],...]}}}
    traj = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    path = os.path.join(SRC, "branch_traj.csv.gz")
    if os.path.exists(path):
        with gzip.open(path, "rt", newline="") as f:
            for row in csv.DictReader(f):
                seq = traj[row["episode_id"]][row["branch_t"]][row["branch_seed"]]
                t = int(row["t"])
                seq.append([t, R(num(row["ee_x"])), R(num(row["ee_y"])), R(num(row["ee_z"])), R(num(row["gripper"]), 4)])
        for ep in traj.values():
            for bt in ep.values():
                for sd, seq in bt.items():
                    seq.sort(key=lambda d: d[0])
                    bt[sd] = seq[::TRAJ_STRIDE] + ([seq[-1]] if (len(seq) - 1) % TRAJ_STRIDE else [])
    with open(os.path.join(OUT, "traj.json"), "w") as f:
        json.dump(traj, f, separators=(",", ":"))

    n_b = sum(1 for e in out_eps if e["branched"])
    print(f"episodes={len(out_eps)} branched={n_b} thumbs={sum(len(v) for v in thumbs_by.values())}")
    for fn in ("rubicon.json", "traj.json"):
        print(fn, round(os.path.getsize(os.path.join(OUT, fn)) / 1e6, 2), "MB")


if __name__ == "__main__":
    main()
