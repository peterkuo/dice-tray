'use strict';

(() => {
  const el = id => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const langStorageKey = 'dice-tray.language';
  const prefsStorageKey = 'dice-tray.prefs';

  const languageSelect = el('language');
  const helpDialog = el('helpDialog');
  const toast = el('toast');

  const activeFormulaBadge = el('activeFormulaBadge');
  const clearLogBtn = el('clearLogBtn');
  const undoClearLogBtn = el('undoClearLogBtn');

  const rollStepMeta = el('rollStepMeta');
  const totalValue = el('totalValue');
  const breakdownMeta = el('breakdownMeta');
  const diceTilesBox = el('diceTilesBox');

  const validationMsg = el('validationMsg');
  const rollBtn = el('rollBtn');

  const probCard = el('probCard');
  const probRangeText = el('probRangeText');
  const probMeanText = el('probMeanText');
  const dcDec = el('dcDec');
  const dcInc = el('dcInc');
  const targetDcInput = el('targetDcInput');
  const chanceBadge = el('chanceBadge');
  const pmfSvg = el('pmfSvg');

  const logWrap = el('logWrap');
  const logCountBadge = el('logCountBadge');
  const rollLogList = el('rollLogList');
  const manualCopyBox = el('manualCopyBox');
  const manualCopyArea = el('manualCopyArea');
  const copyLogBtn = el('copyLogBtn');
  const exportCsvBtn = el('exportCsvBtn');

  const builderPanel = el('builderPanel');
  const formulaInput = el('formulaInput');
  const resetFormulaBtn = el('resetFormulaBtn');
  const dieRackGroup = el('dieRackGroup');
  const dieRackBtns = [
    el('addD4'), el('addD6'), el('addD8'), el('addD10'),
    el('addD12'), el('addD20'), el('addD100'), el('modPlusBtn')
  ];
  const presetFormulaGroup = el('presetFormulaGroup');
  const presetBtns = [
    el('preCheck'), el('preAdv'), el('preDis'),
    el('preStat'), el('preDmg'), el('prePct')
  ];

  let toastTimer = 0;
  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  let choice = '';
  try { choice = matchLanguage(new URLSearchParams(location.search).get('lang')) || ''; } catch {}
  if (!choice) {
    try { choice = matchLanguage(localStorage.getItem(langStorageKey)) || ''; } catch {}
  }

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function T() {
    return messages[currentLang()] || messages.en;
  }

  function fmt(template, vars = {}) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }

  function normalizeDigits(str) {
    return String(str ?? '')
      .trim()
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[－−–—]/g, '-');
  }

  el('version').textContent = typeof RELEASE === 'string' ? RELEASE : 'v001';
  languageSelect.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    languageSelect.add(new Option(text.name, code));
  }

  let sharedCryptoNext = null;
  function getCryptoNext() {
    if (!sharedCryptoNext) sharedCryptoNext = DiceCore.createCryptoPrng(globalThis.crypto);
    return sharedCryptoNext;
  }

  let parsedFormula = null;
  let currentDist = null;
  let rollHistory = [];
  let logBackup = null;
  let latestRoll = null;
  let isValidState = true;
  let hasUserInteracted = false;

  globalThis.webAppCanReload = () => !hasUserInteracted && rollHistory.length === 0;

  function createDiePolygonSvg(sides, isCritMax, isCritMin) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 60 60');
    svg.setAttribute('aria-hidden', 'true');

    const fill = isCritMax ? '#fbf1d4' : isCritMin ? '#f9ebe7' : '#fffef9';
    const stroke = isCritMax ? '#b28429' : isCritMin ? '#a54638' : '#8a8577';

    let shape;
    if (sides === 4) {
      shape = document.createElementNS(SVG_NS, 'polygon');
      shape.setAttribute('points', '30,6 55,50 5,50');
    } else if (sides === 6) {
      shape = document.createElementNS(SVG_NS, 'rect');
      shape.setAttribute('x', '8');
      shape.setAttribute('y', '8');
      shape.setAttribute('width', '44');
      shape.setAttribute('height', '44');
      shape.setAttribute('rx', '9');
    } else if (sides === 8) {
      shape = document.createElementNS(SVG_NS, 'polygon');
      shape.setAttribute('points', '30,5 55,30 30,55 5,30');
    } else if (sides === 10 || sides === 100) {
      shape = document.createElementNS(SVG_NS, 'polygon');
      shape.setAttribute('points', '30,5 54,26 30,55 6,26');
    } else if (sides === 12) {
      shape = document.createElementNS(SVG_NS, 'polygon');
      shape.setAttribute('points', '30,5 54,22 45,52 15,52 6,22');
    } else {
      // D20 & custom polyhedra: hexagon
      shape = document.createElementNS(SVG_NS, 'polygon');
      shape.setAttribute('points', '30,5 52,17 52,43 30,55 8,43 8,17');
    }

    shape.setAttribute('fill', fill);
    shape.setAttribute('stroke', stroke);
    shape.setAttribute('stroke-width', '2');
    shape.setAttribute('stroke-linejoin', 'round');
    svg.append(shape);
    return svg;
  }

  function loadSafePrefs() {
    try {
      const raw = localStorage.getItem(prefsStorageKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (typeof p.formula === 'string' && p.formula.length <= 60) {
            const check = DiceCore.parseDiceFormula(p.formula);
            if (check.ok) formulaInput.value = check.formula.canonical;
          }
          if (typeof p.dc === 'string' && /^-?\d+$/.test(p.dc)) {
            targetDcInput.value = p.dc;
          }
        }
      }
    } catch {}
  }

  function saveSafePrefs() {
    if (!parsedFormula) return;
    const normDc = normalizeDigits(targetDcInput.value);
    try {
      localStorage.setItem(prefsStorageKey, JSON.stringify({
        schemaVersion: 1,
        formula: parsedFormula.canonical,
        dc: /^-?\d+$/.test(normDc) ? normDc : '15'
      }));
    } catch {}
  }

  function syncPresetChips() {
    const curCanon = parsedFormula ? parsedFormula.canonical : '';
    for (const btn of presetBtns) {
      const bParse = DiceCore.parseDiceFormula(btn.dataset.formula);
      const match = bParse.ok && bParse.formula.canonical === curCanon;
      btn.classList.toggle('is-active', match);
    }
  }

  function renderPmfChart() {
    pmfSvg.replaceChildren();
    const t = T();
    const canExact = Boolean(isValidState && currentDist && currentDist.exact && currentDist.bins.length);
    dcDec.disabled = !canExact;
    dcInc.disabled = !canExact;
    targetDcInput.disabled = !canExact;
    if (!canExact) {
      pmfSvg.setAttribute('hidden', '');
    } else {
      pmfSvg.removeAttribute('hidden');
    }

    if (!isValidState || !currentDist) {
      probRangeText.textContent = '—';
      probMeanText.textContent = '—';
      chanceBadge.textContent = '—';
      return;
    }

    probRangeText.textContent = fmt(t.rangeStat, { min: currentDist.min, max: currentDist.max });
    probMeanText.textContent = fmt(t.meanStat, { mean: currentDist.mean });

    const normDc = normalizeDigits(targetDcInput.value);
    const hasValidDc = /^-?\d+$/.test(normDc);
    const dcVal = hasValidDc ? Number(normDc) : currentDist.min;
    targetDcInput.toggleAttribute('aria-invalid', canExact && !hasValidDc);

    if (!canExact) {
      chanceBadge.textContent = t.approxOnlyBadge;
      return;
    }

    if (hasValidDc) {
      const p = DiceCore.chanceAtLeast(currentDist, dcVal);
      const pct = Math.round(p * 1000) / 10;
      chanceBadge.textContent = `${pct}%`;
    } else {
      chanceBadge.textContent = '—';
    }

    const bins = currentDist.bins;
    // Downsample into <= 45 visual buckets if range is wide (e.g. 1d100)
    const maxBars = 45;
    let bars = bins;
    if (bins.length > maxBars) {
      const groupSize = Math.ceil(bins.length / maxBars);
      bars = [];
      for (let i = 0; i < bins.length; i += groupSize) {
        const slice = bins.slice(i, i + groupSize);
        const sumP = slice.reduce((acc, x) => acc + x.prob, 0);
        bars.push({
          minV: slice[0].value,
          maxV: slice[slice.length - 1].value,
          value: slice[0].value,
          prob: sumP
        });
      }
    }

    const maxProb = Math.max(...bars.map(b => b.prob), 0.0001);
    const W = 360;
    const H = 74;
    const padX = 8;
    const topY = 6;
    const baseY = 58;
    const availW = W - padX * 2;
    const stepW = availW / bars.length;
    const barW = Math.max(1.5, stepW - (bars.length > 25 ? 1 : 2.2));

    const frag = document.createDocumentFragment();
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const h = Math.max(1.5, ((b.prob / maxProb) * (baseY - topY)));
      const x = padX + i * stepW + (stepW - barW) / 2;
      const y = baseY - h;
      const hiVal = b.maxV !== undefined ? b.maxV : b.value;
      const meetsDc = hasValidDc && hiVal >= dcVal;

      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', x.toFixed(1));
      rect.setAttribute('y', y.toFixed(1));
      rect.setAttribute('width', barW.toFixed(1));
      rect.setAttribute('height', h.toFixed(1));
      rect.setAttribute('rx', '1.8');
      rect.setAttribute('fill', meetsDc ? '#2f4d43' : '#cfcbb9');
      frag.append(rect);
    }

    // Min & Max axis labels
    const minLbl = document.createElementNS(SVG_NS, 'text');
    minLbl.setAttribute('x', String(padX));
    minLbl.setAttribute('y', '71');
    minLbl.setAttribute('font-size', '9.5');
    minLbl.setAttribute('fill', '#59625c');
    minLbl.textContent = String(currentDist.min);

    const maxLbl = document.createElementNS(SVG_NS, 'text');
    maxLbl.setAttribute('x', String(W - padX));
    maxLbl.setAttribute('y', '71');
    maxLbl.setAttribute('text-anchor', 'end');
    maxLbl.setAttribute('font-size', '9.5');
    maxLbl.setAttribute('fill', '#59625c');
    maxLbl.textContent = String(currentDist.max);

    frag.append(minLbl, maxLbl);
    pmfSvg.append(frag);
  }

  function renderRollStage() {
    const t = T();
    diceTilesBox.replaceChildren();

    probCard.classList.toggle('is-dimmed', !isValidState);
    logWrap.classList.toggle('is-dimmed', !isValidState);

    const hasLog = rollHistory.length > 0;
    clearLogBtn.hidden = !hasLog;
    undoClearLogBtn.hidden = hasLog || !logBackup;
    copyLogBtn.disabled = !isValidState || !hasLog;
    exportCsvBtn.disabled = !isValidState || !hasLog;

    if (!isValidState || !parsedFormula) {
      activeFormulaBadge.textContent = '—';
      rollStepMeta.textContent = t.readyToRoll;
      totalValue.textContent = '—';
      breakdownMeta.textContent = '—';
      renderPmfChart();
      return;
    }

    activeFormulaBadge.textContent = parsedFormula.canonical;

    if (!latestRoll) {
      rollStepMeta.textContent = t.readyToRoll;
      totalValue.textContent = '—';
      breakdownMeta.textContent = '—';
      // Render neutral preview die tiles (up to 12) for current formula
      const previewFrag = document.createDocumentFragment();
      let shown = 0;
      for (const term of parsedFormula.terms) {
        if (term.kind !== 'dice') continue;
        for (let i = 0; i < term.count && shown < 12; i++, shown++) {
          const tile = document.createElement('div');
          tile.className = 'die-tile';
          tile.append(createDiePolygonSvg(term.sides, false, false));
          const num = document.createElement('span');
          num.className = 'die-num';
          num.style.color = '#7a786d';
          num.textContent = `d${term.sides}`;
          tile.append(num);
          previewFrag.append(tile);
        }
      }
      diceTilesBox.append(previewFrag);
    } else {
      rollStepMeta.textContent = fmt(t.rollNth, { n: rollHistory.length });
      totalValue.textContent = String(latestRoll.total);

      const parts = latestRoll.dice.map(d => {
        const signed = d.sign < 0 ? `-${d.value}` : String(d.value);
        return d.kept ? signed : `(${signed})`;
      });
      if (latestRoll.modifierSum !== 0) {
        parts.push(latestRoll.modifierSum > 0 ? `+${latestRoll.modifierSum}` : String(latestRoll.modifierSum));
      }
      breakdownMeta.textContent = parts.slice(0, 18).join(' ') + (parts.length > 18 ? ' …' : '');

      const frag = document.createDocumentFragment();
      const cap = Math.min(24, latestRoll.dice.length);
      for (let i = 0; i < cap; i++) {
        const d = latestRoll.dice[i];
        const isMax = d.sign > 0 && d.kept && d.value === d.sides;
        const isMin = d.sign > 0 && d.kept && d.value === 1;
        const tile = document.createElement('div');
        tile.className = 'die-tile' +
          (!d.kept ? ' is-dropped' : '') +
          (isMax ? ' is-nat-max' : '') +
          (isMin ? ' is-nat-min' : '');
        tile.append(createDiePolygonSvg(d.sides, isMax, isMin));

        const num = document.createElement('span');
        num.className = 'die-num';
        num.dir = 'ltr';
        num.textContent = d.sign < 0 ? `-${d.value}` : String(d.value);

        const tag = document.createElement('span');
        tag.className = 'die-tag';
        tag.dir = 'ltr';
        tag.textContent = `d${d.sides}`;

        tile.append(num, tag);
        frag.append(tile);
      }
      diceTilesBox.append(frag);
    }

    renderPmfChart();

    rollLogList.replaceChildren();
    if (!hasLog) {
      logWrap.hidden = true;
    } else {
      logWrap.hidden = false;
      logCountBadge.textContent = String(rollHistory.length);
      const frag = document.createDocumentFragment();
      const start = Math.max(0, rollHistory.length - 40);
      for (let i = rollHistory.length - 1; i >= start; i--) {
        const entry = rollHistory[i];
        const li = document.createElement('li');
        li.className = 'log-item';
        const left = document.createElement('span');
        left.dir = 'ltr';
        left.textContent = `#${i + 1} · ${entry.formula}`;
        const right = document.createElement('strong');
        right.dir = 'ltr';
        right.textContent = String(entry.total);
        li.append(left, right);
        frag.append(li);
      }
      rollLogList.append(frag);
    }
  }

  function describeFormulaError(res) {
    const t = T();
    switch (res.code) {
      case 'ERR_DICE_COUNT':
        return fmt(t.errDiceCount, { max: res.max });
      case 'ERR_SIDES_RANGE':
        return fmt(t.errSidesRange, { max: res.max });
      case 'ERR_KEEP_RANGE':
        return t.errKeepRange;
      case 'ERR_MODIFIER_RANGE':
        return fmt(t.errModifierRange, { max: res.max });
      case 'ERR_EMPTY_FORMULA':
      case 'ERR_NO_DICE':
      case 'ERR_SYNTAX':
      default:
        return t.errFormulaSyntax;
    }
  }

  function syncFormulaState() {
    const res = DiceCore.parseDiceFormula(formulaInput.value);
    if (!res.ok) {
      isValidState = false;
      parsedFormula = null;
      currentDist = null;
      latestRoll = null;
      formulaInput.setAttribute('aria-invalid', 'true');
      validationMsg.textContent = describeFormulaError(res);
      validationMsg.hidden = false;
      rollBtn.disabled = true;
      manualCopyBox.hidden = true;
      syncPresetChips();
      renderRollStage();
      return false;
    }

    const changedFormula = !parsedFormula || parsedFormula.canonical !== res.formula.canonical;
    isValidState = true;
    parsedFormula = res.formula;
    currentDist = DiceCore.computeDistribution(parsedFormula);
    if (changedFormula) {
      // Clear stale hero readout from old formula while preserving session roll log
      latestRoll = null;
    }
    formulaInput.removeAttribute('aria-invalid');
    validationMsg.hidden = true;
    validationMsg.textContent = '';
    rollBtn.disabled = false;
    syncPresetChips();
    saveSafePrefs();
    renderRollStage();
    return true;
  }

  function performRoll() {
    if (!syncFormulaState() || !parsedFormula) return;
    hasUserInteracted = true;
    logBackup = null;
    manualCopyBox.hidden = true;

    let result;
    try {
      result = DiceCore.evaluateFormula(parsedFormula, getCryptoNext());
    } catch (err) {
      if (err && err.code === 'ERR_NO_WEB_CRYPTO') {
        validationMsg.textContent = T().errNoCrypto;
        validationMsg.hidden = false;
      }
      return;
    }

    latestRoll = result;
    rollHistory.push(result);
    renderRollStage();
  }

  // Appends or increments a die/modifier cleanly in formulaInput
  function appendDieToFormula(sides) {
    hasUserInteracted = true;
    const cur = DiceCore.parseDiceFormula(formulaInput.value);
    if (!cur.ok) {
      formulaInput.value = `1d${sides}`;
      syncFormulaState();
      return;
    }
    // Check if last term is plain +Nd<sides> with keepMode === 'all'
    const terms = cur.formula.terms;
    const last = terms[terms.length - 1];
    if (last && last.kind === 'dice' && last.sign > 0 && last.sides === sides && last.keepMode === 'all' && cur.formula.totalDice < DiceCore.MAX_DICE_TOTAL) {
      last.count += 1;
      last.keepCount = last.count;
      formulaInput.value = terms.map((t, idx) => {
        const prefix = idx === 0 ? (t.sign < 0 ? '-' : '') : (t.sign < 0 ? ' - ' : ' + ');
        return t.kind === 'mod' ? `${prefix}${t.value}` : `${prefix}${t.count}d${t.sides}${t.rawFilter}`;
      }).join('');
    } else {
      formulaInput.value = `${cur.formula.canonical} + 1d${sides}`;
    }
    syncFormulaState();
  }

  function appendModToFormula(delta) {
    hasUserInteracted = true;
    const cur = DiceCore.parseDiceFormula(formulaInput.value);
    if (!cur.ok) {
      formulaInput.value = '1d20 + 1';
      syncFormulaState();
      return;
    }
    const terms = cur.formula.terms;
    const last = terms[terms.length - 1];
    if (last && last.kind === 'mod') {
      const nextSigned = last.sign * last.value + delta;
      if (nextSigned === 0) {
        terms.pop();
      } else {
        last.sign = nextSigned < 0 ? -1 : 1;
        last.value = Math.abs(nextSigned);
      }
      formulaInput.value = terms.map((t, idx) => {
        const prefix = idx === 0 ? (t.sign < 0 ? '-' : '') : (t.sign < 0 ? ' - ' : ' + ');
        return t.kind === 'mod' ? `${prefix}${t.value}` : `${prefix}${t.count}d${t.sides}${t.rawFilter}`;
      }).join('');
    } else {
      formulaInput.value = `${cur.formula.canonical} + ${delta}`;
    }
    syncFormulaState();
  }

  // R151 / R189 / R259: Three-tier honest copy
  let activeCopySeq = 0;
  async function copyTextHonest(textToCopy, successMsg) {
    const t = T();
    const str = String(textToCopy ?? '');
    if (!str) return false;
    const mySeq = ++activeCopySeq;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        if (mySeq !== activeCopySeq) return false;
        manualCopyBox.hidden = true;
        showToast(successMsg || t.copiedToast);
        return true;
      } catch {
        if (mySeq !== activeCopySeq) return false;
      }
    }

    const prevFocus = document.activeElement;
    let execOk = false;
    try {
      const area = document.createElement('textarea');
      area.value = str;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '0';
      area.style.opacity = '0';
      document.body.append(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, area.value.length);
      execOk = document.execCommand('copy') === true;
      area.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch {}
      }
    } catch {
      execOk = false;
    }

    if (mySeq !== activeCopySeq) return false;
    if (execOk) {
      manualCopyBox.hidden = true;
      showToast(successMsg || t.copiedToast);
      return true;
    }

    manualCopyArea.value = str;
    manualCopyBox.hidden = false;
    try {
      manualCopyArea.focus();
      manualCopyArea.select();
    } catch {}
    showToast(t.copyFailedToast, 2600);
    return false;
  }

  function translate() {
    const code = currentLang();
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appName;

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', t.shortName || t.appName);

    const manifestLink = el('manifestLink');
    if (manifestLink && location.protocol !== 'file:') {
      manifestLink.setAttribute('href', code === 'en' ? './manifest.webmanifest' : `./manifest-${code}.webmanifest`);
    }

    languageSelect.options[0].textContent = t.auto;
    languageSelect.value = choice || 'auto';

    el('language').setAttribute('aria-label', t.language);
    el('help').setAttribute('aria-label', t.help);
    el('close').setAttribute('aria-label', t.close);
    el('share').setAttribute('aria-label', t.share);
    if (builderPanel && t.builderAria) builderPanel.setAttribute('aria-label', t.builderAria);
    if (dieRackGroup && t.dieRackAria) dieRackGroup.setAttribute('aria-label', t.dieRackAria);
    if (presetFormulaGroup && t.presetsAria) presetFormulaGroup.setAttribute('aria-label', t.presetsAria);
    if (dcDec && t.decTargetAria) dcDec.setAttribute('aria-label', t.decTargetAria);
    if (dcInc && t.incTargetAria) dcInc.setAttribute('aria-label', t.incTargetAria);

    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }

    syncFormulaState();

    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb && location.protocol !== 'file:') {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'dice-tray', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
  }

  languageSelect.onchange = () => {
    choice = matchLanguage(languageSelect.value) || '';
    try {
      if (choice) localStorage.setItem(langStorageKey, choice);
      else localStorage.removeItem(langStorageKey);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };

  window.addEventListener('languagechange', () => {
    if (!choice) translate();
  });

  el('help').onclick = () => helpDialog.showModal();

  el('share').onclick = async () => {
    const t = T();
    const url = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
    const summary = isValidState && parsedFormula
      ? `${t.appName} (${parsedFormula.canonical})`
      : t.appName;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(url ? { title: t.appName, text: summary, url } : { title: t.appName, text: summary });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyTextHonest(url ? `${summary}\n${url}` : summary, t.shareCopied);
  };

  rollBtn.onclick = () => performRoll();

  clearLogBtn.onclick = () => {
    if (!rollHistory.length) return;
    hasUserInteracted = true;
    logBackup = { history: rollHistory.slice(), latest: latestRoll };
    rollHistory = [];
    latestRoll = null;
    manualCopyBox.hidden = true;
    renderRollStage();
  };

  undoClearLogBtn.onclick = () => {
    if (!logBackup) return;
    rollHistory = logBackup.history;
    latestRoll = logBackup.latest;
    logBackup = null;
    renderRollStage();
  };

  copyLogBtn.onclick = () => {
    if (!isValidState || !rollHistory.length) return;
    copyTextHonest(DiceCore.formatRollLogPlain(rollHistory));
  };

  exportCsvBtn.onclick = () => {
    if (!isValidState || !rollHistory.length) return;
    const t = T();
    const csv = DiceCore.formatRollLogCsv(rollHistory, {
      roll: t.csvRoll,
      formula: t.csvFormula,
      total: t.csvTotal,
      dice: t.csvDice
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dice-rolls-${rollHistory.length}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(t.exportedCsvToast);
  };

  formulaInput.addEventListener('input', () => {
    hasUserInteracted = true;
    syncFormulaState();
  });

  formulaInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      performRoll();
    }
  });

  resetFormulaBtn.onclick = () => {
    hasUserInteracted = true;
    formulaInput.value = '1d20';
    targetDcInput.value = '10';
    syncFormulaState();
  };

  for (const btn of dieRackBtns) {
    btn.onclick = () => {
      if (btn.dataset.sides) appendDieToFormula(Number(btn.dataset.sides));
      else if (btn.dataset.mod) appendModToFormula(Number(btn.dataset.mod));
    };
  }

  for (const btn of presetBtns) {
    btn.onclick = () => {
      hasUserInteracted = true;
      formulaInput.value = btn.dataset.formula;
      if (btn.dataset.dc) targetDcInput.value = btn.dataset.dc;
      syncFormulaState();
    };
  }

  function stepDc(delta) {
    hasUserInteracted = true;
    const norm = normalizeDigits(targetDcInput.value);
    const cur = /^-?\d+$/.test(norm) ? Number(norm) : (currentDist ? Math.round(currentDist.mean) : 10);
    const minB = currentDist ? currentDist.min : -1000;
    const maxB = currentDist ? currentDist.max : 1000;
    const next = Math.min(maxB, Math.max(minB, cur + delta));
    targetDcInput.value = String(next);
    saveSafePrefs();
    renderPmfChart();
  }

  dcDec.onclick = () => stepDc(-1);
  dcInc.onclick = () => stepDc(1);

  targetDcInput.addEventListener('input', () => {
    hasUserInteracted = true;
    saveSafePrefs();
    renderPmfChart();
  });

  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== ' ' || e.repeat) return;
    if (helpDialog && helpDialog.open) return;
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/.test(active.tagName)) return;
    e.preventDefault();
    if (!rollBtn.disabled) performRoll();
  });

  loadSafePrefs();
  translate();
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
