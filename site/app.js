/* Neuromapper app: rendering, navigation, storage, informant codes, print. */
(function () {
  'use strict';

  const S = window.NM_STRINGS;
  const KEY = 'neuromapper.v1';
  const KEY_P = 'neuromapper.proche.v1';
  const app = document.getElementById('app');
  const printRoot = document.getElementById('print');

  let DATA = null;
  let BY_ID = {};
  let STEPS = [];
  let st = null; // own session
  let pst = null; // informant session (on an invited device)
  let view = 'home';
  let shownAt = 0;
  let flash = '';

  /* ---------- helpers ---------- */

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmt = (s, vars = {}) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

  const SUFFIX = { m: '', f: 'e', n: '·e' };

  /** Grammatical agreement tokens, then French typography (narrow no-break spaces). */
  function txt(s, { g, p, pg } = {}) {
    let out = String(s)
      .replace(/\{e\}/g, SUFFIX[g ?? st?.gender ?? 'n'] ?? '·e')
      .replace(/\{pe\}/g, SUFFIX[pg ?? 'n'] ?? '·e')
      .replace(/\{p\}/g, p ?? '');
    return out;
  }

  function typo(html) {
    return html
      .replace(/ ([:;?!»])/g, '\u202F$1')
      .replace(/« /g, '«\u202F');
  }

  /** Plain text -> safe HTML with agreement and typography. */
  const T = (s, ctx) => typo(esc(txt(s, ctx)));
  /** Trusted HTML string (from strings.js) with agreement and typography. */
  const H = (s, ctx) => typo(txt(s, ctx));

  function load(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch (e) {
      return null;
    }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
      if (pst) localStorage.setItem(KEY_P, JSON.stringify(pst));
    } catch (e) {
      /* storage unavailable: session lives in memory only */
    }
  }

  async function decodeBundle() {
    const bin = Uint8Array.from(atob(window.NM_DATA), (c) => c.charCodeAt(0));
    const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }

  const b64u = {
    enc: (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    dec: (s) => {
      const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
      return Uint8Array.from(b, (c) => c.charCodeAt(0));
    },
  };
  const utf8 = { enc: (s) => new TextEncoder().encode(s), dec: (b) => new TextDecoder().decode(b) };

  function freshState(prev) {
    return {
      v: 1,
      gender: prev?.gender ?? null,
      calm: prev?.calm ?? false,
      name: prev?.name ?? '',
      pos: 0,
      answers: {},
      times: {},
      done: false,
      doneAt: null,
      informants: {},
    };
  }

  /** Stored answers -> numbers or null for the scoring engine. */
  function forScore(answers) {
    const out = {};
    for (const [k, v] of Object.entries(answers)) out[k] = typeof v === 'number' ? v : null;
    return out;
  }

  /* ---------- steps ---------- */

  function buildSteps() {
    const steps = [];
    const Q = DATA.order.Q;
    const n = DATA.config.subparts;
    const size = Math.ceil(Q.length / n);
    for (let k = 0; k < n; k++) {
      steps.push({ t: k === 0 ? 'intro' : 'pause', part: 'Q', k: k + 1 });
      for (const id of Q.slice(k * size, (k + 1) * size)) steps.push({ t: 'item', id, part: 'Q', k: k + 1 });
    }
    for (const part of ['E', 'R', 'S']) {
      steps.push({ t: 'intro', part });
      for (const id of DATA.order[part]) steps.push({ t: 'item', id, part });
    }
    return steps;
  }

  const itemSteps = () => STEPS.filter((s) => s.t === 'item');

  function optionsFor(item, scaleKey) {
    const scale = DATA.scales[scaleKey || item.scale];
    const opts = scale.options.map(([label, value]) => ({ label, code: value === null ? 'dk' : value }));
    if (item.nc) opts.push({ label: DATA.option_extra.nc, code: 'nc' });
    if (item.pnr) opts.push({ label: DATA.option_extra.pnr, code: 'pnr' });
    return { scale, opts };
  }

  /* ---------- shared fragments ---------- */

  const crisis = () => `<p class="crisis">${typo(S.crisis)}</p>`;

  function brand() {
    return `<div class="brand"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="12" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 6 L17 14 L14 22 L11 14 Z" fill="currentColor"/></svg><span>${esc(S.appName)}</span></div>`;
  }

  function render(html) {
    app.innerHTML = html;
    const h = app.querySelector('h1');
    if (h) {
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }

  function on(sel, ev, fn) {
    app.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
  }

  /* ---------- home ---------- */

  function renderHome() {
    view = 'home';
    const started = st.pos > 0 || Object.keys(st.answers).length > 0;
    const genders = Object.entries(S.home.genders)
      .map(
        ([k, label]) =>
          `<button type="button" class="chip" role="radio" aria-checked="${st.gender === k}" data-g="${k}">${esc(label)}</button>`
      )
      .join('');
    render(`
      <main class="screen home">
        ${brand()}
        <h1>${T(S.home.title)}</h1>
        <p class="lead">${T(fmt(S.home.lead, { n: Math.round(itemSteps().length / 10) * 10 }))}</p>
        ${flash ? `<p class="flash" role="status">${T(flash)}</p>` : ''}
        <div class="card"><strong>${T(S.home.notDiagTitle)}</strong><span>${T(S.home.notDiag)}</span></div>
        <fieldset class="group">
          <legend>${T(S.home.genderQ)}</legend>
          <div class="chips" role="radiogroup">${genders}</div>
          <p class="error" id="g-err" hidden>${T(S.home.genderMissing)}</p>
        </fieldset>
        <label class="card toggle">
          <span><strong>${T(S.home.calmTitle)}</strong><span>${T(S.home.calmDesc)}</span></span>
          <input type="checkbox" id="calm" ${st.calm ? 'checked' : ''}>
        </label>
        <div class="spacer"></div>
        <div class="actions">
          ${
            st.done
              ? `<button class="btn primary" id="results">${T(S.home.results)}</button>`
              : started
                ? `<button class="btn primary" id="resume">${T(S.home.resume)}</button>`
                : `<button class="btn primary" id="start">${T(S.home.start)}</button>`
          }
          ${started ? `<button class="btn ghost" id="restart">${T(S.home.restart)}</button>` : ''}
          <button class="btn ghost" id="consult">${T(S.home.consult)}</button>
          ${started ? `<button class="btn ghost danger" id="clear">${T(S.home.clear)}</button>` : ''}
        </div>
        <footer>${T(S.noNetwork)}${crisis()}</footer>
      </main>`);
    flash = '';
    on('[data-g]', 'click', (e) => {
      st.gender = e.currentTarget.dataset.g;
      save();
      renderHome();
    });
    on('#calm', 'change', (e) => {
      st.calm = e.target.checked;
      applyMode();
      save();
    });
    const go = () => {
      if (!st.gender) {
        app.querySelector('#g-err').hidden = false;
        return;
      }
      renderRun();
    };
    on('#start', 'click', go);
    on('#resume', 'click', go);
    on('#results', 'click', renderResults);
    on('#consult', 'click', () => renderConsult(renderHome));
    on('#restart', 'click', () => {
      if (!confirm(S.home.clearConfirm)) return;
      st = freshState(st);
      save();
      renderHome();
    });
    on('#clear', 'click', () => {
      if (!confirm(S.home.clearConfirm)) return;
      try {
        localStorage.removeItem(KEY);
      } catch (e) {}
      st = freshState(null);
      flash = S.home.cleared;
      applyMode();
      renderHome();
    });
  }

  function applyMode() {
    document.body.classList.toggle('calm', !!(pst ? pst.calm : st.calm));
  }

  /* ---------- questionnaire runner ---------- */

  function renderRun() {
    view = 'run';
    if (st.pos >= STEPS.length) return finish();
    const step = STEPS[st.pos];
    if (step.t === 'item') return renderItem(step);
    const part = S.parts[step.part];
    const consigne = step.part === 'Q' && step.k > 1 ? null : DATA.consignes[step.part];
    const isPause = step.t === 'pause';
    render(`
      <main class="screen intro">
        ${topbar(false)}
        <p class="eyebrow">${T(step.part === 'Q' ? fmt(part.sub, { k: step.k }) : '')}</p>
        <h1>${T(isPause ? S.pauseTitle : part.title)}</h1>
        ${isPause ? `<p class="lead">${T(S.pauseText)}</p>` : ''}
        ${consigne ? `<p class="lead">${T(consigne)}</p>` : ''}
        <div class="spacer"></div>
        <div class="actions">
          <button class="btn primary" id="next">${T(S.continue)}</button>
          ${isPause ? `<button class="btn ghost" id="stop">${T(S.stopHere)}</button>` : ''}
        </div>
        <footer>${crisis()}</footer>
      </main>`);
    on('#next', 'click', () => {
      st.pos += 1;
      save();
      renderRun();
    });
    on('#stop', 'click', () => {
      st.pos += 1;
      save();
      renderHome();
    });
    bindTopbar();
  }

  function topbar(withBack = true) {
    return `<div class="topbar">
      ${withBack && st.pos > 0 ? `<button class="icon" id="back" aria-label="${esc(S.q.back)}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 5 L8 12 L15 19"/></svg><span class="calm-only">${esc(S.q.backShort)}</span></button>` : '<span></span>'}
      <span class="small">${esc(S.appName)}</span>
      <button class="link" id="pause">${esc(S.q.pause)}</button>
    </div>`;
  }

  function bindTopbar() {
    on('#back', 'click', () => {
      st.pos = Math.max(0, st.pos - 1);
      save();
      renderRun();
    });
    on('#pause', 'click', () => {
      save();
      renderHome();
    });
  }

  function questionScreen({ item, text, scaleKey, value, counter, progress, label, onAnswer, top, calm }) {
    const { scale, opts } = optionsFor(item, scaleKey);
    const chip = label ?? scale.label;
    const optsHtml = calm
      ? `<fieldset class="radios" aria-labelledby="qtext">${opts
          .map(
            (o, i) =>
              `<label class="radio"><input type="radio" name="opt" value="${i}" ${value === o.code ? 'checked' : ''}><span>${T(o.label)}</span></label>`
          )
          .join('')}</fieldset><button class="btn primary" id="next" ${value === undefined ? 'disabled' : ''}>${esc(S.q.next)}</button>`
      : `<div class="options" role="radiogroup" aria-labelledby="qtext">${opts
          .map(
            (o, i) =>
              `<button type="button" class="opt" role="radio" aria-checked="${value === o.code}" data-i="${i}">${T(o.label)}</button>`
          )
          .join('')}</div>`;
    render(`
      <main class="screen question">
        ${top}
        <div class="progress" aria-hidden="true"><div></div></div>
        <p class="small counter">${esc(counter)}</p>
        ${chip ? `<p class="chip-label">${T(chip)}</p>` : ''}
        <h1 id="qtext">${text}</h1>
        ${optsHtml}
        <div class="spacer"></div>
        <p class="hint">${T(S.q.hint)}</p>
        <footer><p>${typo(S.crisisShort)}</p></footer>
      </main>`);
    app.querySelector('.progress div').style.width = `${(progress * 100).toFixed(1)}%`;
    shownAt = performance.now();
    if (calm) {
      let picked = value === undefined ? null : opts.findIndex((o) => o.code === value);
      on('input[name=opt]', 'change', (e) => {
        picked = Number(e.target.value);
        app.querySelector('#next').disabled = false;
      });
      on('#next', 'click', () => picked !== null && picked >= 0 && onAnswer(opts[picked].code, false));
    } else {
      on('.opt', 'click', (e) => {
        const i = Number(e.currentTarget.dataset.i);
        app.querySelectorAll('.opt').forEach((b, j) => b.setAttribute('aria-checked', String(j === i)));
        onAnswer(opts[i].code, true);
      });
    }
    keyHandler = (e) => {
      const n = Number(e.key);
      if (!calm && n >= 1 && n <= opts.length && !e.altKey && !e.ctrlKey && !e.metaKey) {
        app.querySelectorAll('.opt')[n - 1]?.click();
      }
    };
  }

  let keyHandler = null;
  document.addEventListener('keydown', (e) => {
    if (keyHandler && (view === 'run' || view === 'proche-run')) keyHandler(e);
  });

  function renderItem(step) {
    const item = BY_ID[step.id];
    const items = itemSteps();
    const idx = items.indexOf(step);
    questionScreen({
      item,
      text: T(item.text),
      value: st.answers[item.id],
      counter: fmt(S.q.counter, { i: idx + 1, n: items.length }),
      progress: idx / items.length,
      top: topbar(),
      calm: st.calm,
      onAnswer: (code, auto) => {
        if (st.times[item.id] === undefined) st.times[item.id] = Math.round(performance.now() - shownAt);
        st.answers[item.id] = code;
        st.pos += 1;
        save();
        if (auto) setTimeout(renderRun, 160);
        else renderRun();
      },
    });
    bindTopbar();
  }

  function finish() {
    st.done = true;
    st.doneAt = st.doneAt || new Date().toISOString();
    st.pos = STEPS.length;
    save();
    renderResults();
  }

  /* ---------- results ---------- */

  function levelBar(level) {
    const n = level ? ['faible', 'intermediaire', 'marque'].indexOf(level) + 1 : 0;
    return `<div class="bar" aria-hidden="true">${[1, 2, 3].map((k) => `<span class="${k <= n ? 'on' : ''}"></span>`).join('')}</div>`;
  }

  function dimRows(keys, r) {
    return keys
      .map((d) => {
        const dim = DATA.dimensions[d];
        const lvl = r.dims[d].level;
        return `<div class="dim"><div class="dim-head"><span>${T(dim.name)}</span><strong>${esc(S.results.levels[lvl])}</strong></div>${levelBar(lvl)}<details><summary>${T('À quoi ça correspond ?')}</summary><p>${T(dim.desc)}</p></details></div>`;
      })
      .join('');
  }

  function profileText(kind, prof) {
    const texts = kind === 'TSA' ? S.results.tsaText : S.results.tdahText;
    const missing = prof.missing.map((m) => S.results.missing[m]).filter(Boolean);
    const list = missing.length > 1 ? missing.slice(0, -1).join(', ') + S.results.and + missing.at(-1) : missing[0] || '';
    return T(fmt(texts[prof.status], { missing: list }));
  }

  function computeResults() {
    return window.NMScore.score(DATA, {
      answers: forScore(st.answers),
      times: st.times,
      informants: Object.keys(st.informants || {}).length
        ? Object.fromEntries(
            Object.entries(st.informants).map(([k, v]) => [k, { answers: forScore(v.answers), meta: v.meta }])
          )
        : null,
    });
  }

  function renderResults() {
    view = 'results';
    const r = computeResults();
    const R = S.results;
    const comp = r.reliability.components;
    const relItems = [];
    if (comp.traps.points > 0) relItems.push(R.relItems.traps);
    if (comp.incoherence.points > 0) relItems.push(R.relItems.incoherence);
    if (comp.over.points > 0) relItems.push(R.relItems.over);
    if (comp.pace.points > 0) relItems.push(R.relItems.pace);
    if (comp.informant.points < 0) relItems.push(R.relItems.informant);
    if (!relItems.length) relItems.push(R.relItems.none);

    const ch = r.childhood;
    const ctxList = Object.entries(r.impact.contexts)
      .filter(([, v]) => v)
      .map(([k]) => R.contexts[k]);
    const flags = r.flags.map((f) => `<li>${T(DATA.messages[f])}</li>`).join('');

    let inf = '';
    if (r.informant && (r.informant.actuel || r.informant.enfance)) {
      const rows = r.informant.actuel
        ? Object.keys(DATA.dimensions)
            .map((d) => `<tr><th scope="row">${T(DATA.dimensions[d].name)}</th><td>${esc(R.cmp[r.informant.actuel.compare[d]])}</td></tr>`)
            .join('')
        : '';
      const child = r.informant.enfance
        ? `<p>${T(R.infChild)}${['EA', 'EH']
            .map((g) => T(R.child[g]) + esc(R.child[r.informant.enfance.child[g].status]))
            .join(' · ')}</p>`
        : '';
      inf = `<section class="card"><h2>${T(R.infTitle)}</h2>${rows ? `<h3>${T(R.infActuel)}</h3><table class="cmp">${rows}</table>` : ''}${child ? `<h3>${T(R.infEnfance)}</h3>${child}` : ''}<p class="small">${T(R.cmpNote)}</p></section>`;
    }

    render(`
      <main class="screen results">
        <div class="topbar"><span></span><span class="small">${esc(S.appName)}</span><button class="link" id="home">${esc(R.home)}</button></div>
        <h1>${T(R.title)}</h1>
        ${flash ? `<p class="flash" role="status">${T(flash)}</p>` : ''}
        <p class="lead">${T(R.lead)}</p>
        ${r.support ? `<section class="card support" role="note"><h2>${T(R.supportTitle)}</h2><p>${H(R.support)}</p></section>` : ''}
        <section class="card">
          <div class="row"><h2>${T(R.relTitle)}</h2><strong class="rel-${r.reliability.level}">${esc(R.rel[r.reliability.level])}</strong></div>
          <div class="bar rel" aria-hidden="true">${[1, 2, 3].map((k) => `<span class="${k <= { elevee: 3, moderee: 2, limitee: 1 }[r.reliability.level] ? 'on' : ''}"></span>`).join('')}</div>
          <ul>${relItems.map((t) => `<li>${T(t)}</li>`).join('')}</ul>
          <details><summary>${T(R.relMoreTitle)}</summary><p>${T(R.relMore)}</p></details>
        </section>
        <section class="card">
          <h2>${T(R.tsaTitle)}</h2>
          <p class="status">${esc(R.status[r.profiles.TSA.status])}</p>
          <p>${profileText('TSA', r.profiles.TSA)}</p>
          ${dimRows(['A1', 'A2', 'A3', 'A4', 'A5'], r)}
          ${r.camouflage.alert ? `<p class="note">${T(R.camoAlert)}${r.camouflage.anxiety ? ' ' + T(R.camoAnx) : ''}</p>` : ''}
        </section>
        <section class="card">
          <h2>${T(R.tdahTitle)}</h2>
          <p class="status">${esc(R.status[r.profiles.TDAH.status])}</p>
          <p>${profileText('TDAH', r.profiles.TDAH)}</p>
          ${dimRows(['H1', 'H5', 'H2', 'H3'], r)}
          <p class="small">${T(R.both)}</p>
        </section>
        <section class="card">
          <h2>${T(R.assocTitle)}</h2>
          <p class="small">${T(R.assocLead)}</p>
          ${dimRows(['H4', 'C'], r)}
        </section>
        <section class="card">
          <h2>${T(R.childTitle)}</h2>
          <p>${T(R.child.EA)}${esc(R.child[ch.EA.status])}</p>
          <p>${T(R.child.EH)}${esc(R.child[ch.EH.status])}</p>
          ${ch.traces === 1 ? `<p>${T(R.child.traces)}</p>` : ''}
          <p>${T(r.impact.present ? R.impactLine.yes : R.impactLine.no)}${ctxList.length ? T(fmt(R.impactIn, { list: ctxList.join(', ') })) : ''}</p>
        </section>
        ${flags ? `<section class="card warm"><h2>${T(R.flagsTitle)}</h2><p class="small">${T(R.flagsLead)}</p><ul>${flags}</ul></section>` : ''}
        ${inf}
        <div class="actions">
          <button class="btn primary" id="invite">${T(R.invite)}</button>
          <button class="btn secondary" id="pdf">${T(R.pdf)}</button>
          <p class="small center">${T(R.pdfHint)}</p>
          <button class="btn ghost" id="consult">${T(R.consult)}</button>
        </div>
        <footer>${crisis()}</footer>
      </main>`);
    flash = '';
    renderPrint(r);
    on('#home', 'click', renderHome);
    on('#invite', 'click', () => renderInvite());
    on('#pdf', 'click', () => window.print());
    on('#consult', 'click', () => renderConsult(renderResults));
  }

  /* ---------- print (doctor's PDF) ---------- */

  function renderPrint(r) {
    const P = S.print;
    const R = S.results;
    const date = new Date(st.doneAt || Date.now()).toLocaleDateString('fr-FR');
    const pctg = (x) => Math.round(x * 100);
    const comp = r.reliability.components;
    const actuel = r.informant?.actuel;
    const rows = ['A1', 'A2', 'A3', 'A4', 'A5', 'H1', 'H5', 'H2', 'H3', 'H4', 'C']
      .map((d) => {
        const infL = actuel ? R.levels[actuel.dims[d].level] : '—';
        const cmp = actuel ? R.cmp[actuel.compare[d]] : '—';
        return `<tr><td>${T(DATA.dimensions[d].name)}</td><td>${esc(R.levels[r.dims[d].level])}</td><td>${esc(infL)}</td><td>${esc(cmp)}</td></tr>`;
      })
      .join('');
    const childTxt = (g) =>
      `${T(R.child[g])}${esc(R.child[r.childhood[g].status])}${r.informant?.enfance ? ' ; proche : ' + esc(R.child[r.informant.enfance.child[g].status]) : ''}`;
    const ctx = Object.entries(r.impact.contexts)
      .map(([k, v]) => `${esc(R.contexts[k])} : ${v ? 'oui' : 'non'}`)
      .join(' · ');
    const flags = r.flags.length ? `<ul>${r.flags.map((f) => `<li>${T(DATA.flag_labels[f])}</li>`).join('')}</ul>` : `<p>${T(P.noFlags)}</p>`;
    printRoot.innerHTML = `
      <header><h1>${T(P.title)}</h1><p>${T(st.name ? fmt(P.metaName, { name: st.name, date }) : fmt(P.meta, { date }))}</p></header>
      <p class="notice">${typo(P.notice)}</p>
      <p><strong>${T(fmt(P.synth, { tsa: R.status[r.profiles.TSA.status], tdah: R.status[r.profiles.TDAH.status] }))}</strong></p>
      <h2>${T(P.dimsTitle)}</h2>
      <table><thead><tr><th>${esc(P.colDim)}</th><th>${esc(P.colSelf)}</th><th>${esc(P.colInf)}</th><th>${esc(P.colCmp)}</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="cols">
        <div><h2>${T(P.childTitle)}</h2><p>${childTxt('EA')}</p><p>${childTxt('EH')}</p>${r.childhood.traces === 1 ? `<p>${T('Documents d\'époque disponibles.')}</p>` : ''}</div>
        <div><h2>${T(P.impactTitle)}</h2><p>${T(r.impact.present ? 'Retentissement présent.' : 'Retentissement faible.')}</p><p>${ctx}</p></div>
      </div>
      <div class="cols">
        <div><h2>${T(fmt(P.relTitle, { level: R.rel[r.reliability.level] }))}</h2>
          <p>${T(fmt(P.relLines.traps, { n: comp.traps.hits }))}<br>${T(fmt(P.relLines.incoherence, { n: comp.incoherence.count, t: comp.incoherence.total }))}<br>${T(fmt(P.relLines.over, { p: pctg(comp.over.prop) }))}<br>${T(fmt(P.relLines.pace, { p: pctg(comp.pace.prop) }))}<br>${T(fmt(P.relLines.informant, { v: comp.informant.points < 0 ? P.yes : P.no }))}</p></div>
        <div><h2>${T(P.flagsTitle)}</h2>${flags}</div>
      </div>
      <footer>${T(P.footer)}</footer>`;
  }

  /* ---------- consult ---------- */

  function renderConsult(back) {
    view = 'consult';
    const C = S.consult;
    render(`
      <main class="screen consult">
        <div class="topbar"><button class="link" id="back">← ${esc(C.back)}</button><span class="small">${esc(S.appName)}</span><span></span></div>
        <h1>${T(C.title)}</h1>
        ${C.blocks.map(([t, b]) => `<section class="card"><h2>${T(t)}</h2><p>${T(b)}</p></section>`).join('')}
        <ul class="links">${C.links.map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${T(t)}</a></li>`).join('')}</ul>
        <footer>${crisis()}</footer>
      </main>`);
    on('#back', 'click', back);
  }

  /* ---------- informant: invitation and code exchange (own device) ---------- */

  function inviteLink(type) {
    const payload = b64u.enc(utf8.enc(JSON.stringify({ v: 1, t: type, p: st.name, g: st.gender })));
    return `${location.href.split('#')[0]}#proche=${payload}`;
  }

  function renderInvite(type = 'actuel', msg = '') {
    view = 'invite';
    const I = S.invite;
    render(`
      <main class="screen invite">
        <div class="topbar"><button class="link" id="back">${esc(I.back)}</button><span class="small">${esc(S.appName)}</span><span></span></div>
        <h1>${T(I.title)}</h1>
        <p class="lead">${T(I.lead)}</p>
        <fieldset class="group"><legend>${T(I.who)}</legend>
          ${Object.entries(I.types)
            .map(([k, l]) => `<button type="button" class="choice" role="radio" aria-checked="${k === type}" data-t="${k}">${T(l)}</button>`)
            .join('')}
        </fieldset>
        <div class="group"><label for="name" class="label">${T(I.name)}</label>
          <input id="name" type="text" autocomplete="given-name" maxlength="40" value="${esc(st.name)}" placeholder="${esc(I.namePh)}"></div>
        <div class="group"><span class="label">${T(I.send)}</span>
          <div class="row2"><button class="btn primary" id="share">${T(I.share)}</button><button class="btn secondary" id="copy">${T(I.copy)}</button></div>
          <p class="small" id="link-msg" role="status"></p></div>
        <div class="group"><label for="code" class="label">${T(I.paste)}</label>
          <textarea id="code" rows="3" placeholder="${esc(I.pastePh)}" spellcheck="false" autocapitalize="off"></textarea>
          <button class="btn secondary" id="compare">${T(I.compare)}</button>
          <p class="small" id="code-msg" role="status">${T(msg)}</p></div>
        <p class="small">${T(I.private)}</p>
        <footer>${crisis()}</footer>
      </main>`);
    on('#back', 'click', renderResults);
    on('[data-t]', 'click', (e) => renderInvite(e.currentTarget.dataset.t));
    on('#name', 'input', (e) => {
      st.name = e.target.value.trim();
      save();
    });
    const linkMsg = (t) => (app.querySelector('#link-msg').textContent = txt(t));
    const getLink = () => {
      if (!st.name) {
        linkMsg(I.needName);
        app.querySelector('#name').focus();
        return null;
      }
      return inviteLink(type);
    };
    on('#copy', 'click', async () => {
      const link = getLink();
      if (!link) return;
      try {
        await navigator.clipboard.writeText(link);
        linkMsg(I.copied);
      } catch (e) {
        prompt(I.copy, link);
      }
    });
    on('#share', 'click', async () => {
      const link = getLink();
      if (!link) return;
      if (navigator.share) {
        try {
          await navigator.share({ title: S.appName, url: link });
        } catch (e) {}
      } else {
        app.querySelector('#copy').click();
      }
    });
    on('#compare', 'click', () => {
      const parsed = parseCode(app.querySelector('#code').value);
      if (!parsed) return renderInvite(type, I.bad);
      st.informants[parsed.type] = { answers: parsed.answers, meta: parsed.meta };
      save();
      flash = I.ok;
      renderResults();
    });
  }

  /* Code format: "NM1." + base64url(bytes)
   * bytes = [version=1, type (0 current / 1 childhood), 4 preliminary answers,
   *          one byte per item (0-4 value, 254 = don't know, 255 = unanswered),
   *          checksum = sum of previous bytes mod 256] */
  const INF_TYPES = ['actuel', 'enfance'];

  function informantItems(type) {
    const list = DATA.informant[type];
    if (type === 'enfance') return list;
    // Round-robin by dimension so consecutive questions vary.
    const groups = {};
    list.forEach((i) => (groups[i.dim] = groups[i.dim] || []).push(i));
    const out = [];
    const keys = Object.keys(groups);
    while (out.length < list.length) keys.forEach((k) => groups[k].length && out.push(groups[k].shift()));
    return out;
  }

  function makeCode(type, prelim, answers) {
    const items = DATA.informant[type];
    const bytes = [1, INF_TYPES.indexOf(type)];
    DATA.informant.preliminaire.forEach((p) => bytes.push(prelim[p.id] ?? 255));
    items.forEach((i) => {
      const v = answers[i.id];
      bytes.push(v === undefined ? 255 : typeof v === 'number' ? v : 254);
    });
    bytes.push(bytes.reduce((a, b) => a + b, 0) % 256);
    return 'NM1.' + b64u.enc(bytes);
  }

  function parseCode(raw) {
    try {
      const s = raw.trim().replace(/\s+/g, '');
      if (!s.startsWith('NM1.')) return null;
      const b = b64u.dec(s.slice(4));
      if (b[0] !== 1) return null;
      const type = INF_TYPES[b[1]];
      if (!type) return null;
      const items = DATA.informant[type];
      const pre = DATA.informant.preliminaire;
      if (b.length !== 2 + pre.length + items.length + 1) return null;
      const sum = Array.from(b.slice(0, -1)).reduce((a, c) => a + c, 0) % 256;
      if (sum !== b[b.length - 1]) return null;
      const meta = {};
      pre.forEach((p, k) => (meta[p.id] = b[2 + k] === 255 ? null : b[2 + k]));
      const answers = {};
      items.forEach((i, k) => {
        const v = b[2 + pre.length + k];
        if (v === 254) answers[i.id] = 'dk';
        else if (v <= 4) answers[i.id] = v;
      });
      return { type, meta, answers };
    } catch (e) {
      return null;
    }
  }

  /* ---------- informant: questionnaire (invited device) ---------- */

  function readInvite() {
    const m = location.hash.match(/^#proche=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    try {
      const inv = JSON.parse(utf8.dec(b64u.dec(m[1])));
      if (inv.v !== 1 || !INF_TYPES.includes(inv.t)) return { bad: true };
      return { key: m[1], type: inv.t, p: String(inv.p || '').slice(0, 40) || 'Ton proche', g: SUFFIX[inv.g] !== undefined ? inv.g : 'n' };
    } catch (e) {
      return { bad: true };
    }
  }

  function startProche(inv) {
    const saved = load(KEY_P);
    pst = saved && saved.key === inv.key ? saved : { key: inv.key, pos: -1, prelim: {}, answers: {}, calm: false };
    pst.inv = inv;
    applyMode();
    renderProche();
  }

  function renderProche() {
    const inv = pst.inv;
    const P = S.proche;
    const ctx = { p: inv.p, pg: inv.g, g: 'n' };
    const items = informantItems(inv.type);
    if (pst.pos === -1) {
      view = 'proche-intro';
      const prelim = DATA.informant.preliminaire
        .map(
          (q) => `<fieldset class="group"><legend>${T(q.text, ctx)}</legend><div class="chips">${q.options
            .map((o, k) => `<button type="button" class="chip" role="radio" aria-checked="${pst.prelim[q.id] === k}" data-q="${q.id}" data-k="${k}">${T(o, ctx)}</button>`)
            .join('')}</div></fieldset>`
        )
        .join('');
      render(`
        <main class="screen proche">
          ${brand()}
          <h1>${T(P.title, ctx)}</h1>
          <p class="lead">${T(fmt(P.lead, { p: inv.p }), ctx)}</p>
          <p>${T(fmt(P.how, { n: items.length }), ctx)}</p>
          <p class="small">${T(fmt(P.privacy, { p: inv.p }), ctx)}</p>
          <h2>${T(P.prelimTitle)}</h2>
          ${prelim}
          <label class="card toggle"><span><strong>${T(S.home.calmTitle)}</strong><span>${T(S.home.calmDesc)}</span></span><input type="checkbox" id="calm" ${pst.calm ? 'checked' : ''}></label>
          <div class="actions"><button class="btn primary" id="go">${T(P.start)}</button></div>
          <footer>${T(S.noNetwork)}${crisis()}</footer>
        </main>`);
      on('[data-q]', 'click', (e) => {
        pst.prelim[e.currentTarget.dataset.q] = Number(e.currentTarget.dataset.k);
        save();
        renderProche();
      });
      on('#calm', 'change', (e) => {
        pst.calm = e.target.checked;
        applyMode();
        save();
      });
      on('#go', 'click', () => {
        pst.pos = 0;
        save();
        renderProche();
      });
      return;
    }
    if (pst.pos >= items.length) {
      view = 'proche-done';
      const code = makeCode(inv.type, pst.prelim, pst.answers);
      render(`
        <main class="screen proche">
          ${brand()}
          <h1>${T(P.doneTitle)}</h1>
          <p class="lead">${T(fmt(P.done, { p: inv.p }), ctx)}</p>
          <textarea id="code" rows="3" readonly>${esc(code)}</textarea>
          <div class="row2"><button class="btn primary" id="share">${T(P.share)}</button><button class="btn secondary" id="copy">${T(P.copy)}</button></div>
          <p class="small" id="msg" role="status"></p>
          <button class="btn ghost" id="back">${esc(S.q.back)}</button>
          <footer>${crisis()}</footer>
        </main>`);
      on('#copy', 'click', async () => {
        try {
          await navigator.clipboard.writeText(code);
          app.querySelector('#msg').textContent = P.copied;
        } catch (e) {
          app.querySelector('#code').select();
        }
      });
      on('#share', 'click', async () => {
        if (navigator.share) {
          try {
            await navigator.share({ text: code });
          } catch (e) {}
        } else app.querySelector('#copy').click();
      });
      on('#back', 'click', () => {
        pst.pos = items.length - 1;
        save();
        renderProche();
      });
      return;
    }
    view = 'proche-run';
    const item = items[pst.pos];
    const scaleKey = inv.type === 'enfance' ? DATA.informant.enfance_scale : DATA.informant.actuel_scale;
    questionScreen({
      item,
      text: T(item.text, ctx),
      scaleKey,
      value: pst.answers[item.id],
      counter: fmt(S.q.counter, { i: pst.pos + 1, n: items.length }),
      progress: pst.pos / items.length,
      label: inv.type === 'enfance' ? fmt(P.childLabel, { p: inv.p }) : null,
      calm: pst.calm,
      top: `<div class="topbar"><button class="icon" id="pback" aria-label="${esc(S.q.back)}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 5 L8 12 L15 19"/></svg><span class="calm-only">${esc(S.q.backShort)}</span></button><span class="small">${esc(S.appName)}</span><span></span></div>`,
      onAnswer: (code, auto) => {
        pst.answers[item.id] = code;
        pst.pos += 1;
        save();
        if (auto) setTimeout(renderProche, 160);
        else renderProche();
      },
    });
    on('#pback', 'click', () => {
      pst.pos -= 1;
      save();
      renderProche();
    });
  }

  /* ---------- boot ---------- */

  async function boot() {
    try {
      DATA = await decodeBundle();
    } catch (e) {
      app.innerHTML = '<main class="screen"><h1>Ce navigateur est trop ancien pour Neuromapper.</h1><p>Essaie avec une version récente de Firefox, Chrome, Edge ou Safari.</p></main>';
      return;
    }
    BY_ID = Object.fromEntries(DATA.items.map((i) => [i.id, i]));
    STEPS = buildSteps();
    st = load(KEY) || freshState(null);
    const inv = readInvite();
    if (inv && inv.bad) {
      applyMode();
      render(`<main class="screen">${brand()}<h1>${T(S.proche.bad)}</h1>${crisis()}</main>`);
      return;
    }
    if (inv) return startProche(inv);
    applyMode();
    if (st.done) renderResults();
    else renderHome();
  }

  boot();
})();
