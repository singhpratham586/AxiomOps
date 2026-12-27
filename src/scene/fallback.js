// CPU path for WebGL-disabled browsers. Cache the projection until the user
// rotates it, so a static scene costs no ongoing rendering time.
export function createFallback(canvas) {
  const ctx = canvas.getContext('2d')
  const data = []
  let state = 345
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const { sin, cos, sqrt, PI } = Math
  for (let i = 0; i < 65000; i++) {
    const z = rand() * 2 - 1,
      a = rand() * 2 * PI,
      x = sqrt(1 - z * z) * cos(a),
      y = sqrt(1 - z * z) * sin(a)
    const r =
      236 *
      (1 +
        0.105 * sin(4.6 * x + 3.2 * y) +
        0.081 * sin(4.9 * z - 2.8 * y) +
        0.045 * cos(7.8 * y + 2.4 * z + 2 * x) +
        0.023 * sin(10 * z + 7 * x) +
        (rand() + rand() - 1) * (0.012 + 0.11 * rand() ** 4))
    data.push([x * r + 15 * cos(y * 5), y * r + 10 * sin(5 * x - 2 * z), z * r, rand()])
  }
  canvas.width = 1200
  canvas.height = 1080
  ctx.scale(1.5, 1.5)
  return {
    static: true,
    resize() {},
    dispose() {},
    render(t, rx, ry) {
      ctx.clearRect(0, 0, 800, 720)
      ctx.fillStyle = '#f4f7ff'
      const cx = cos(rx),
        sx = sin(rx),
        cy = cos(ry),
        sy = sin(ry)
      for (const [x, y, z, a] of data) {
        const zz = z * cy - x * sy
        const s = a + 0.68
        ctx.globalAlpha = 0.09 + 0.56 * a * (1 - Math.min(0.8, Math.abs(zz * cx + y * sx) / 280))
        ctx.fillRect(400 + x * cy + z * sy, 360 - y * cx + zz * sx, s, s)
      }
    },
  }
}
