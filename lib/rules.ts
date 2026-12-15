// The heart of AEGIS, Day 1: a rule-based alert.
// Every reading is checked against its limit. On Day 2 the data team replaces
// these fixed rules with a model that predicts failures before the limit is crossed.
//
// Limits are configuration, not code: engineers change them from the command view,
// and the same rule applies whatever the numbers are.

export type Limits = { temperature: number; vibration: number }
export type Metric = keyof Limits
export type Status = 'running' | 'warning' | 'critical' | 'repair'

/** Default limits for every machine type (°C and mm/s). */
export const LIMITS: Limits = { temperature: 80, vibration: 7 }

/** A machine turns amber this far below its limit. */
const WARNING_MARGIN: Limits = { temperature: 5, vibration: 1 }

export type Reading = { machine_id: string; temperature: number; vibration: number }

export type RuleAlert = {
  machine: string
  metric: Metric
  value: number
  limit: number
  action: string
}

const ACTIONS: Record<Metric, string> = {
  temperature: 'Inspect the bearing and cooling now',
  vibration: 'Check mounting and bearing wear now',
}

/** Return an alert for every metric over its limit, most severe first. */
export function checkReading(reading: Reading, limits: Limits = LIMITS): RuleAlert[] {
  const alerts: RuleAlert[] = []
  for (const metric of Object.keys(limits) as Metric[]) {
    const value = reading[metric]
    const limit = limits[metric]
    if (value > limit) {
      alerts.push({ machine: reading.machine_id, metric, value, limit, action: ACTIONS[metric] })
    }
  }
  return alerts.sort((a, b) => b.value / b.limit - a.value / a.limit)
}

/** Status shown on every screen: colour, icon and word all come from this. */
export function statusFor(reading: Reading, limits: Limits = LIMITS): Exclude<Status, 'repair'> {
  if (reading.temperature > limits.temperature || reading.vibration > limits.vibration) return 'critical'
  if (
    reading.temperature > limits.temperature - WARNING_MARGIN.temperature ||
    reading.vibration > limits.vibration - WARNING_MARGIN.vibration
  )
    return 'warning'
  return 'running'
}

/** How close a machine runs to its limits, 0–1+ (1 means at the limit). */
export function loadFactor(reading: Reading, limits: Limits = LIMITS): number {
  return Math.max(reading.temperature / limits.temperature, reading.vibration / limits.vibration)
}
