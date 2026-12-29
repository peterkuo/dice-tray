// State-machine & probability mass / roll bounds invariants for dice-tray (Silent-on-Pass)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const DiceCore = createRequire(import.meta.url)('../dice-core.js');

function main() {
  const next = DiceCore.createCryptoPrng();
  const sampleFormulas = [
    '1d4', '2d6 + 3', '2d20kh1 + 5', '2d20kl1 - 1',
    '4d6dl1', '3d8 + 2d4 - 2', '1d12 + 1d10', '1d100'
  ];

  for (const raw of sampleFormulas) {
    const p = DiceCore.parseDiceFormula(raw);
    assert.equal(p.ok, true);
    const dist = DiceCore.computeDistribution(p.formula);
    assert.equal(dist.exact, true);
    const probSum = dist.bins.reduce((acc, b) => acc + b.prob, 0);
    assert.ok(Math.abs(probSum - 1) < 1e-9, `PMF must sum to 1 for ${raw}`);

    for (let i = 0; i < 40; i++) {
      const r = DiceCore.evaluateFormula(p.formula, next);
      assert.ok(r.total >= dist.min && r.total <= dist.max, `Roll ${r.total} out of [${dist.min}, ${dist.max}]`);
    }
  }

  console.log('PASS state-test: PMF probability conservation & 320 formula roll bounds invariants green');
}

main();
