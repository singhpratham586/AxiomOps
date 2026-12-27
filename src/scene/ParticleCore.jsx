import { useEffect, useRef } from 'react'
import { createFallback } from './fallback'
import { useMotion } from '../motion/useMotion'

export default function ParticleCore({ stage, aim }) {
  const host = useRef(null)
  const { lowPower, reduced } = useMotion()
  const mode = useRef({ lowPower, reduced })
  useEffect(() => {
    mode.current.reduced = reduced
    mode.current.redraw?.()
  }, [reduced])
  useEffect(() => {
    const mount = host.current,
      el = stage.current
    let disposed = false,
      frame = 0,
      last = 0,
      t = 0,
      view = true,
      scene,
      loss,
      canvas,
      slow = 0,
      fps = 60
    const light = { x: -4, y: 2 },
      rot = { x: 0, y: 0 }
    let width = mount.offsetWidth
    function kick() {
      if (!frame && view && !disposed && !document.hidden && scene) frame = requestAnimationFrame(paint)
    }
    function paint(ms) {
      frame = 0
      if (disposed || !view || document.hidden || !scene) return
      const dt = ms - last
      const still = mode.current.reduced || scene.static
      if (!still && dt < 1000 / fps - 1.5) {
        kick()
        return
      }
      if (last && dt > 42 && dt < 120 && ++slow > 14) fps = 24
      if (!still && last) t += Math.min(0.052, dt / 1000)
      last = ms
      const dest = aim.current
      rot.x += (dest.rx - rot.x) * (still ? 1 : 0.16)
      rot.y += (dest.ry - rot.y) * (still ? 1 : 0.16)
      light.x += (dest.x - light.x) * 0.14
      light.y += (dest.y - light.y) * 0.14
      scene.render(t, rot.x, rot.y)
      if (!still) kick()
    }
    const resize = new ResizeObserver(() => {
      width = mount.offsetWidth
      if (width && scene) {
        scene.resize(width)
        kick()
      }
    })
    resize.observe(mount)
    const visibility = new IntersectionObserver(([item]) => {
      view = item.isIntersecting
      last = 0
      kick()
    })
    visibility.observe(el)
    document.addEventListener('visibilitychange', kick)
    mode.current.redraw = kick
    aim.current.redraw = kick
    function makeCanvas() {
      canvas = document.createElement('canvas')
      mount.replaceChildren(canvas)
      return canvas
    }
    function fallback() {
      if (disposed) return
      scene?.dispose()
      scene = createFallback(makeCanvas())
      kick()
    }
    if (lowPower) fallback()
    else
      import('./core.js')
        .then(({ createCore }) => {
          if (disposed) return
          const compact = matchMedia('(max-width: 740px)').matches
          if (compact) fps = 30
          scene = createCore(makeCanvas(), light, width, compact)
          if (!scene) {
            fallback()
            return
          }
          loss = () => fallback()
          canvas.addEventListener('webglcontextlost', loss, { once: true })
          kick()
        })
        .catch(fallback)
    const control = aim.current
    return () => {
      disposed = true
      canvas?.removeEventListener('webglcontextlost', loss)
      scene?.dispose()
      control.redraw = null
      mount.replaceChildren()
      cancelAnimationFrame(frame)
      resize.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', kick)
    }
  }, [lowPower, aim, stage])
  return <div ref={host} className="particle-core" aria-hidden="true" />
}
