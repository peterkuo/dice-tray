'use strict';

(function (root) {
  const MAX_DICE_TOTAL = 100;
  const MAX_SIDES = 1000;
  const MAX_MODIFIER = 10000;

  function createCryptoPrng(cryptoApi) {
    const api = cryptoApi || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!api || typeof api.getRandomValues !== 'function') {
      const err = new Error('Web Crypto API unavailable');
      err.code = 'ERR_NO_WEB_CRYPTO';
      throw err;
    }
    const buf = new Uint32Array(256);
    let idx = buf.length;
    return function nextU32() {
      if (idx >= buf.length) {
        api.getRandomValues(buf);
        idx = 0;
      }
      return buf[idx++] >>> 0;
    };
  }

  function randomBelowInt(limit, nextU32) {
    if (!Number.isInteger(limit) || limit <= 0 || limit > 0x100000000) {
      throw new RangeError('limit must be an integer in 1..2^32');
    }
    if (limit === 1) return 0;
    const TWO32 = 0x100000000;
    const maxValid = TWO32 - (TWO32 % limit);
    while (true) {
      const r = nextU32() >>> 0;
      if (r < maxValid) return r % limit;
    }
  }

  function normalizeFormulaText(raw) {
    return String(raw ?? '')
      .replace(/[０-９Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[＋]/g, '+')
      .replace(/[－−–—]/g, '-')
      .trim();
  }

  // Parses tabletop formulas such as "2d20kh1+5", "4d6dl1", "3d8 + 1d6 - 2", "d100"
  function parseDiceFormula(rawInput) {
    const cleaned = normalizeFormulaText(rawInput).replace(/\s+/g, '');
    if (!cleaned) {
      return { ok: false, code: 'ERR_EMPTY_FORMULA' };
    }

    // Split into signed tokens: (+|-)token
    const withLeadingSign = /^[+-]/.test(cleaned) ? cleaned : '+' + cleaned;
    const tokenRegex = /([+-])([^+-]+)/g;
    const terms = [];
    let match;
    let consumed = 0;
    let totalDice = 0;

    while ((match = tokenRegex.exec(withLeadingSign)) !== null) {
      if (match.index !== consumed) {
        return { ok: false, code: 'ERR_SYNTAX' };
      }
      consumed += match[0].length;
      const sign = match[1] === '-' ? -1 : 1;
      const body = match[2].toLowerCase();

      // Flat integer modifier?
      if (/^\d+$/.test(body)) {
        const val = Number(body);
        if (val > MAX_MODIFIER) {
          return { ok: false, code: 'ERR_MODIFIER_RANGE', max: MAX_MODIFIER };
        }
        terms.push({ kind: 'mod', sign, value: val });
        continue;
      }

      // Dice term: [count]d<sides>[(kh|kl|dh|dl)<num>]
      const dm = /^(\d*)d(\d+)(?:(kh|kl|dh|dl)(\d+))?$/.exec(body);
      if (!dm) {
        return { ok: false, code: 'ERR_SYNTAX' };
      }
      const count = dm[1] === '' ? 1 : Number(dm[1]);
      const sides = Number(dm[2]);
      if (count < 1 || count > MAX_DICE_TOTAL) {
        return { ok: false, code: 'ERR_DICE_COUNT', max: MAX_DICE_TOTAL };
      }
      if (sides < 2 || sides > MAX_SIDES) {
        return { ok: false, code: 'ERR_SIDES_RANGE', max: MAX_SIDES };
      }
      totalDice += count;
      if (totalDice > MAX_DICE_TOTAL) {
        return { ok: false, code: 'ERR_DICE_COUNT', max: MAX_DICE_TOTAL };
      }

      let keepMode = 'all'; // 'all' | 'kh' | 'kl'
      let keepCount = count;
      let rawFilter = '';
      if (dm[3]) {
        const op = dm[3];
        const param = Number(dm[4]);
        if (op === 'kh' || op === 'kl') {
          if (param < 1 || param > count) {
            return { ok: false, code: 'ERR_KEEP_RANGE' };
          }
          keepMode = op;
          keepCount = param;
        } else if (op === 'dl') {
          if (param < 1 || param >= count) {
            return { ok: false, code: 'ERR_KEEP_RANGE' };
          }
          keepMode = 'kh';
          keepCount = count - param;
        } else if (op === 'dh') {
          if (param < 1 || param >= count) {
            return { ok: false, code: 'ERR_KEEP_RANGE' };
          }
          keepMode = 'kl';
          keepCount = count - param;
        }
        rawFilter = `${op}${param}`;
      }

      if (keepCount === count) keepMode = 'all';

      terms.push({
        kind: 'dice',
        sign,
        count,
        sides,
        keepMode,
        keepCount,
        rawFilter
      });
    }

    if (consumed !== withLeadingSign.length || terms.length === 0) {
      return { ok: false, code: 'ERR_SYNTAX' };
    }
    if (!terms.some(t => t.kind === 'dice')) {
      return { ok: false, code: 'ERR_NO_DICE' };
    }

    const canonical = terms.map((t, idx) => {
      const prefix = idx === 0 ? (t.sign < 0 ? '-' : '') : (t.sign < 0 ? ' - ' : ' + ');
      if (t.kind === 'mod') return `${prefix}${t.value}`;
      return `${prefix}${t.count}d${t.sides}${t.rawFilter}`;
    }).join('');

    return {
      ok: true,
      formula: {
        canonical,
        terms,
        totalDice
      }
    };
  }

  function evaluateFormula(formula, nextU32) {
    let total = 0;
    let modifierSum = 0;
    const diceRolls = [];

    for (let tIdx = 0; tIdx < formula.terms.length; tIdx++) {
      const term = formula.terms[tIdx];
      if (term.kind === 'mod') {
        const signed = term.sign * term.value;
        total += signed;
        modifierSum += signed;
        continue;
      }

      const rolled = [];
      for (let i = 0; i < term.count; i++) {
        const val = 1 + randomBelowInt(term.sides, nextU32);
        rolled.push({ index: i, sides: term.sides, value: val, kept: true, sign: term.sign });
      }

      if (term.keepMode !== 'all') {
        for (const r of rolled) r.kept = false;
        const sortedIndices = rolled
          .map((r, idx) => ({ idx, val: r.value }))
          .sort((a, b) => (term.keepMode === 'kh' ? b.val - a.val : a.val - b.val) || (a.idx - b.idx));
        for (let k = 0; k < term.keepCount; k++) {
          rolled[sortedIndices[k].idx].kept = true;
        }
      }

      for (const r of rolled) {
        if (r.kept) total += term.sign * r.value;
        diceRolls.push(r);
      }
    }

    return {
      formula: formula.canonical,
      total,
      modifierSum,
      dice: diceRolls
    };
  }

  function binomTable(maxN) {
    const C = Array.from({ length: maxN + 1 }, () => new Float64Array(maxN + 1));
    for (let n = 0; n <= maxN; n++) {
      C[n][0] = 1;
      for (let k = 1; k <= n; k++) {
        C[n][k] = C[n - 1][k - 1] + C[n - 1][k];
      }
    }
    return C;
  }

  // Exact order-statistics PMF for a single dice term (count d sides with keepMode 'all'|'kh'|'kl' and keepCount)
  function exactDiceTermPmf(term) {
    const { count: N, sides: S, keepMode, keepCount: K, sign } = term;

    if (keepMode === 'all') {
      let pmf = new Map([[0, 1]]);
      const invS = 1 / S;
      for (let i = 0; i < N; i++) {
        const next = new Map();
        for (const [sum, p] of pmf.entries()) {
          for (let v = 1; v <= S; v++) {
            const ns = sum + sign * v;
            next.set(ns, (next.get(ns) || 0) + p * invS);
          }
        }
        pmf = next;
      }
      return pmf;
    }

    // Order statistics DP over face values
    const C = binomTable(N);
    // dp[rem] is Map(sum -> prob) where `rem` dice remain to be assigned to remaining faces
    let dp = Array.from({ length: N + 1 }, () => new Map());
    dp[N].set(0, 1);

    const isHighest = keepMode === 'kh';
    for (let step = 0; step < S; step++) {
      const face = isHighest ? (S - step) : (1 + step);
      const remainingFaces = S - step;
      const pFace = 1 / remainingFaces;
      const qRest = 1 - pFace;

      const nextDp = Array.from({ length: N + 1 }, () => new Map());
      if (dp[0].size > 0) {
        for (const [s, pr] of dp[0].entries()) nextDp[0].set(s, pr);
      }

      for (let rem = 1; rem <= N; rem++) {
        const map = dp[rem];
        if (map.size === 0) continue;
        const alreadyPlaced = N - rem;
        const stillNeeded = Math.max(0, K - alreadyPlaced);

        if (remainingFaces === 1) {
          const take = Math.min(rem, stillNeeded);
          const addSum = sign * take * face;
          for (const [s, pr] of map.entries()) {
            const ns = s + addSum;
            nextDp[0].set(ns, (nextDp[0].get(ns) || 0) + pr);
          }
          continue;
        }

        // Precompute binomial probs for c = 0..rem
        for (let c = 0; c <= rem; c++) {
          const ways = C[rem][c] * Math.pow(pFace, c) * Math.pow(qRest, rem - c);
          if (ways === 0) continue;
          const take = Math.min(c, stillNeeded);
          const addSum = sign * take * face;
          // Optimization: once alreadyPlaced + c >= K, no future face can contribute to top/bottom K!
          const nextRem = (alreadyPlaced + c >= K) ? 0 : (rem - c);
          const dest = nextDp[nextRem];
          for (const [s, pr] of map.entries()) {
            const ns = s + addSum;
            dest.set(ns, (dest.get(ns) || 0) + pr * ways);
          }
        }
      }
      dp = nextDp;
    }

    return dp[0];
  }

  // Computes exact PMF when complexity <= threshold, returning sorted [{ value, prob }], mean, sd, min, max, and P(>= target) helper
  function computeDistribution(formula) {
    let complexity = 0;
    for (const t of formula.terms) {
      if (t.kind === 'dice') {
        complexity += t.count * t.keepCount * t.sides;
      }
    }
    if (complexity > 45000) {
      // Exact bounds & analytical/fast estimate guard for huge pools like 80d1000
      let minVal = 0;
      let maxVal = 0;
      let approxMean = 0;
      for (const t of formula.terms) {
        if (t.kind === 'mod') {
          minVal += t.sign * t.value;
          maxVal += t.sign * t.value;
          approxMean += t.sign * t.value;
        } else {
          const tMin = t.keepCount * 1;
          const tMax = t.keepCount * t.sides;
          if (t.sign > 0) {
            minVal += tMin;
            maxVal += tMax;
          } else {
            minVal -= tMax;
            maxVal -= tMin;
          }
          approxMean += t.sign * t.keepCount * ((t.sides + 1) / 2);
        }
      }
      return {
        exact: false,
        min: minVal,
        max: maxVal,
        mean: Math.round(approxMean * 100) / 100,
        bins: []
      };
    }

    let totalPmf = new Map([[0, 1]]);
    for (const term of formula.terms) {
      if (term.kind === 'mod') {
        const delta = term.sign * term.value;
        const shifted = new Map();
        for (const [s, p] of totalPmf.entries()) {
          shifted.set(s + delta, p);
        }
        totalPmf = shifted;
      } else {
        const termPmf = exactDiceTermPmf(term);
        const conv = new Map();
        for (const [s1, p1] of totalPmf.entries()) {
          for (const [s2, p2] of termPmf.entries()) {
            const ns = s1 + s2;
            conv.set(ns, (conv.get(ns) || 0) + p1 * p2);
          }
        }
        totalPmf = conv;
      }
    }

    const entries = Array.from(totalPmf.entries())
      .map(([value, prob]) => ({ value, prob }))
      .sort((a, b) => a.value - b.value);

    const min = entries[0].value;
    const max = entries[entries.length - 1].value;
    let mean = 0;
    for (const e of entries) mean += e.value * e.prob;

    return {
      exact: true,
      min,
      max,
      mean: Math.round(mean * 100) / 100,
      bins: entries
    };
  }

  function chanceAtLeast(dist, target) {
    if (!dist || !dist.exact || !dist.bins.length) return null;
    let p = 0;
    for (const b of dist.bins) {
      if (b.value >= target) p += b.prob;
    }
    return Math.min(1, Math.max(0, p));
  }

  function csvSafeCell(val) {
    const s = String(val ?? '');
    const guarded = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    if (/[",\r\n]/.test(guarded)) {
      return '"' + guarded.replace(/"/g, '""') + '"';
    }
    return guarded;
  }

  function formatRollLogPlain(rollHistory) {
    if (!Array.isArray(rollHistory) || !rollHistory.length) return '';
    return rollHistory.map((r, idx) => {
      const dicePart = r.dice.map(d => {
        const signed = d.sign < 0 ? `-${d.value}` : String(d.value);
        return d.kept ? signed : `(${signed})`;
      }).join(', ');
      return `${idx + 1}. ${r.formula} = ${r.total} [${dicePart}]`;
    }).join('\n');
  }

  function formatRollLogCsv(rollHistory, headers = { roll: 'Roll', formula: 'Formula', total: 'Total', dice: 'Dice' }) {
    const lines = [
      [headers.roll, headers.formula, headers.total, headers.dice].map(csvSafeCell).join(',')
    ];
    for (let i = 0; i < (rollHistory?.length || 0); i++) {
      const r = rollHistory[i];
      const dicePart = r.dice.map(d => {
        const prefix = d.sign < 0 ? `-d${d.sides}` : `d${d.sides}`;
        return d.kept ? `${prefix}:${d.value}` : `${prefix}:(${d.value})`;
      }).join(' ');
      lines.push([
        String(i + 1),
        csvSafeCell(r.formula),
        String(r.total),
        csvSafeCell(dicePart)
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  const api = {
    MAX_DICE_TOTAL,
    MAX_SIDES,
    MAX_MODIFIER,
    createCryptoPrng,
    randomBelowInt,
    normalizeFormulaText,
    parseDiceFormula,
    evaluateFormula,
    computeDistribution,
    chanceAtLeast,
    csvSafeCell,
    formatRollLogPlain,
    formatRollLogCsv
  };

  root.DiceCore = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
