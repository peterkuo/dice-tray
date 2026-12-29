import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const DiceCore = createRequire(import.meta.url)('../dice-core.js');

test('parseDiceFormula parses polyhedral terms, advantage/drop filters, modifiers, and fullwidth text', () => {
  assert.equal(DiceCore.parseDiceFormula('').code, 'ERR_EMPTY_FORMULA');
  assert.equal(DiceCore.parseDiceFormula('+5').code, 'ERR_NO_DICE');
  assert.equal(DiceCore.parseDiceFormula('2d1').code, 'ERR_SIDES_RANGE');
  assert.equal(DiceCore.parseDiceFormula('2d20dl2').code, 'ERR_KEEP_RANGE');

  const p1 = DiceCore.parseDiceFormula('２Ｄ２０kh１ ＋ ５');
  assert.equal(p1.ok, true);
  assert.equal(p1.formula.canonical, '2d20kh1 + 5');

  const p2 = DiceCore.parseDiceFormula('4d6dl1 - 1d4 + 2');
  assert.equal(p2.ok, true);
  assert.equal(p2.formula.terms.length, 3);
  assert.equal(p2.formula.terms[0].keepMode, 'kh');
  assert.equal(p2.formula.terms[0].keepCount, 3);
});

test('computeDistribution calculates 100% exact order-statistics PMF for 2d20kh1 and 4d6dl1', () => {
  // 2d20kh1 (Advantage): P(20) = 39/400 = 0.0975, P(1) = 1/400 = 0.0025, E[X] = 13.825, P(X >= 15) = 1 - (14/20)^2 = 1 - 0.49 = 0.51
  const adv = DiceCore.parseDiceFormula('2d20kh1').formula;
  const distAdv = DiceCore.computeDistribution(adv);
  assert.equal(distAdv.exact, true);
  assert.equal(distAdv.min, 1);
  assert.equal(distAdv.max, 20);
  assert.ok(Math.abs(distAdv.mean - 13.83) <= 0.01);
  const p20 = distAdv.bins.find(b => b.value === 20).prob;
  const p1 = distAdv.bins.find(b => b.value === 1).prob;
  assert.ok(Math.abs(p20 - 0.0975) < 1e-12);
  assert.ok(Math.abs(p1 - 0.0025) < 1e-12);
  assert.ok(Math.abs(DiceCore.chanceAtLeast(distAdv, 15) - 0.51) < 1e-12);

  // 2d20kl1 (Disadvantage): P(1) = 39/400 = 0.0975, P(20) = 1/400 = 0.0025, E[X] = 7.175
  const dis = DiceCore.parseDiceFormula('2d20kl1').formula;
  const distDis = DiceCore.computeDistribution(dis);
  assert.ok(Math.abs(distDis.bins.find(b => b.value === 1).prob - 0.0975) < 1e-12);
  assert.ok(Math.abs(distDis.mean - 7.18) <= 0.01);

  // 4d6dl1 (Ability score): exact mean = 15869 / 1296 ≈ 12.2446 -> rounded 12.24
  const stat = DiceCore.parseDiceFormula('4d6dl1').formula;
  const distStat = DiceCore.computeDistribution(stat);
  assert.equal(distStat.min, 3);
  assert.equal(distStat.max, 18);
  assert.equal(distStat.mean, 12.24);
  const sumProbs = distStat.bins.reduce((a, b) => a + b.prob, 0);
  assert.ok(Math.abs(sumProbs - 1) < 1e-12);
});

test('evaluateFormula marks kept and dropped dice accurately and sums total', () => {
  const seq = [4, 18, 0, 11]; // for d20: values 5, 19; for d6: values 1, 6
  let idx = 0;
  const mockNext = () => seq[idx++];
  const f = DiceCore.parseDiceFormula('2d20kh1 + 2d6dl1 + 3').formula;
  const roll = DiceCore.evaluateFormula(f, mockNext);
  // 2d20kh1 keeps 19 (drops 5); 2d6dl1 keeps 6 (drops 1, since 11 % 6 = 5 -> +1 = 6); + 3 => 19 + 6 + 3 = 28
  assert.equal(roll.total, 28);
  assert.equal(roll.dice.filter(d => d.kept).length, 2);
  assert.equal(roll.dice.filter(d => !d.kept).length, 2);
});

test('formatRollLogCsv includes UTF-8 BOM and spreadsheet formula guard (R190)', () => {
  const csv = DiceCore.formatRollLogCsv([
    { formula: '=BAD()', total: 10, dice: [{ sides: 20, value: 10, kept: true }] }
  ]);
  assert.ok(csv.startsWith('\uFEFFRoll,Formula,Total,Dice\r\n'));
  assert.ok(csv.includes("'=BAD()"));
});
