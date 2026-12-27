// Stable fixture traffic by UTC second and number of online adapters. These
// values describe the synthetic heartbeat stream, not host or HTTP performance.
export function telemetry(now, online) {
  const t = Math.floor(now / 1000)
  const count = (i) =>
    Math.round(online * (204 + 11 * Math.sin(i / 5) + 6 * Math.cos(i / 2) + 3 * Math.sin(i * 2)))
  const rate = count(t)
  let events = 0
  for (let i = t - 59; i <= t; i++) events += count(i)
  const latency = online ? Math.round(18 + (rate / online - 204) * 0.18 + 1.5 * Math.sin(t)) : 0
  return { events, rate, latency }
}


