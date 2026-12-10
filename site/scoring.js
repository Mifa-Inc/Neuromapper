/*
 * Neuromapper scoring engine.
 * Pure functions, no DOM. All thresholds and weights come from the encoded
 * bundle (data.config, item.w), never from this file.
 *
 * Answers: { [itemId]: number | null }
 *   number = raw option value, null = "I don't know" / "not applicable" /
 *   "rather not answer" (excluded), undefined = not answered yet.
 */
(function (root) {
  'use strict';

  const LEVELS = ['faible', 'intermediaire', 'marque'];

  function scaleMax(data, item) {
    return data.scales[item.scale].max;
  }

  /** Raw answer -> 0..1 (not reversed), or null. */
  function norm(data, item, raw) {
    if (raw === null || raw === undefined) return null;
    return raw / scaleMax(data, item);
  }

  /** Raw answer -> 0..1, reversed when the item is reversed. */
  function keyed(data, item, raw) {
    const v = norm(data, item, raw);
    if (v === null) return null;
    return item.rev ? 1 - v : v;
  }

  function levelOf(cfg, score) {
    if (score === null) return null;
    if (score < cfg.levels.low_max) return 'faible';
    if (score < cfg.levels.marked_min) return 'intermediaire';
    return 'marque';
  }

  function rank(level) {
    return LEVELS.indexOf(level);
  }

  /** Weighted mean of keyed answers for a list of items, scaled 0..4. */
  function weightedScore(data, items, answers, minAnswered) {
    let sum = 0;
    let wsum = 0;
    let answered = 0;
    for (const item of items) {
      const v = keyed(data, item, answers[item.id]);
      if (v === null) continue;
      const w = item.w || 1;
      sum += v * w;
      wsum += w;
      answered += 1;
    }
    if (!items.length || answered / items.length < minAnswered || wsum === 0) {
      return { score: null, answered };
    }
    return { score: (sum / wsum) * 4, answered };
  }

  function dimensions(data, answers) {
    const cfg = data.config;
    const out = {};
    for (const dim of Object.keys(data.dimensions)) {
      const items = data.items.filter((i) => i.dim === dim && !i.trap);
      const { score, answered } = weightedScore(data, items, answers, cfg.dim_min_answered);
      out[dim] = { score, level: levelOf(cfg, score), answered, total: items.length };
    }
    return out;
  }

  /** Childhood status for one sub-section (EA or EH): present / some / few / na. */
  function childhoodStatus(cfg, raws) {
    const answered = raws.filter((r) => r !== null && r !== undefined);
    if (answered.length < cfg.childhood.min_answered) {
      return { status: 'na', mean: null, answered: answered.length, total: raws.length };
    }
    const mean = answered.reduce((a, b) => a + b, 0) / answered.length;
    const clear = answered.filter((r) => r === 2).length;
    let status = 'few';
    if (mean >= cfg.childhood.present_mean && clear >= cfg.childhood.present_clear) status = 'present';
    else if (mean >= cfg.childhood.some_mean || clear >= 1) status = 'some';
    return { status, mean, answered: answered.length, total: raws.length };
  }

  function childhood(data, answers) {
    const cfg = data.config;
    const out = {};
    for (const group of ['EA', 'EH']) {
      const raws = data.items.filter((i) => i.dim === group && !i.trap).map((i) => answers[i.id]);
      out[group] = childhoodStatus(cfg, raws);
    }
    const traces = data.items.find((i) => i.traces);
    out.traces = traces ? answers[traces.id] ?? null : null;
    return out;
  }

  function impact(data, answers) {
    const cfg = data.config.impact;
    const items = data.items.filter((i) => i.part === 'R');
    const scored = items.filter((i) => !cfg.exclude.includes(i.id));
    const raws = scored.map((i) => answers[i.id]).filter((r) => r !== null && r !== undefined);
    const mean = raws.length ? raws.reduce((a, b) => a + b, 0) / raws.length : null;
    const contexts = {};
    for (const item of items) {
      if (!item.ctx || ['global', 'soi', 'epuisement'].includes(item.ctx)) continue;
      const r = answers[item.id];
      contexts[item.ctx] = contexts[item.ctx] || (r !== null && r !== undefined && r >= cfg.ctx_item_min);
    }
    const multi = Object.values(contexts).filter(Boolean).length;
    return {
      present: mean !== null && mean >= cfg.present_mean,
      mean,
      contexts,
      multi: multi >= cfg.ctx_min,
    };
  }

  function profiles(dims, child, imp) {
    const lv = (d) => rank(dims[d].level);
    const social = ['A1', 'A2'];
    const rrb = ['A3', 'A4', 'A5'];
    const tsa = { status: 'faible', missing: [] };
    const socialMarked = social.some((d) => lv(d) === 2);
    const rrbMarked = rrb.some((d) => lv(d) === 2);
    const socialMid = social.some((d) => lv(d) >= 1);
    const rrbMid = rrb.some((d) => lv(d) >= 1);
    if (!socialMarked) tsa.missing.push('social');
    if (!rrbMarked) tsa.missing.push('rrb');
    if (!imp.present) tsa.missing.push('impact');
    if (child.EA.status !== 'present') tsa.missing.push(child.EA.status === 'na' ? 'enfance_na' : 'enfance');
    if (!tsa.missing.length) tsa.status = 'marque';
    else if (socialMid && rrbMid) tsa.status = 'notable';

    const core = ['H1', 'H5', 'H2', 'H3'];
    const tdah = { status: 'faible', missing: [] };
    const anyMarked = core.some((d) => lv(d) === 2);
    const mids = core.filter((d) => lv(d) >= 1).length;
    if (!anyMarked) tdah.missing.push('dimensions');
    if (!imp.multi) tdah.missing.push('impact_multi');
    if (child.EH.status !== 'present') tdah.missing.push(child.EH.status === 'na' ? 'enfance_na' : 'enfance');
    if (!tdah.missing.length) tdah.status = 'marque';
    else if (anyMarked || mids >= 2) tdah.status = 'notable';
    return { TSA: tsa, TDAH: tdah };
  }

  function pointsFor(table, count) {
    let pts = 0;
    for (const [k, v] of Object.entries(table)) {
      if (count >= Number(k)) pts = Math.max(pts, v);
    }
    return pts;
  }

  function wordCount(text) {
    return text.split(/\s+/).filter(Boolean).length;
  }

  function reliability(data, answers, times, informantBonus) {
    const cfg = data.config.reliability;
    const byId = Object.fromEntries(data.items.map((i) => [i.id, i]));

    // Infrequency items.
    let hits = 0;
    for (const item of data.items.filter((i) => i.trap)) {
      const raw = answers[item.id];
      if (raw === null || raw === undefined) continue;
      if (item.scale === 'E' ? raw >= cfg.trap_E_raw : norm(data, item, raw) >= cfg.trap_F_norm) hits += 1;
    }
    const trapPts = pointsFor(cfg.trap_points, hits);

    // Consistency pairs (compared on raw, non-reversed values).
    let incoherent = 0;
    for (const pair of Object.values(data.pairs)) {
      const a = norm(data, byId[pair.a], answers[pair.a]);
      const b = norm(data, byId[pair.b], answers[pair.b]);
      if (a === null || b === null) continue;
      const tol = pair.tol ?? cfg.pair_tol;
      const bad = pair.type === 'inverse' ? Math.abs(a + b - 1) >= tol : Math.abs(a - b) >= tol;
      if (bad) incoherent += 1;
    }
    const incohPts = pointsFor(cfg.incoh_points, incoherent);

    // Generalized maximal answers.
    const pool = data.items.filter((i) => i.part === 'Q' && i.scale === 'F' && !i.trap && !i.rev && i.dim !== 'D');
    const answered = pool.filter((i) => answers[i.id] !== null && answers[i.id] !== undefined);
    const maxed = answered.filter((i) => answers[i.id] === scaleMax(data, i)).length;
    const overProp = answered.length ? maxed / answered.length : 0;
    const overPts = overProp > cfg.over_prop && (!cfg.over_needs_trap || hits >= 1) ? 1 : 0;

    // Response pace.
    let timed = 0;
    let fast = 0;
    for (const [id, ms] of Object.entries(times || {})) {
      const item = byId[id];
      if (!item || typeof ms !== 'number') continue;
      timed += 1;
      const minS = Math.max(cfg.pace_min_s, cfg.pace_s_per_word * wordCount(item.text));
      if (ms / 1000 < minS) fast += 1;
    }
    const paceProp = timed ? fast / timed : 0;
    const pacePts = paceProp > cfg.pace_prop ? 1 : 0;

    const infoPts = informantBonus ? cfg.informant_bonus : 0;
    const points = Math.max(0, trapPts + incohPts + overPts + pacePts + infoPts);
    const level = points <= cfg.high_max ? 'elevee' : points <= cfg.moderate_max ? 'moderee' : 'limitee';
    return {
      level,
      points,
      components: {
        traps: { hits, points: trapPts },
        incoherence: { count: incoherent, total: Object.keys(data.pairs).length, points: incohPts },
        over: { prop: overProp, points: overPts },
        pace: { prop: paceProp, points: pacePts },
        informant: { points: infoPts },
      },
    };
  }

  function flags(data, answers) {
    const out = new Set();
    for (const item of data.items.filter((i) => i.flag)) {
      const raw = answers[item.id];
      if (raw === null || raw === undefined) continue;
      const hit = item.scale === 'B' ? raw === 1 : norm(data, item, raw) >= item.thr;
      if (hit) out.add(item.flag);
    }
    return [...out];
  }

  function camouflage(data, answers, dims, child, prof) {
    const c = data.config.camouflage;
    const C = dims.C.score;
    const exh = answers[c.exh_item];
    const alert =
      prof.TSA.status !== 'marque' &&
      C !== null && C >= c.C_min &&
      exh !== null && exh !== undefined && exh >= c.exh_raw &&
      ['present', 'some'].includes(child.EA.status);
    const anx = answers[c.anx_item];
    return { alert, anxiety: alert && anx !== null && anx !== undefined && anx >= c.anx_raw };
  }

  function support(data, answers) {
    return data.config.support.some(([id, min]) => {
      const r = answers[id];
      return r !== null && r !== undefined && r >= min;
    });
  }

  /** Informant: per-dimension scores and comparison with self. */
  function informant(data, inf, selfDims, selfChild) {
    if (!inf) return null;
    const cfg = data.config;
    const out = {};
    if (inf.actuel) {
      const dims = {};
      const compare = {};
      for (const dim of Object.keys(data.dimensions)) {
        const items = data.informant.actuel.filter((i) => i.dim === dim).map((i) => ({ ...i, scale: 'FI', w: 1 }));
        const { score } = weightedScore(data, items, inf.actuel.answers, cfg.informant.min_answered);
        dims[dim] = { score, level: levelOf(cfg, score) };
        const self = selfDims[dim].score;
        if (score === null || self === null) compare[dim] = null;
        else if (Math.abs(score - self) < cfg.informant.gap_min) compare[dim] = 'convergent';
        else compare[dim] = score < self ? 'proche_plus_bas' : 'proche_plus_haut';
      }
      out.actuel = { dims, compare, meta: inf.actuel.meta || {} };
    }
    if (inf.enfance) {
      const child = {};
      for (const group of ['EA', 'EH']) {
        const raws = data.informant.enfance.filter((i) => i.dim === group).map((i) => inf.enfance.answers[i.id]);
        child[group] = childhoodStatus(cfg, raws);
      }
      const convergent = ['EA', 'EH'].some(
        (g) => selfChild[g].status === 'present' && child[g].status === 'present'
      );
      out.enfance = { child, convergent, meta: inf.enfance.meta || {} };
    }
    return out;
  }

  function score(data, state) {
    const answers = state.answers || {};
    const dims = dimensions(data, answers);
    const child = childhood(data, answers);
    const imp = impact(data, answers);
    const prof = profiles(dims, child, imp);
    const inf = informant(data, state.informants, dims, child);
    const bonus = !!(inf && inf.enfance && inf.enfance.convergent);
    return {
      dims,
      childhood: child,
      impact: imp,
      profiles: prof,
      reliability: reliability(data, answers, state.times, bonus),
      flags: flags(data, answers),
      camouflage: camouflage(data, answers, dims, child, prof),
      support: support(data, answers),
      informant: inf,
    };
  }

  const api = { score, norm, keyed, levelOf, dimensions, childhood, impact, profiles, reliability, flags };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NMScore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
