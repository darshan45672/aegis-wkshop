// Mission 01's acceptance criteria, written as code.
// "GIVEN vibration above the limit, WHEN the system detects the anomaly,
//  THEN the on-duty engineer is alerted, with the machine ID."
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkReading, statusFor, LIMITS } from '../lib/rules.ts'

test('GIVEN vibration above the limit WHEN AEGIS checks the reading THEN it alerts with the machine ID', () => {
  const alerts = checkReading({ machine_id: 'P12', temperature: 70, vibration: LIMITS.vibration + 0.5 })
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].machine, 'P12')
  assert.equal(alerts[0].metric, 'vibration')
})

test('GIVEN Press 12 at 94 °C WHEN AEGIS checks the reading THEN the alert names an action', () => {
  const [alert] = checkReading({ machine_id: 'P12', temperature: 94, vibration: 4 })
  assert.equal(alert.metric, 'temperature')
  assert.ok(alert.action.length > 0, 'every alert must tell the engineer what to do')
})

test('GIVEN a healthy machine WHEN AEGIS checks the reading THEN there is no alert', () => {
  assert.deepEqual(checkReading({ machine_id: 'P09', temperature: 61, vibration: 2 }), [])
})

test('GIVEN both limits crossed WHEN AEGIS checks THEN the most severe alert comes first', () => {
  const alerts = checkReading({ machine_id: 'P12', temperature: 96, vibration: 7.2 })
  assert.equal(alerts.length, 2)
  assert.equal(alerts[0].metric, 'temperature')
})

test('GIVEN an engineer tightens the limit to 70 °C WHEN Press 12 runs at 71.8 °C THEN it alerts', () => {
  const reading = { machine_id: 'P12', temperature: 71.8, vibration: 4.6 }
  assert.deepEqual(checkReading(reading), [], 'no alert at the default 80 °C limit')
  const [alert] = checkReading(reading, { temperature: 70, vibration: 7 })
  assert.equal(alert.metric, 'temperature')
  assert.equal(alert.limit, 70)
  assert.equal(statusFor(reading, { temperature: 70, vibration: 7 }), 'critical')
})

test('status follows the limits: running, warning, critical', () => {
  assert.equal(statusFor({ machine_id: 'X', temperature: 60, vibration: 2 }), 'running')
  assert.equal(statusFor({ machine_id: 'X', temperature: 77, vibration: 2 }), 'warning')
  assert.equal(statusFor({ machine_id: 'X', temperature: 81, vibration: 2 }), 'critical')
})
