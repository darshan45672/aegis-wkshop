// Day 2 acceptance criteria for the drift detector (Mission 07 and Mission 09).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { baseline, zScore, detectDrift } from '../lib/detect.ts'

const NORMAL_HOUR = [4.1, 4.3, 4.0, 4.2, 4.4, 4.2] // Press 12, a normal hour (mm/s)

test('the Mission 07 worked example: mean 4.20, spread 0.14, a reading of 4.65 scores z = 3.2', () => {
  const base = baseline(NORMAL_HOUR)
  assert.equal(base.mean.toFixed(2), '4.20')
  assert.equal(base.std.toFixed(2), '0.14')
  assert.equal(zScore(4.65, base).toFixed(1), '3.2')
})

const history = Array.from({ length: 96 }, (_, i) => 70 + Math.sin(i) * 1.5) // a day of normal readings

test('GIVEN one spike WHEN AEGIS checks THEN it is not drift (Press 07: a glitch)', () => {
  const d = detectDrift(history, [70.2, 79.5, 70.4])
  assert.equal(d.drifting, false)
})

test('GIVEN z above 3 for three readings in a row WHEN AEGIS checks THEN it flags drift before the 80 °C rule', () => {
  const d = detectDrift(history, [74.8, 75.3, 75.9])
  assert.equal(d.drifting, true)
  assert.ok(d.z > 3)
  assert.ok(75.9 < 80, 'flagged while the rule is still silent')
})

test('GIVEN normal noise WHEN AEGIS checks THEN there is no drift', () => {
  assert.equal(detectDrift(history, [71.0, 69.2, 70.8]).drifting, false)
})

test('GIVEN too little history WHEN AEGIS checks THEN it does not guess', () => {
  assert.equal(detectDrift([70, 71], [90, 91, 92]).drifting, false)
})
