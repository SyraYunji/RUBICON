/* RUBICON — overview → filter → details for VLA failure recoverability.
   D3 v7, no build step. Data: data/rubicon.json, data/traj.json (from prep.py). */
(() => {
"use strict";

// ---------- encodings ----------
const FT = ["drop", "wrong_object", "timeout"];
const FT_LABEL = { drop: "drop", wrong_object: "wrong object", timeout: "timeout" };
const FT_COLOR = { drop: "#D85A30", wrong_object: "#7F77DD", timeout: "#1D9E75" };
const RQ1 = ["immediate", "local", "upstream", "unrecoverable"];
const RERUN = ["never", "before", "after"];
const RERUN_LABEL = { never: "never recovers", before: "only before onset", after: "recovers after onset" };
const SUCCESS_FILL = "#d9d7cf";
const CONTACT_COLOR = ["#ffffff00", "#3c3b37", "#b9b6ab"];       // none, movable object, fixture
const CONTACT_LABEL = ["nothing", "holding an object", "touching a fixture"];
const pColor = d3.scaleLinear().domain([0, 0.25, 0.5, 0.75, 1])
  .range(["#ebe9e3", "#9ec5f4", "#5598e7", "#256abf", "#0d366b"]).clamp(true);
const pText = p => (p >= 0.5 ? "#fff" : "#0b0b0b");
const TAU_BINS = d3.range(-60, 61, 10);                          // 13 bins
const COLS = ["t0", "early", ...TAU_BINS];
const short = id => id.replace("libero_10_task", "T").replace("_ep", " · ep");
const fmtP = p => (p == null ? "–" : p.toFixed(2));

// ---------- state ----------
const S = {
  budget: false,               // false = fresh 520, true = time left
  f: { task: null, ftype: null, rq1: null, rerun: null },
  tau: null,                   // [lo, hi] brushed in O2
  sel: null,                   // selected episode id
  bt: null,                    // selected branch time
  slider: 0,
  hover: null,
  sort: "onset",
  finding: null,
};
const pk = () => (S.budget ? "pb" : "pf");
const lk = () => (S.budget ? "lb" : "lf");
const hk = () => (S.budget ? "hb" : "hf");
const rk = () => (S.budget ? "rerun_pb" : "rerun_pf");

let DATA, EPS, BR, TRAJ = null, BY = new Map();

// ---------- tooltip ----------
const tip = d3.select("#tooltip");
function showTip(ev, html) {
  tip.html(html).style("display", "block");
  const w = tip.node().offsetWidth, h = tip.node().offsetHeight;
  let x = ev.pageX + 14, y = ev.pageY + 12;
  if (x + w > window.scrollX + window.innerWidth - 8) x = ev.pageX - w - 14;
  if (y + h > window.scrollY + window.innerHeight - 8) y = ev.pageY - h - 12;
  tip.style("left", x + "px").style("top", y + "px");
}
const hideTip = () => tip.style("display", "none");

// ---------- filtering ----------
function passes(e, skip = []) {
  const f = S.f;
  if (f.task != null && !skip.includes("task") && e.task !== f.task) return false;
  if (f.ftype && !skip.includes("ftype") && e.ftype !== f.ftype) return false;
  if (f.rq1 && !skip.includes("rq1") && e.rq1 !== f.rq1) return false;
  if (f.rerun && !skip.includes("rerun") && e[rk()] !== f.rerun) return false;
  return true;
}
const filteredBranched = (skip) => BR.filter(e => passes(e, skip));

function setFilter(key, val) {
  S.f[key] = S.f[key] === val ? null : val;
  if (S.sel && !passes(BY.get(S.sel))) { /* keep detail visible, but flag */ }
  renderAll();
}

// ---------- chips ----------
function renderChips() {
  const items = [];
  if (S.f.task != null) items.push(["task", `Task ${S.f.task}`]);
  if (S.f.ftype) items.push(["ftype", FT_LABEL[S.f.ftype]]);
  if (S.f.rq1) items.push(["rq1", `RQ1: ${S.f.rq1}`]);
  if (S.f.rerun) items.push(["rerun", `re-run: ${RERUN_LABEL[S.f.rerun]}`]);
  if (S.tau) items.push(["tau", `τ ∈ [${S.tau[0]}, ${S.tau[1]}]`]);
  const c = d3.select("#chips").html("");
  if (!items.length) { c.append("span").attr("class", "chip-empty").text("No filter · all 25 failed rollouts"); return; }
  items.forEach(([k, label]) => c.append("button").attr("class", "chip").text(label + "  ×")
    .on("click", () => { if (k === "tau") { S.tau = null; clearBrush(); } else S.f[k] = null; renderAll(); }));
  c.append("button").attr("class", "chip clear").text("clear all")
    .on("click", () => { S.f = { task: null, ftype: null, rq1: null, rerun: null }; S.tau = null; S.finding = null; clearBrush(); renderAll(); });
}

// =====================================================================
// O1 Population — unit chart, task columns
// =====================================================================
function renderO1() {
  const svg = d3.select("#o1-svg");
  const cell = 13, gap = 2, colW = 28, m = { t: 16, l: 4, b: 30 };
  const maxN = d3.max(d3.rollup(EPS, v => v.length, d => d.task).values());
  const H = m.t + maxN * (cell + gap) + m.b, W = m.l + 10 * colW;
  svg.attr("width", W).attr("height", H).html("");
  const base = m.t + maxN * (cell + gap);

  const byTask = d3.group(EPS, d => d.task);
  for (let t = 0; t < 10; t++) {
    const list = (byTask.get(t) || []).slice().sort((a, b) =>
      (b.branched - a.branched) || ((1 - b.success) - (1 - a.success)) || FT.indexOf(a.ftype) - FT.indexOf(b.ftype));
    // successes at bottom, failures stacked above (branched first, closest to baseline of failures)
    const fails = list.filter(d => !d.success), succ = list.filter(d => d.success);
    const ordered = [...succ, ...fails.filter(d => !d.branched), ...fails.filter(d => d.branched)];
    const g = svg.append("g").attr("transform", `translate(${m.l + t * colW},0)`);
    g.append("rect").attr("class", "clickable").attr("x", -2).attr("y", m.t - 4).attr("width", colW - 4)
      .attr("height", base - m.t + 26).attr("rx", 5)
      .attr("fill", S.f.task === t ? "rgba(42,120,214,.10)" : "transparent")
      .on("click", () => setFilter("task", t))
      .on("mousemove", ev => showTip(ev, `<b>Task ${t}</b><br>${DATA.tasks[t]}<br><span class="muted">${succ.length} solved · ${fails.length} failed · ${fails.filter(d => d.branched).length} branched</span>`))
      .on("mouseleave", hideTip);
    ordered.forEach((d, i) => {
      const y = base - (i + 1) * (cell + gap);
      const on = !anyEpFilter() ? true
        : d.success ? false
        : d.branched ? passes(d)
        : S.f.rq1 == null && S.f.rerun == null && (S.f.task == null || d.task === S.f.task) && (!S.f.ftype || d.ftype === S.f.ftype);
      const r = g.append("rect").attr("x", 3).attr("y", y).attr("width", cell).attr("height", cell).attr("rx", 3)
        .attr("opacity", on ? 1 : 0.22);
      if (d.success) r.attr("fill", SUCCESS_FILL);
      else if (d.branched) r.attr("fill", FT_COLOR[d.ftype]);
      else r.attr("fill", "#fff").attr("stroke", FT_COLOR[d.ftype]).attr("stroke-width", 1.5).attr("x", 3.75).attr("y", y + 0.75).attr("width", cell - 1.5).attr("height", cell - 1.5);
      if (d.id === S.sel) g.append("rect").attr("x", 1).attr("y", y - 2).attr("width", cell + 4).attr("height", cell + 4).attr("rx", 4).attr("fill", "none").attr("stroke", "#0b0b0b").attr("stroke-width", 2);
      if (d.id === S.hover) g.append("rect").attr("x", 1.5).attr("y", y - 1.5).attr("width", cell + 3).attr("height", cell + 3).attr("rx", 4).attr("fill", "none").attr("stroke", "#2a78d6").attr("stroke-width", 1.5);
      r.attr("class", d.branched ? "clickable" : null)
        .on("click", ev => { ev.stopPropagation(); if (d.branched) select(d.id); else setFilter("task", t); })
        .on("mousemove", ev => showTip(ev, epTip(d)))
        .on("mouseleave", hideTip);
    });
    g.append("text").attr("x", 3 + cell / 2).attr("y", base + 14).attr("text-anchor", "middle")
      .style("font-weight", S.f.task === t ? 600 : 400).style("fill", S.f.task === t ? "#0b0b0b" : null).text("T" + t);
    g.append("text").attr("x", 3 + cell / 2).attr("y", base + 26).attr("text-anchor", "middle").style("fill", "#8a8983")
      .text(fails.length ? `${fails.length}✕` : "");
  }

  // legend: failure types with live counts
  const L = d3.select("#o1-legend").html("");
  const base25 = filteredBranched(["ftype"]);
  FT.forEach(ft => {
    const nAll = EPS.filter(e => !e.success && e.ftype === ft).length;
    const nB = base25.filter(e => e.ftype === ft).length;
    const b = L.append("button").classed("on", S.f.ftype === ft).on("click", () => setFilter("ftype", ft));
    b.append("span").attr("class", "sw").style("background", FT_COLOR[ft]);
    b.append("span").text(FT_LABEL[ft]);
    b.append("span").attr("class", "cnt").text(`${nB} / ${nAll}`);
  });
  const extra = L.append("div").attr("class", "note");
  extra.html(`<span style="display:inline-block;width:10px;height:10px;border:1.5px solid #8a8983;border-radius:2px;vertical-align:-1px"></span> failed, not branched<br>
    <span style="display:inline-block;width:10px;height:10px;background:${SUCCESS_FILL};border-radius:2px;vertical-align:-1px"></span> solved (43)<br>
    counts = branched / all failed`);
}
const anyEpFilter = (skip = []) => Object.entries(S.f).some(([k, v]) => v != null && !skip.includes(k));

function epTip(d) {
  if (d.success) return `<b>${short(d.id)}</b> · solved<br><span class="muted">${DATA.tasks[d.task]}</span>`;
  let h = `<b>${short(d.id)}</b> · ${FT_LABEL[d.ftype]}${d.rq1 ? " · RQ1 " + d.rq1 : ""}<br><span class="muted">${DATA.tasks[d.task]}</span>`;
  if (!d.branched) return h + `<br>onset t=${d.onset ?? "–"} · <i>not branched</i>`;
  return h + `<br>onset t=${d.onset} · no-return t=${d.pnr ?? "–"} · alarm t=${d.alarm ?? "–"}<br>max p ${fmtP(S.budget ? d.maxpb : d.maxpf)} · re-run: ${RERUN_LABEL[d[rk()]]}`;
}

// =====================================================================
// O2 Onset-aligned curves — small multiples by failure type
// =====================================================================
let o2Brushes = [];
function clearBrush() { o2Brushes.forEach(({ g, brush }) => g.call(brush.move, null)); }

function renderO2() {
  const svg = d3.select("#o2-svg");
  const W = svg.node().parentNode.clientWidth - 20, H = 204;
  const m = { t: 18, r: 8, b: 30, l: 30 }, gapX = 22;
  const pw = (W - m.l - m.r - gapX * 2) / 3, ph = H - m.t - m.b;
  svg.attr("width", W).attr("height", H).html("");
  const x = d3.scaleLinear().domain([-60, 60]).range([0, pw]);
  const y = d3.scaleLinear().domain([0, 1]).range([ph, 0]);
  const eps = filteredBranched(["ftype"]);
  o2Brushes = [];

  FT.forEach((ft, i) => {
    const g = svg.append("g").attr("transform", `translate(${m.l + i * (pw + gapX)},${m.t})`);
    const dim = S.f.ftype && S.f.ftype !== ft;
    const list = eps.filter(e => e.ftype === ft);
    g.append("text").attr("x", 0).attr("y", -6).style("font-weight", 600).style("fill", FT_COLOR[ft]).text(FT_LABEL[ft]);
    g.append("text").attr("x", pw).attr("y", -6).attr("text-anchor", "end").style("fill", "#8a8983").text(`${list.length} rollouts`);
    g.append("g").attr("class", "grid").selectAll("line").data([0.25, 0.5, 0.75, 1]).join("line")
      .attr("x1", 0).attr("x2", pw).attr("y1", y).attr("y2", y);
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ph})`).call(d3.axisBottom(x).tickValues([-40, -20, 0, 20, 40]).tickFormat(d => (d > 0 ? "+" + d : d)).tickSize(3));
    if (i === 0) { g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(4).tickSize(3)); g.append("text").attr("x", -26).attr("y", -6).style("fill", "#8a8983").text("rate"); }
    g.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", ph).attr("stroke", "#e34948").attr("stroke-dasharray", "3 3");
    if (i === 0) g.append("text").attr("x", 0).attr("y", ph + 26).style("fill", "#8a8983").text("τ = rewind step − failure start");

    const body = g.append("g").attr("opacity", dim ? 0.25 : 1);
    // individual episodes (faint)
    const line = d3.line().x(d => x(d.tau)).y(d => y(d.p));
    list.forEach(e => {
      const pts = e.rec.filter(r => r.t > 0).map(r => ({ tau: r.t - e.onset, p: r[pk()] })).filter(d => d.tau >= -60 && d.tau <= 60);
      if (pts.length < 1) return;
      const hl = e.id === S.sel || e.id === S.hover;
      body.append("path").datum(pts).attr("d", line).attr("fill", "none")
        .attr("stroke", hl ? "#0b0b0b" : "#bcbab2").attr("stroke-width", hl ? 2 : 1).attr("opacity", hl ? 1 : 0.55);
      if (hl) body.selectAll(null).data(pts).join("circle").attr("cx", d => x(d.tau)).attr("cy", d => y(d.p)).attr("r", 2.5).attr("fill", "#0b0b0b");
    });
    // mean curves per 10-step bin (fresh solid, budget dashed); gap shaded
    const bins = d3.range(-60, 60, 20).map(b => {
      const pts = [];
      list.forEach(e => e.rec.forEach(r => {
        if (r.t === 0) return;
        const tau = r.t - e.onset;
        if (tau >= b && (tau < b + 20 || (b === 40 && tau === 60))) pts.push(r);
      }));
      return { b, n: pts.length, pf: d3.mean(pts, r => r.pf), pb: d3.mean(pts, r => r.pb) };
    }).filter(d => d.n > 0);
    const xc = d => x(d.b + 10);
    body.append("path").datum(bins).attr("fill", FT_COLOR[ft]).attr("fill-opacity", 0.14)
      .attr("d", d3.area().x(xc).y0(d => y(d.pb)).y1(d => y(d.pf)));
    body.append("path").datum(bins).attr("fill", "none").attr("stroke", FT_COLOR[ft]).attr("stroke-width", S.budget ? 1.5 : 2.5)
      .attr("d", d3.line().x(xc).y(d => y(d.pf)));
    body.append("path").datum(bins).attr("fill", "none").attr("stroke", FT_COLOR[ft]).attr("stroke-width", S.budget ? 2.5 : 1.5)
      .attr("stroke-dasharray", "5 3").attr("d", d3.line().x(xc).y(d => y(d.pb)));
    // brush
    const brush = d3.brushX().extent([[0, 0], [pw, ph]])
      .on("end", ev => {
        if (!ev.sourceEvent) return;
        if (!ev.selection) { S.tau = null; renderAll(); return; }
        const [a, b] = ev.selection.map(x.invert).map(v => Math.round(v / 10) * 10);
        S.tau = a === b ? null : [a, b];
        if (S.tau && S.sort !== "brush") { S.sort = "brush"; d3.select("#v1-sort").property("value", "brush"); }
        renderAll();
      });
    const bg = g.append("g").attr("class", "brush").call(brush);
    bg.selectAll(".overlay, .selection").style("cursor", "crosshair")
      .on("mousemove.tip", ev => {
        const [mx] = d3.pointer(ev, g.node());
        const d = bins.reduce((a, c) => (Math.abs(xc(c) - mx) < Math.abs(xc(a) - mx) ? c : a), bins[0]);
        if (!d) return;
        showTip(ev, `<b>${FT_LABEL[ft]}</b> · τ ${d.b}…${d.b + 19}<br>mean p fresh <b>${fmtP(d.pf)}</b> · time left <b>${fmtP(d.pb)}</b><br><span class="muted">gap ${fmtP(d.pf - d.pb)} = lost only to the clock · ${d.n} restore points<br>drag to brush a τ range</span>`);
      })
      .on("mouseleave.tip", hideTip);
    if (S.tau) bg.call(brush.move, S.tau.map(x));
    o2Brushes.push({ g: bg, brush });
  });
  // key
  const k = svg.append("g").attr("transform", `translate(${W - 215},${H - 4})`);
  k.append("line").attr("x1", 0).attr("x2", 18).attr("stroke", "#52514e").attr("stroke-width", 2);
  k.append("text").attr("x", 22).attr("y", 4).text("fresh");
  k.append("line").attr("x1", 62).attr("x2", 80).attr("stroke", "#52514e").attr("stroke-width", 2).attr("stroke-dasharray", "5 3");
  k.append("text").attr("x", 84).attr("y", 4).text("time left");
  k.append("line").attr("x1", 140).attr("x2", 158).attr("stroke", "#bcbab2");
  k.append("text").attr("x", 162).attr("y", 4).text("1 rollout");
}

// =====================================================================
// V4 Label agreement
// =====================================================================
function renderV4() {
  const svg = d3.select("#v4-svg");
  const W = svg.node().parentNode.clientWidth - 20;
  const m = { t: 44, l: 92, r: 44, b: 6 }, rowH = 34;
  const cw = (W - m.l - m.r) / 3, H = m.t + rowH * 4 + m.b + 20;
  svg.attr("width", W).attr("height", H).html("");
  const eps = filteredBranched(["rq1", "rerun"]);
  const cnt = d3.rollup(eps, v => v.length, d => d.rq1, d => d[rk()]);
  const max = d3.max(RQ1, r => d3.max(RERUN, c => cnt.get(r)?.get(c) || 0)) || 1;
  const shade = d3.scaleLinear().domain([0, max]).range([0.08, 1]);
  RERUN.forEach((c, j) => svg.append("text").attr("x", m.l + j * cw + cw / 2).attr("y", m.t - 10).attr("text-anchor", "middle")
    .text(c === "never" ? "never" : c === "before" ? "only before start" : "even after start"));
  svg.append("text").attr("x", m.l + 1.5 * cw).attr("y", m.t - 32).attr("text-anchor", "middle").style("fill", "#8a8983")
    .text(`re-running rescues it (${S.budget ? "time left" : "fresh budget"})`);
  RQ1.forEach((r, i) => {
    const y0 = m.t + i * rowH;
    svg.append("text").attr("x", m.l - 8).attr("y", y0 + rowH / 2 + 4).attr("text-anchor", "end")
      .style("fill", r === "unrecoverable" ? "#a32d2d" : null).style("font-weight", S.f.rq1 === r ? 600 : 400).text(r);
    let tot = 0;
    RERUN.forEach((c, j) => {
      const n = cnt.get(r)?.get(c) || 0; tot += n;
      const on = S.f.rq1 === r && S.f.rerun === c;
      const mismatch = (r === "unrecoverable" && c !== "never");
      const g = svg.append("g").attr("class", "clickable").attr("transform", `translate(${m.l + j * cw + 2},${y0 + 2})`)
        .on("click", () => {
          const same = S.f.rq1 === r && S.f.rerun === c;
          S.f.rq1 = same ? null : r; S.f.rerun = same ? null : c; renderAll();
        })
        .on("mousemove", ev => showTip(ev, `<b>RQ1 ${r}</b> × re-run ${RERUN_LABEL[c]}<br>${n} rollout${n === 1 ? "" : "s"}${mismatch && n ? "<br><span class=muted>open-loop said unrecoverable, closed-loop recovered</span>" : ""}`))
        .on("mouseleave", hideTip);
      g.append("rect").attr("width", cw - 4).attr("height", rowH - 4).attr("rx", 4)
        .attr("fill", n ? d3.interpolateRgb("#e3eefb", "#184f95")(shade(n)) : "#f4f3ef")
        .attr("stroke", on ? "#0b0b0b" : mismatch && n ? "#e34948" : "none").attr("stroke-width", on ? 2 : 1.5);
      g.append("text").attr("x", (cw - 4) / 2).attr("y", rowH / 2 + 3).attr("text-anchor", "middle")
        .style("font-size", "13px").style("font-weight", 600).style("fill", shade(n) > 0.55 ? "#fff" : "#0b0b0b").text(n);
    });
    // marginal bar
    const bw = Math.max(0, (m.r - 18) * tot / Math.max(1, eps.length) * 2.2);
    svg.append("rect").attr("x", W - m.r + 6).attr("y", y0 + 9).attr("width", Math.min(bw, m.r - 18)).attr("height", rowH - 18).attr("fill", "#b9b6ab").attr("rx", 2);
    svg.append("text").attr("x", W - 4).attr("y", y0 + rowH / 2 + 4).attr("text-anchor", "end").text(tot);
  });
  svg.append("text").attr("x", m.l).attr("y", H - 4).style("fill", "#8a8983")
    .text("rows = open-loop label · red outline = label contradicted");
}

// =====================================================================
// V1 Recoverability matrix
// =====================================================================
function binOf(e, r) {
  if (r.t === 0) return "t0";
  const tau = r.t - e.onset;
  if (tau < -60) return "early";
  return Math.max(-60, Math.min(60, Math.floor(tau / 10) * 10));
}
function brushMean(e) {
  if (!S.tau) return null;
  const v = e.rec.filter(r => r.t > 0 && r.t - e.onset >= S.tau[0] && r.t - e.onset <= S.tau[1]).map(r => r[pk()]);
  return v.length ? d3.mean(v) : null;
}

function renderV1() {
  const svg = d3.select("#v1-svg");
  const W = svg.node().parentNode.clientWidth;
  const rows = filteredBranched();
  const key = S.sort;
  const val = {
    onset: e => e.onset, pnr: e => e.pnr ?? 1e9, maxp: e => -(S.budget ? e.maxpb : e.maxpf),
    lag: e => -(e.lag ?? -1e9), task: e => e.task * 100 + +e.id.slice(-2), brush: e => -(brushMean(e) ?? -1),
  }[key] || (e => e.onset);
  rows.sort((a, b) => d3.ascending(val(a), val(b)) || d3.ascending(a.id, b.id));
  d3.select("#v1-count").text(`${rows.length} of 25 failed rollouts · one row each`);

  const rowH = 21, m = { t: 44, b: 62 };
  const labW = 150, laneW = Math.max(200, Math.min(270, W * 0.27)), sumW = 168, gap = 14;
  const winW = W - labW - laneW - sumW - gap * 3;
  const H = m.t + Math.max(rows.length, 1) * rowH + m.b;
  svg.attr("width", W).attr("height", H).html("");

  const xA = d3.scaleLinear().domain([0, 520]).range([0, laneW]);
  const xB = d3.scaleBand().domain(COLS).range([0, winW]).paddingInner(0.08);
  const xL = labW + gap, xW = xL + laneW + gap, xS = xW + winW + gap;

  // headers
  const hdr = svg.append("g");
  hdr.append("text").attr("x", 0).attr("y", 12).style("font-weight", 600).text("rollout");
  hdr.append("text").attr("x", 0).attr("y", 26).style("fill", "#8a8983").text("failure type · open-loop label");
  hdr.append("text").attr("x", xL).attr("y", 12).style("font-weight", 600).text("whole rollout, step 0…520");
  hdr.append("text").attr("x", xL).attr("y", 26).style("fill", "#8a8983").text("gripper contact · failure start · last chance · alarm");
  hdr.append("text").attr("x", xW).attr("y", 12).style("font-weight", 600).text("rescue rate if rewound here, aligned at failure start (τ)");
  hdr.append("g").attr("class", "axis").selectAll("text").data(COLS).join("text")
    .attr("x", d => xW + xB(d) + xB.bandwidth() / 2).attr("y", m.t - 6).attr("text-anchor", "middle")
    .style("font-size", "10px").style("fill", d => d === 0 ? "#e34948" : "#8a8983")
    .text(d => d === "t0" ? "t=0" : d === "early" ? "<−60" : (d % 20 || d === -60) ? "" : (d > 0 ? "+" + d : d));
  hdr.append("text").attr("x", xW + xB(0)).attr("y", 26).style("fill", "#e34948").text("failure starts ↓");
  hdr.append("text").attr("x", xS).attr("y", 12).style("font-weight", 600).text("summary");
  hdr.append("text").attr("x", xS).attr("y", 26).style("fill", "#8a8983").text("from start · best · alarm lag");

  // brushed τ highlight
  if (S.tau) {
    const cols = TAU_BINS.filter(b => b + 9 >= S.tau[0] && b <= S.tau[1]);
    if (cols.length) {
      const x0 = xW + xB(cols[0]), x1 = xW + xB(cols[cols.length - 1]) + xB.bandwidth();
      svg.append("rect").attr("x", x0 - 2).attr("y", m.t - 2).attr("width", x1 - x0 + 4).attr("height", rows.length * rowH + 2)
        .attr("fill", "rgba(42,120,214,.07)").attr("stroke", "#2a78d6").attr("stroke-dasharray", "3 2").attr("rx", 3);
    }
  }

  const g = svg.append("g").attr("transform", `translate(0,${m.t})`);
  const R = g.selectAll("g.row").data(rows, d => d.id).join("g")
    .attr("class", d => "row" + (d.id === S.sel ? " sel" : ""))
    .attr("transform", (d, i) => `translate(0,${i * rowH})`);

  R.append("rect").attr("class", "row-hit").attr("x", -4).attr("width", W + 4).attr("height", rowH).attr("rx", 3)
    .on("click", (ev, d) => select(d.id))
    .on("mouseenter", (ev, d) => { S.hover = d.id; renderO1(); renderO2(); })
    .on("mouseleave", () => { S.hover = null; hideTip(); renderO1(); renderO2(); })
    .on("mousemove", (ev, d) => showTip(ev, epTip(d)));

  // labels
  R.append("rect").attr("x", 0).attr("y", 4).attr("width", 6).attr("height", rowH - 8).attr("rx", 1.5).attr("fill", d => FT_COLOR[d.ftype]).attr("pointer-events", "none");
  R.append("text").attr("x", 12).attr("y", rowH / 2 + 4).style("fill", "#0b0b0b").style("font-weight", d => d.id === S.sel ? 600 : 400)
    .attr("pointer-events", "none").text(d => short(d.id));
  R.filter(d => d.rq1 === "unrecoverable" && d[rk()] !== "never").append("rect")
    .attr("x", 72).attr("y", 3).attr("width", 62).attr("height", rowH - 6).attr("rx", 3)
    .attr("fill", "none").attr("stroke", "#e34948").attr("stroke-width", 1.5).attr("pointer-events", "none");
  R.append("text").attr("x", 76).attr("y", rowH / 2 + 4).attr("pointer-events", "none")
    .style("fill", d => d.rq1 === "unrecoverable" ? "#a32d2d" : "#52514e").text(d => d.rq1 === "unrecoverable" ? "unrecov." : d.rq1);

  // lane A: whole episode
  const A = R.append("g").attr("transform", `translate(${xL},0)`).attr("pointer-events", "none");
  A.append("line").attr("x1", 0).attr("x2", laneW).attr("y1", rowH / 2).attr("y2", rowH / 2).attr("stroke", "#e2e0d9");
  A.each(function (d) {
    const a = d3.select(this);
    const st = d.steps;
    for (let i = 0; i < st.length; i++) {
      const c = st[i][5]; if (!c) continue;
      const t0 = st[i][0], t1 = i + 1 < st.length ? st[i + 1][0] : t0 + 10;
      a.append("rect").attr("x", xA(t0)).attr("width", Math.max(1, xA(t1) - xA(t0))).attr("y", rowH / 2 - 4).attr("height", 8).attr("fill", CONTACT_COLOR[c]);
    }
    // branch points as small ticks colored by p
    d.rec.forEach(r => a.append("rect").attr("x", xA(r.t) - 1).attr("width", 2.5).attr("y", 2).attr("height", 4).attr("fill", pColor(r[pk()])));
    a.append("line").attr("x1", xA(d.onset)).attr("x2", xA(d.onset)).attr("y1", 2).attr("y2", rowH - 2).attr("stroke", "#e34948").attr("stroke-width", 1.5).attr("stroke-dasharray", "2 2");
    if (d.pnr != null) a.append("rect").attr("x", xA(d.pnr) - 1.25).attr("width", 2.5).attr("y", 2).attr("height", rowH - 4).attr("fill", "#0b0b0b");
    if (d.alarm != null) a.append("path").attr("d", d3.symbol(d3.symbolTriangle, 34)()).attr("transform", `translate(${xA(d.alarm)},${rowH - 5})`).attr("fill", "#c98500");
  });

  // lane B: onset-aligned cells
  const B = R.append("g").attr("transform", `translate(${xW},0)`);
  B.each(function (d) {
    const b = d3.select(this);
    const cells = d3.rollup(d.rec, v => ({ p: d3.mean(v, r => r[pk()]), rows: v }), r => binOf(d, r));
    COLS.forEach(c => {
      const cell = cells.get(c);
      const x = xB(c), w = xB.bandwidth();
      if (!cell) { b.append("rect").attr("x", x).attr("y", 3).attr("width", w).attr("height", rowH - 6).attr("rx", 2).attr("fill", "none").attr("stroke", "#eceae4"); return; }
      const sel = d.id === S.sel && cell.rows.some(r => r.t === S.bt);
      b.append("rect").attr("x", x).attr("y", 3).attr("width", w).attr("height", rowH - 6).attr("rx", 2)
        .attr("fill", pColor(cell.p)).attr("stroke", sel ? "#0b0b0b" : "none").attr("stroke-width", 2)
        .attr("class", "clickable")
        .on("click", ev => { ev.stopPropagation(); select(d.id, cell.rows[cell.rows.length - 1].t); })
        .on("mousemove", ev => showTip(ev, `<b>${short(d.id)}</b> · ${c === "t0" ? "restore at t=0" : c === "early" ? "τ < −60" : `τ ${c}…${c + 9}`}<br>` +
          cell.rows.map(r => `t=${r.t} (τ ${r.t - d.onset}): p <b>${fmtP(r[pk()])}</b> <span class=muted>[${fmtP(r[lk()])}, ${fmtP(r[hk()])}]</span>`).join("<br>") +
          `<br><span class="muted">click → open in V2 / V3</span>`))
        .on("mouseleave", hideTip);
    });
    // no-return & alarm in aligned coordinates
    const tauX = tau => {
      if (tau < -60 || tau > 69) return null;
      const bin = Math.max(-60, Math.min(60, Math.floor(tau / 10) * 10));
      return xB(bin) + xB.bandwidth() * ((tau - bin) / 10);
    };
    if (d.pnr != null) { const x = tauX(d.pnr - d.onset); if (x != null) b.append("rect").attr("x", x - 1.25).attr("y", 0).attr("width", 2.5).attr("height", rowH).attr("fill", "#0b0b0b").attr("pointer-events", "none"); }
    // rescue window: first → last rewind point with p > 0 (in aligned coordinates)
    const pos = d.rec.filter(r => r[pk()] > 0).map(r => binOf(d, r));
    if (pos.length) {
      const xs = pos.map(c => xB(c)), x0 = d3.min(xs), x1 = d3.max(xs) + xB.bandwidth();
      b.append("line").attr("x1", x0).attr("x2", x1).attr("y1", rowH - 1).attr("y2", rowH - 1)
        .attr("stroke", "#2a78d6").attr("stroke-width", 2.5).attr("pointer-events", "none");
    }
    if (d.alarm != null) { const x = tauX(d.alarm - d.onset); if (x != null) b.append("path").attr("d", d3.symbol(d3.symbolTriangle, 34)()).attr("transform", `translate(${x},${rowH - 4})`).attr("fill", "#c98500").attr("stroke", "#fff").attr("pointer-events", "none"); }
  });

  // summary
  const Sg = R.append("g").attr("transform", `translate(${xS},0)`).attr("pointer-events", "none");
  const bw = 38;
  Sg.each(function (d) {
    const s = d3.select(this);
    const p0 = S.budget ? d.p0b : d.p0f, mx = S.budget ? d.maxpb : d.maxpf;
    [[0, p0], [bw + 6, mx]].forEach(([x, p]) => {
      s.append("rect").attr("x", x).attr("y", 6).attr("width", bw).attr("height", rowH - 12).attr("fill", "#f1efe8").attr("rx", 2);
      s.append("rect").attr("x", x).attr("y", 6).attr("width", bw * (p || 0)).attr("height", rowH - 12).attr("fill", pColor(Math.max(0.35, p || 0))).attr("rx", 2);
    });
    const lag = d.lag;
    s.append("text").attr("x", 2 * bw + 18).attr("y", rowH / 2 + 4).style("font-variant-numeric", "tabular-nums")
      .style("fill", lag == null ? "#8a8983" : lag > 0 ? "#a32d2d" : "#52514e")
      .text(lag == null ? "—" : (lag > 0 ? "+" : "−") + Math.abs(lag));
    if (d.openWindow) s.append("text").attr("x", sumW).attr("y", rowH / 2 + 4).attr("text-anchor", "end").style("fill", "#2a78d6").style("font-size", "10px").text("open ▸");
  });

  // legend
  const L = svg.append("g").attr("transform", `translate(0,${H - 44})`);
  let lx = 0;
  [[0, "0"], [0.25, ".25"], [0.5, ".5"], [0.75, ".75"], [1, "1"]].forEach(([p, t]) => {
    L.append("rect").attr("x", lx).attr("y", -9).attr("width", 18).attr("height", 12).attr("rx", 2).attr("fill", pColor(p));
    L.append("text").attr("x", lx + 9).attr("y", 16).attr("text-anchor", "middle").style("font-size", "10px").text(t);
    lx += 20;
  });
  L.append("text").attr("x", lx + 4).attr("y", 1).text(`rescue rate (${S.budget ? "time left" : "fresh"})`);
  lx += 120;
  L.append("rect").attr("x", lx).attr("y", -9).attr("width", 18).attr("height", 12).attr("rx", 2).attr("fill", "none").attr("stroke", "#d3d1c7");
  L.append("text").attr("x", lx + 22).attr("y", 1).text("not rewound here"); lx += 118;
  L.append("line").attr("x1", lx).attr("x2", lx + 18).attr("y1", -3).attr("y2", -3).attr("stroke", "#2a78d6").attr("stroke-width", 2.5);
  L.append("text").attr("x", lx + 22).attr("y", 1).text("rescue window"); lx += 104;
  const L2 = L.append("g").attr("transform", "translate(0,24)"); lx = 150;
  [[1, CONTACT_LABEL[1]], [2, CONTACT_LABEL[2]]].forEach(([c, t]) => {
    L2.append("rect").attr("x", lx).attr("y", -7).attr("width", 18).attr("height", 8).attr("fill", CONTACT_COLOR[c]);
    L2.append("text").attr("x", lx + 22).attr("y", 1).text(t); lx += 34 + t.length * 6;
  });
  L2.append("line").attr("x1", lx).attr("x2", lx).attr("y1", -10).attr("y2", 4).attr("stroke", "#e34948").attr("stroke-dasharray", "2 2").attr("stroke-width", 1.5);
  L2.append("text").attr("x", lx + 5).attr("y", 1).text("failure start"); lx += 76;
  L2.append("rect").attr("x", lx).attr("y", -10).attr("width", 2.5).attr("height", 14).attr("fill", "#0b0b0b");
  L2.append("text").attr("x", lx + 6).attr("y", 1).text("last chance"); lx += 76;
  L2.append("path").attr("d", d3.symbol(d3.symbolTriangle, 40)()).attr("transform", `translate(${lx + 4},-2)`).attr("fill", "#c98500");
  L2.append("text").attr("x", lx + 12).attr("y", 1).text("alarm");
  lx += 50;
  L2.append("rect").attr("x", lx).attr("y", -9).attr("width", 24).attr("height", 12).attr("rx", 3).attr("fill", "none").attr("stroke", "#e34948").attr("stroke-width", 1.5);
  L2.append("text").attr("x", lx + 28).attr("y", 1).text("label contradicted");

  if (!rows.length) svg.append("text").attr("x", W / 2).attr("y", m.t + 30).attr("text-anchor", "middle").style("fill", "#8a8983")
    .text("No branched rollout matches these filters. Remove a chip above.");
}

// =====================================================================
// V2 Episode timeline
// =====================================================================
function renderV2() {
  const svg = d3.select("#v2-svg");
  const W = svg.node().parentNode.clientWidth - 20, H = 272;
  svg.attr("width", W).attr("height", H).html("");
  const e = BY.get(S.sel);
  if (!e) { svg.append("text").attr("x", 10).attr("y", 30).style("fill", "#8a8983").text("Select a rollout in V1, O1 or O2."); return; }
  d3.select("#v2-title").html(`${short(e.id)} · ${FT_LABEL[e.ftype]} · RQ1 ${e.rq1} · <i>${DATA.tasks[e.task]}</i>`);

  const m = { t: 20, r: 14, b: 88, l: 34 }, ph = H - m.t - m.b;
  const ts = e.rec.map(r => r.t), nz = ts.filter(t => t > 0);
  const lo = Math.max(0, d3.min(nz) - 12), hi = Math.min(520, Math.max(d3.max(nz), e.onset, e.pnr ?? 0) + 12);
  const t0W = 44;                            // broken axis: t = 0 gets its own slot
  const x = d3.scaleLinear().domain([lo, hi]).range([t0W + 16, W - m.l - m.r]);
  const X = t => (t === 0 ? t0W / 2 : x(t));
  const y = d3.scaleLinear().domain([0, 1]).range([ph, 0]);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);

  g.append("g").attr("class", "grid").selectAll("line").data([0.25, 0.5, 0.75, 1]).join("line").attr("x1", 0).attr("x2", W - m.l - m.r).attr("y1", y).attr("y2", y);
  g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(4).tickSize(3));
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ph})`).call(d3.axisBottom(x).ticks(8).tickSize(3));
  g.append("text").attr("x", t0W / 2).attr("y", ph + 14).attr("text-anchor", "middle").style("fill", "#8a8983").text("t=0");
  g.append("path").attr("d", `M${t0W + 4},${ph - 4} l4,8 M${t0W + 9},${ph - 4} l4,8`).attr("stroke", "#8a8983");
  g.append("text").attr("x", W - m.l - m.r).attr("y", ph + 28).attr("text-anchor", "end").style("fill", "#8a8983").text("rewind to step t");

  // markers
  const vmark = (t, color, dash, label, dy) => {
    if (t == null) return;
    let xx = t < lo ? t0W + 10 : x(t), lab = t < lo ? `${label} t=${t} ←` : `${label} t=${t}`;
    g.append("line").attr("x1", xx).attr("x2", xx).attr("y1", -6).attr("y2", ph).attr("stroke", color).attr("stroke-width", 1.5).attr("stroke-dasharray", dash);
    g.append("text").attr("x", xx + 3).attr("y", dy).style("fill", color).style("font-size", "10px").text(lab);
  };
  vmark(e.onset, "#e34948", "3 3", "failure start", -8);
  vmark(e.pnr, "#0b0b0b", null, "last chance", 4);
  vmark(e.alarm, "#c98500", "1 2", "alarm", 16);
  if (e.pnr != null && e.alarm != null && e.alarm >= lo) {
    const a = x(Math.min(e.alarm, e.pnr)), b = x(Math.max(e.alarm, e.pnr));
    g.append("rect").attr("x", a).attr("y", ph - 6).attr("width", b - a).attr("height", 4).attr("fill", e.lag > 0 ? "#e34948" : "#c98500").attr("opacity", 0.35);
  }

  const rows = e.rec.slice().sort((a, b) => a.t - b.t);
  const segs = [rows.filter(r => r.t === 0), rows.filter(r => r.t > 0)];
  const P = pk();
  segs.forEach(seg => {
    if (!seg.length) return;
    g.append("path").datum(seg).attr("fill", "#2a78d6").attr("fill-opacity", 0.12)
      .attr("d", d3.area().x(r => X(r.t)).y0(r => y(r[S.budget ? "lb" : "lf"])).y1(r => y(r[S.budget ? "hb" : "hf"])));
    g.append("path").datum(seg).attr("fill", "none").attr("stroke", "#2a78d6").attr("stroke-width", S.budget ? 1.5 : 2.5).attr("opacity", S.budget ? 0.6 : 1)
      .attr("d", d3.line().x(r => X(r.t)).y(r => y(r.pf)));
    g.append("path").datum(seg).attr("fill", "none").attr("stroke", "#2a78d6").attr("stroke-width", S.budget ? 2.5 : 1.5).attr("stroke-dasharray", "5 3").attr("opacity", S.budget ? 1 : 0.7)
      .attr("d", d3.line().x(r => X(r.t)).y(r => y(r.pb)));
  });
  {
    // brushed τ window in absolute time
    if (S.tau) {
      const a = Math.max(lo, e.onset + S.tau[0]), b = Math.min(hi, e.onset + S.tau[1]);
      if (b > a) g.insert("rect", ":first-child").attr("x", x(a)).attr("width", x(b) - x(a)).attr("y", 0).attr("height", ph).attr("fill", "rgba(42,120,214,.07)");
    }
  }
  // points
  g.selectAll(null).data(rows).join("circle").attr("class", "clickable")
    .attr("cx", r => X(r.t)).attr("cy", r => y(r[P])).attr("r", r => (r.t === S.bt ? 7 : 5))
    .attr("fill", r => (r.t === S.bt ? "#0b0b0b" : "#2a78d6")).attr("stroke", "#fff").attr("stroke-width", 2)
    .on("click", (ev, r) => select(e.id, r.t))
    .on("mousemove", (ev, r) => {
      const th = nearestThumb(e, r.t, 6);
      showTip(ev, `<b>restore at t=${r.t}</b> (τ ${r.t - e.onset})<br>fresh p <b>${fmtP(r.pf)}</b> <span class=muted>[${fmtP(r.lf)}, ${fmtP(r.hf)}]</span><br>time left p <b>${fmtP(r.pb)}</b><br>` +
        seedLine(e, r.t) + (th ? `<img src="${th.file}">` : "") + `<br><span class=muted>click → branch fan</span>`);
    })
    .on("mouseleave", hideTip);

  // seed dots: 4 rows
  const sy0 = ph + 36;
  g.append("text").attr("x", -6).attr("y", sy0 + 4).attr("text-anchor", "end").style("font-size", "10px").style("fill", "#8a8983").text("seeds");
  rows.forEach(r => {
    const sd = e.seeds[r.t] || [];
    sd.forEach((s, i) => {
      const cy = sy0 + i * 9, cx = X(r.t);
      const c = g.append("circle").attr("cx", cx).attr("cy", cy).attr("r", 3.4);
      if (s.okb) c.attr("fill", "#2a78d6");
      else if (s.ok) c.attr("fill", "#cde2fb").attr("stroke", "#2a78d6").attr("stroke-width", 1.2);
      else c.attr("fill", "none").attr("stroke", "#a8a69e").attr("stroke-width", 1.2);
    });
  });
  const k = svg.append("g").attr("transform", `translate(${m.l + 4},${H - 6})`);
  let kx = 0;
  const key = (draw, label) => { draw(k, kx); k.append("text").attr("x", kx + 22).attr("y", 3).text(label); kx += 30 + label.length * 5.7; };
  key((k, x0) => k.append("line").attr("x1", x0).attr("x2", x0 + 18).attr("stroke", "#2a78d6").attr("stroke-width", 2.5), "rescue rate, fresh ± 95% CI");
  key((k, x0) => k.append("line").attr("x1", x0).attr("x2", x0 + 18).attr("stroke", "#2a78d6").attr("stroke-width", 1.5).attr("stroke-dasharray", "5 3"), "time left");
  key((k, x0) => k.append("circle").attr("cx", x0 + 9).attr("r", 3.4).attr("fill", "#2a78d6"), "solved in time");
  key((k, x0) => k.append("circle").attr("cx", x0 + 9).attr("r", 3.4).attr("fill", "#cde2fb").attr("stroke", "#2a78d6"), "solved with fresh only");
  key((k, x0) => k.append("circle").attr("cx", x0 + 9).attr("r", 3.4).attr("fill", "none").attr("stroke", "#a8a69e"), "failed");
}
function seedLine(e, t) {
  const sd = e.seeds[t] || [];
  return sd.map(s => (s.okb ? "●" : s.ok ? "◐" : "○")).join(" ") +
    ` <span class=muted>${sd.filter(s => s.ok).length}/${sd.length} fresh · ${sd.filter(s => s.okb).length}/${sd.length} in time</span>`;
}
function nearestThumb(e, t, tol = 1e9) {
  if (!e.thumbs) return null;
  let best = null;
  e.thumbs.forEach(th => { if (Math.abs(th.t - t) <= tol && (!best || Math.abs(th.t - t) < Math.abs(best.t - t))) best = th; });
  return best;
}

// =====================================================================
// V3 Branch fan (top + side view)
// =====================================================================
function renderV3() {
  const top = d3.select("#v3-top"), side = d3.select("#v3-side");
  const W = top.node().parentNode.parentNode.clientWidth - 20;
  const wTop = Math.round(W * 0.58), wSide = W - wTop - 8, H = 228;
  top.attr("width", wTop).attr("height", H).html("");
  side.attr("width", wSide).attr("height", H).html("");
  const e = BY.get(S.sel);
  if (!e || S.bt == null) { top.append("text").attr("x", 6).attr("y", 24).style("fill", "#8a8983").text("Click a point in V2 or a cell in V1."); d3.select("#v3-title").text(""); return; }
  if (!TRAJ) { top.append("text").attr("x", 6).attr("y", 24).style("fill", "#8a8983").text("Loading trajectories…"); return; }
  const tr = (TRAJ[e.id] || {})[S.bt] || {};
  const seeds = e.seeds[S.bt] || [];
  const okOf = s => (S.budget ? s.okb : s.ok);
  d3.select("#v3-title").text(`rewound to t=${S.bt} (τ ${S.bt - e.onset}) · ${seeds.filter(okOf).length}/${seeds.length} re-runs succeed`);

  const base = e.steps.map(s => ({ t: s[0], x: s[1], y: s[2], z: s[3], g: s[4] }));
  const paths = Object.entries(tr).map(([sd, arr]) => ({
    seed: +sd, ok: okOf(seeds.find(s => s.s === +sd) || {}),
    pts: arr.map(a => ({ t: a[0], x: a[1], y: a[2], z: a[3], g: a[4] })),
  }));
  const all = base.concat(...paths.map(p => p.pts));
  const maxRel = d3.max(paths, p => p.pts[p.pts.length - 1].t - S.bt) || 0;
  const sl = d3.select("#v3-slider").attr("max", maxRel);
  if (S.slider < 0 || S.slider > maxRel) S.slider = maxRel;
  sl.property("value", S.slider);
  d3.select("#v3-slider-out").text(S.slider);
  const tNow = S.bt + S.slider;

  const draw = (svg, w, ax, ay, title, flipY) => {
    const m = { t: 18, r: 6, b: 22, l: 30 };
    const ex = d3.extent(all, d => d[ax]), ey = d3.extent(all, d => d[ay]);
    const span = Math.max(ex[1] - ex[0], ey[1] - ey[0]) * 1.08 || 0.1;
    const cx = (ex[0] + ex[1]) / 2, cy = (ey[0] + ey[1]) / 2;
    const size = Math.min(w - m.l - m.r, H - m.t - m.b);
    const sx = d3.scaleLinear().domain([cx - span / 2, cx + span / 2]).range([0, size]);
    const sy = d3.scaleLinear().domain([cy - span / 2, cy + span / 2]).range(flipY ? [0, size] : [size, 0]);
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    svg.append("text").attr("x", m.l).attr("y", 11).style("fill", "#8a8983").text(title);
    g.append("rect").attr("width", size).attr("height", size).attr("fill", "#f7f6f2").attr("rx", 4);
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${size})`).call(d3.axisBottom(sx).ticks(3).tickSize(2));
    g.append("g").attr("class", "axis").call(d3.axisLeft(sy).ticks(3).tickSize(2));
    const L = d3.line().x(d => sx(d[ax])).y(d => sy(d[ay])).curve(d3.curveLinear);
    const before = base.filter(d => d.t <= S.bt), after = base.filter(d => d.t >= S.bt);
    g.append("path").datum(after).attr("d", L).attr("fill", "none").attr("stroke", "#8a8983").attr("stroke-dasharray", "3 3").attr("stroke-width", 1.2);
    g.append("path").datum(before).attr("d", L).attr("fill", "none").attr("stroke", "#3c3b37").attr("stroke-width", 1.6);
    paths.sort((a, b) => a.ok - b.ok).forEach(p => {
      const seen = p.pts.filter(d => d.t <= tNow);
      g.append("path").datum(p.pts).attr("d", L).attr("fill", "none").attr("stroke", p.ok ? "#2a78d6" : "#a8a69e").attr("stroke-width", 1).attr("opacity", 0.3);
      g.append("path").datum(seen).attr("d", L).attr("fill", "none").attr("stroke", p.ok ? "#2a78d6" : "#a8a69e").attr("stroke-width", 2);
      const cur = seen[seen.length - 1] || p.pts[0];
      if (cur) g.append("circle").attr("cx", sx(cur[ax])).attr("cy", sy(cur[ay])).attr("r", 4.5)
        .attr("fill", p.ok ? "#2a78d6" : "#fff").attr("stroke", p.ok ? "#fff" : "#8a8983").attr("stroke-width", 1.5)
        .append("title").text(`seed ${p.seed} · ${p.ok ? "success" : "fail"} · gripper ${cur.g?.toFixed(3)}`);
    });
    const at = base.find(d => d.t >= S.bt) || base[base.length - 1];
    if (at) g.append("circle").attr("cx", sx(at[ax])).attr("cy", sy(at[ay])).attr("r", 5).attr("fill", "#0b0b0b").attr("stroke", "#fff").attr("stroke-width", 1.5);
    const on = base.find(d => d.t >= e.onset);
    if (on) g.append("path").attr("d", d3.symbol(d3.symbolCross, 50)()).attr("transform", `translate(${sx(on[ax])},${sy(on[ay])}) rotate(45)`).attr("fill", "#e34948");
  };
  draw(top, wTop, "x", "y", "top view", false);
  draw(side, wSide, "x", "z", "side view (x, z)", false);

}

// =====================================================================
// Scene strip
// =====================================================================
function renderScene() {
  const body = d3.select("#scene-body").html("");
  const e = BY.get(S.sel);
  if (!e) { body.append("div").attr("class", "empty").text("No rollout selected."); return; }
  if (!e.thumbs || !e.thumbs.length) {
    const withT = BR.filter(d => d.thumbs && d.thumbs.length);
    const div = body.append("div").attr("class", "empty");
    div.append("span").text("No scene snapshots exported for this rollout. Snapshots exist for: ");
    withT.forEach((d, i) => { div.append("a").text(short(d.id)).on("click", () => select(d.id)); if (i < withT.length - 1) div.append("span").text(", "); });
    d3.select("#scene-title").text("");
    return;
  }
  const near = nearestThumb(e, S.bt ?? e.onset);
  d3.select("#scene-title").text(`${e.thumbs.length} key frames`);
  e.thumbs.forEach(th => {
    const d = body.append("div").attr("class", "thumb" + (th === near ? " near" : ""))
      .on("click", () => { const r = e.rec.reduce((a, b) => (Math.abs(b.t - th.t) < Math.abs(a.t - th.t) ? b : a)); select(e.id, r.t); });
    d.append("img").attr("src", th.file).attr("alt", `${short(e.id)} at t=${th.t}`);
    d.append("span").text(`t=${th.t} · ${th.label}`);
  });
}

// ---------- selection & orchestration ----------
function select(id, bt) {
  const e = BY.get(id);
  if (!e || !e.branched) return;
  S.slider = -1;
  S.sel = id;
  if (bt != null) S.bt = bt;
  else {
    // default branch point: last recoverable restore, else the one closest to onset
    S.bt = e.lastRecoverable ?? e.rec.reduce((a, b) => (Math.abs(b.t - e.onset) < Math.abs(a.t - e.onset) ? b : a)).t;
  }
  renderAll();
}

// =====================================================================
// Findings — computed live from the data, each opens its evidence
// =====================================================================
function computeFindings() {
  const P = pk(), K = rk();
  const U = BR.filter(e => e.rq1 === "unrecoverable");
  const rescued = U.filter(e => e[K] !== "never").length, after = U.filter(e => e[K] === "after").length;
  const prepost = ft => {
    const E = BR.filter(e => e.ftype === ft), pre = [], post = [];
    E.forEach(e => e.rec.forEach(r => { if (r.t === 0) return; const tau = r.t - e.onset; if (tau >= -60 && tau < 0) pre.push(r[P]); else if (tau >= 0 && tau <= 60) post.push(r[P]); }));
    return [d3.mean(pre), d3.mean(post), pre.length, post.length];
  };
  const dr = prepost("drop"), wo = prepost("wrong_object");
  const TO = BR.filter(e => e.ftype === "timeout").flatMap(e => Object.values(e.seeds).flat());
  const toF = TO.filter(s => s.ok).length, toB = TO.filter(s => s.okb).length;
  const lags = BR.filter(e => e.lag != null).map(e => e.lag);
  const ao = BR.filter(e => e.alarm != null).map(e => e.alarm - e.onset);
  return [
    { tag: "Finding 1 · T3", num: `${rescued} / ${U.length}`, claim: "“Unrecoverable” open-loop labels are too pessimistic",
      ev: `${rescued} of ${U.length} rollouts labelled unrecoverable can be rescued by re-running; ${after} even after failure start (${S.budget ? "time left" : "fresh budget"}).`,
      apply: () => { S.f = { task: null, ftype: null, rq1: "unrecoverable", rerun: null }; S.tau = null; setSort("maxp"); select("libero_10_task01_ep03"); } },
    { tag: "Finding 2 · T1", num: `${fmtP(dr[0])} → ${fmtP(dr[1])}`, claim: "Drop windows close at failure start; wrong-object windows stay open",
      ev: `Mean rescue rate 60 steps before vs. after failure start. Drop: ${fmtP(dr[0])} → ${fmtP(dr[1])}. Wrong object: ${fmtP(wo[0])} → ${fmtP(wo[1])}.`,
      apply: () => { S.f = { task: null, ftype: null, rq1: null, rerun: null }; S.tau = [0, 60]; setSort("brush"); select("libero_10_task08_ep03"); } },
    { tag: "Finding 3 · T5", num: `${toF} vs ${toB}`, claim: "Timeouts are a clock problem, not a state problem",
      ev: `Of ${TO.length} re-runs from timeout rollouts, ${toF} succeed with a fresh budget but only ${toB} within the time left.`,
      apply: () => { S.f = { task: null, ftype: "timeout", rq1: null, rerun: null }; S.tau = null; setSort("onset"); select("libero_10_task07_ep02"); } },
    { tag: "Finding 4 · T2 · caveat", caveat: true, num: `${d3.median(lags) < 0 ? "−" : "+"}${Math.abs(d3.median(lags))} steps`, claim: "The failure-score alarm fires long before the last chance",
      ev: `Median alarm − last chance over ${lags.length} rollouts; alarm precedes failure start in ${ao.filter(v => v < 0).length}/${ao.length}. Its per-rollout threshold fires in every rollout, so it cannot separate rescuable ones.`,
      apply: () => { S.f = { task: null, ftype: null, rq1: null, rerun: null }; S.tau = null; setSort("lag"); select("libero_10_task05_ep05"); } },
  ];
}
function setSort(v) { S.sort = v; d3.select("#v1-sort").property("value", v); }
function renderFindings() {
  const F = computeFindings();
  const box = d3.select("#findings").html("");
  F.forEach((f, i) => {
    const b = box.append("button").attr("class", "finding" + (f.caveat ? " caveat" : "") + (S.finding === i ? " on" : ""))
      .on("click", () => {
        if (S.finding === i) { S.finding = null; S.f = { task: null, ftype: null, rq1: null, rerun: null }; S.tau = null; clearBrush(); renderAll(); return; }
        S.finding = i; f.apply();
      });
    b.append("span").attr("class", "tag").text(f.tag);
    b.append("span").attr("class", "num").text(f.num);
    b.append("span").attr("class", "claim").text(f.claim);
    b.append("span").attr("class", "ev").text(f.ev);
  });
}

// ---------- SVG export (figure-ready) ----------
function exportSVG(id) {
  const src = document.getElementById(id);
  if (!src) return;
  const clone = src.cloneNode(true);
  const a = src.querySelectorAll("*"), b = clone.querySelectorAll("*");
  const props = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "fill-opacity", "font-size", "font-weight", "font-family", "text-anchor"];
  a.forEach((el, i) => {
    const cs = getComputedStyle(el);
    props.forEach(p => { const v = cs.getPropertyValue(p); if (v) b[i].style.setProperty(p, v); });
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.style.background = "#fcfcfb";
  const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = `rubicon_${id.replace("-svg", "")}.svg`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderAll() {
  renderFindings();
  renderChips(); renderO1(); renderO2(); renderV4(); renderV1(); renderV2(); renderV3(); renderScene();
}

// ---------- boot ----------
d3.json("data/rubicon.json").then(data => {
  DATA = data;
  EPS = data.episodes;
  EPS.forEach(e => BY.set(e.id, e));
  BR = EPS.filter(e => e.branched);
  select("libero_10_task09_ep05");
  d3.json("data/traj.json").then(t => { TRAJ = t; renderV3(); });
}).catch(err => {
  document.getElementById("app").innerHTML = `<p style="padding:20px">Could not load data/rubicon.json (${err}). Run <code>python3 prep.py</code>, then serve this folder with <code>python3 -m http.server</code> and open <code>http://localhost:8000</code>.</p>`;
});

d3.select("#b-fresh").on("click", () => { S.budget = false; d3.select("#b-fresh").classed("on", true); d3.select("#b-budget").classed("on", false); renderAll(); });
d3.select("#b-budget").on("click", () => { S.budget = true; d3.select("#b-budget").classed("on", true); d3.select("#b-fresh").classed("on", false); renderAll(); });
d3.select("#v1-sort").on("change", function () { S.sort = this.value; renderV1(); });
d3.select("#v3-slider").on("input", function () { S.slider = +this.value; renderV3(); });
d3.selectAll(".exp").on("click", function () { exportSVG(this.dataset.svg); });
d3.select("#help-btn").on("click", () => d3.select("#help").attr("hidden", null));
d3.select("#help-close").on("click", () => d3.select("#help").attr("hidden", true));
d3.select("#help").on("click", ev => { if (ev.target.id === "help") d3.select("#help").attr("hidden", true); });
window.addEventListener("keydown", ev => {
  if (!S.sel || !["ArrowLeft", "ArrowRight"].includes(ev.key) || ev.target.tagName === "INPUT") return;
  const ts = BY.get(S.sel).rec.map(r => r.t), i = ts.indexOf(S.bt);
  const j = Math.max(0, Math.min(ts.length - 1, i + (ev.key === "ArrowRight" ? 1 : -1)));
  if (j !== i) { S.bt = ts[j]; S.slider = -1; renderAll(); }
});
let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => DATA && renderAll(), 150); });
})();
