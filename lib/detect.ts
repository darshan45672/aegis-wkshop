// AEGIS, Day 2: the drift detector. Mission 07's maths, as code.
//
// A rule waits for 80 °C. The detector learns each machine's normal from its own
// history and flags a reading that sits far outside it, long before any limit:
//   z = (x − μ) ÷ σ      μ = the machine's normal level, σ = how much it normally wobbles
// One unusual reading is a glitch (Press 07). z above 3 for several readings in a row is drift.

export type Baseline = { mean: number; std: number; n: number }

export type Drift = {
  /** z-score of the latest reading. */
  z: number
  /** True when every one of the last `sustain` readings is above the threshold. */
  drifting: boolean
  baseline: Baseline
}

/** Never divide by a near-zero spread: a perfectly flat sensor would make every wobble look infinite. */
const MIN_STD = 0.1

/** The machine's normal: mean and standard deviation of its history. */
export function baseline(history: number[]): Baseline {
  const n = history.length
  if (n === 0) return { mean: 0, std: MIN_STD, n: 0 }
  const mean = history.reduce((s, x) => s + x, 0) / n
  // Sample standard deviation (divide by n − 1), as on the Mission 07 slide.
  const variance = n > 1 ? history.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0
  return { mean, std: Math.max(Math.sqrt(variance), MIN_STD), n }
}

/** How many wobbles away from normal a reading is. */
export function zScore(x: number, base: Baseline): number {
  return (x - base.mean) / base.std
}

/**
 * Drift = z above the threshold for `sustain` readings in a row (the guardrail that stops
 * single spikes raising alarms). `recent` is oldest → newest.
 */
export function detectDrift(history: number[], recent: number[], threshold = 3, sustain = 3): Drift {
  const base = baseline(history)
  const scores = recent.map(x => zScore(x, base))
  const latest = scores.at(-1) ?? 0
  const window = scores.slice(-sustain)
  const drifting = base.n >= 10 && window.length === sustain && window.every(z => z > threshold)
  return { z: Math.round(latest * 10) / 10, drifting, baseline: base }
}
