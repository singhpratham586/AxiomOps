import { request } from './transport'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ArrowDown,
  Menu,
  X,
  ChevronDown,
  Play,
  Activity,
  Network as SystemIcon,
  ScanSearch,
  Workflow,
  ShieldCheck,
  Layers,
  Timer,
} from 'lucide-react'
import { gsap } from 'gsap'
import Brand from './Brand'
import Network from './scene/Network'
import Cursor from './motion/Cursor'
import { useMotion } from './motion/useMotion'
import './landing.css'
import Sections from './Sections'

const destination = '/app/dashboard'
const demo = '/app/incidents/INC-1042?tenant=retail'
const destinations = [
  ['Operations overview', '/app/dashboard', Activity],
  ['Investigation workspace', '/app/investigations', ScanSearch],
  ['Knowledge graph', '/app/knowledge-graph', SystemIcon],
  ['Workflow studio', '/app/workflows', Workflow],
  ['Policy and approvals', '/app/approvals', ShieldCheck],
]
export function Launch({ header = false }) {
  return (
    <a
      className={'action ' + (header ? 'header-action' : 'primary-action')}
      href={destination}
      data-magnetic=""
    >
      <span data-magnetic-content="">
        Launch platform <ArrowUpRight size={header ? 16 : 18} strokeWidth={1.9} />
      </span>
    </a>
  )
}
function Header() {
  const [menu, setMenu] = useState(false),
    [mobile, setMobile] = useState(false)
  const header = useRef(null),
    toggleRef = useRef(null),
    mobRef = useRef(null)
  function close() {
    setMenu(false)
    setMobile(false)
  }
  useEffect(() => {
    function key(e) {
      if (e.key === 'Escape') {
        if (menu) {
          setMenu(false)
          toggleRef.current.focus()
        } else if (mobile) {
          setMobile(false)
          mobRef.current.focus()
        }
      }
      if (['pointerdown', 'focusin'].includes(e.type) && !header.current?.contains(e.target)) close()
    }
    if (menu || mobile) {
      for (const type of ['keydown', 'pointerdown', 'focusin']) window.addEventListener(type, key)
      return () => {
        for (const type of ['keydown', 'pointerdown', 'focusin']) window.removeEventListener(type, key)
      }
    }
  }, [menu, mobile])
  return (
    <header className="top-nav" ref={header}>
      <div className="land-frame">
        <a className="logo" href="/" aria-label="AxiomOps home">
          <Brand />
        </a>
        <nav
          aria-label="Main"
          className={mobile ? 'main-nav mobile-open' : 'main-nav'}
          onClick={(e) => {
            if (e.target.closest('a')) close()
          }}
        >
          <div className="plat-nav">
            <button aria-expanded={menu} ref={toggleRef} onClick={() => setMenu(!menu)}>
              Platform
              <ChevronDown size={14} />
            </button>
            {menu && (
              <div className="platform-links pop-in">
                <small>Explore the platform</small>
                {destinations.map(([title, url, Icon]) => (
                  <a key={title} href={url}>
                    <Icon size={17} />
                    {title}
                    <ArrowUpRight size={14} />
                  </a>
                ))}
              </div>
            )}
          </div>
          <a href="#how-it-works">How it works</a>
          <a href="#integrations">Integrations</a>
          <a href="#use-cases">Use cases</a>
        </nav>
        <div className="nav-actions">
          <Launch header />
          <button
            aria-label={mobile ? 'Close menu' : 'Open menu'}
            aria-expanded={mobile}
            className="mobile-toggle"
            ref={mobRef}
            onClick={() => {
              setMobile(!mobile)
              setMenu(false)
            }}
          >
            {mobile ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  )
}

function Atmosphere() {
  const points = useRef(null)
  useEffect(() => {
    let s = 8822
    const random = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
    const canvas = points.current
    const ctx = canvas.getContext('2d')
    for (let i = 0; i < 1050; i++) {
      const x = Math.pow(random(), 0.58) * 1840,
        y = random() * 1060
      const r = random()
      ctx.fillStyle = 'rgba(228,237,251,' + (0.12 + 0.68 * r * r) + ')'
      ctx.beginPath()
      ctx.arc(x, y, 0.28 + 1.02 * r ** 4, 0, 2 * Math.PI)
      ctx.fill()
    }
  }, [])
  return (
    <div className="atmosphere" aria-hidden="true">
      <div className="field-light" />
      <canvas ref={points} width="1840" height="1060" />
    </div>
  )
}

function useTelemetry(reduced) {
  const [data, set] = useState(null)
  useEffect(() => {
    let stop = false,
      timer,
      controller
    async function poll() {
      if (stop || document.hidden) return
      controller?.abort()
      controller = new AbortController()
      try {
        const res = await request('/api/telemetry?tenant=retail', { signal: controller.signal })
        if (!res.ok) throw Error()
        const result = await res.json()
        if (!stop) set(result)
      } catch (error) {
        if (error.name !== 'AbortError' && !stop) set({ error: true })
      }
      if (!stop && !reduced) timer = setTimeout(poll, 2200)
    }
    function visibility() {
      clearTimeout(timer)
      if (!document.hidden) poll()
    }
    poll()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      stop = true
      clearTimeout(timer)
      controller?.abort()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [reduced])
  return data
}

function Telemetry({ data }) {
  const { reduced } = useMotion()
  const ok = data && !data.error
  return (
    <div className="telemetry">
      <div className="land-frame">
        <div className="telemetry-title">
          <i className={ok ? 'live-light' : 'live-light wait'} />
          <span>{data?.error ? 'Demo offline' : reduced ? 'Demo snapshot' : 'Live simulation'}</span>
        </div>
        <div className="metric-wrap">
          <div className="metric">
            <Layers />
            <span>
              <strong>{ok ? data.online : '—'}</strong> Systems connected
            </span>
          </div>
          <div className="metric">
            <Activity />
            <span>
              <strong>{ok ? data.rate.toLocaleString('en-US') : '—'}</strong> Events / sec
            </span>
          </div>
          <div className="metric">
            <Timer />
            <span>
              <strong>{ok && data.online ? data.latency + ' ms' : '—'}</strong> Latency
            </span>
          </div>
        </div>
        <a className="explore-below" href="#how-it-works" aria-label="Scroll to explore">
          <span>Scroll to explore</span> <ArrowDown size={16} />
        </a>
      </div>
    </div>
  )
}

function useCinema(parent, reduced, lowPower) {
  const first = useRef(true)
  useLayoutEffect(() => {
    const intro = first.current
    first.current = false
    if (reduced || lowPower) return
    let observer
    const context = gsap.context(() => {
      if (intro)
        gsap
          .timeline({ defaults: { ease: 'power3.out' } })
          .from('.eyebrow-hero', { y: 10, opacity: 0, duration: 0.6 })
          .from('.hero-copy h1>span>span', { yPercent: 109, stagger: 0.082, duration: 0.71 }, 0)
          .from('.hero-text,.hero-buttons', { y: 16, opacity: 0, duration: 0.58, stagger: 0.06 }, 0.2)
          .from('.network-stage', { scale: 0.96, opacity: 0, duration: 0.88 }, 0.02)
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting) {
              observer.unobserve(entry.target)
              gsap.fromTo(
                entry.target.querySelectorAll('[data-appear]'),
                { y: 26, opacity: 0 },
                {
                  y: 0,
                  opacity: 1,
                  duration: 0.7,
                  ease: 'power2.out',
                  stagger: 0.085,
                  clearProps: 'opacity,transform',
                }
              )
            }
        },
        { threshold: 0.07 }
      )
      parent.current.querySelectorAll('[data-reveal]').forEach((n) => {
        if (intro || n.getBoundingClientRect().top > window.innerHeight) observer.observe(n)
      })
    }, parent)
    const light = parent.current.querySelector('.field-light'),
      hero = parent.current.querySelector('.hero-area')
    const mx = gsap.quickTo(light, 'x', { duration: 0.75, ease: 'power3.out' }),
      my = gsap.quickTo(light, 'y', { duration: 0.75, ease: 'power3.out' })
    function pointer(e) {
      if (e.pointerType === 'mouse') {
        mx(e.clientX)
        my(e.clientY - hero.getBoundingClientRect().top)
      }
    }
    let frame = 0
    function scroll() {
      if (frame || window.scrollY > hero.offsetHeight) return
      frame = requestAnimationFrame(() => {
        frame = 0
        gsap.set('.atmosphere', { y: Math.min(innerHeight, scrollY) * 0.17 })
        gsap.set('.network-stage', { y: innerWidth > 740 ? Math.min(innerHeight, scrollY) * 0.056 : 0 })
      })
    }
    hero.addEventListener('pointermove', pointer)
    window.addEventListener('scroll', scroll, { passive: true })
    return () => {
      context.revert()
      gsap.set('.atmosphere,.network-stage,.field-light', { clearProps: 'transform' })
      mx.tween.kill()
      my.tween.kill()
      cancelAnimationFrame(frame)
      gsap.killTweensOf('[data-appear]')
      gsap.set('[data-appear]', { clearProps: 'opacity,transform' })
      observer?.disconnect()
      hero.removeEventListener('pointermove', pointer)
      window.removeEventListener('scroll', scroll)
    }
  }, [parent, reduced, lowPower])
}

export default function Landing() {
  const { reduced, lowPower } = useMotion()
  const data = useTelemetry(reduced)
  const page = useRef(null)
  useCinema(page, reduced, lowPower)
  useEffect(() => {
    if (location.hash)
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) entry.target.classList.toggle('motion-outside', !entry.isIntersecting)
      },
      { rootMargin: '100px' }
    )
    page.current
      .querySelectorAll('.hero-area,.arch,.case-options,.telemetry')
      .forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])
  return (
    <div className="landing" ref={page}>
      <Cursor />
      <a className="skip-main" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <section className="hero-area" aria-label="Enterprise AI operations">
          <Atmosphere />
          <div className="hero-body land-frame">
            <div className="hero-copy">
              <div className="micro eyebrow-hero">
                <span className="signal-icon" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                Enterprise AI Operations
              </div>
              <h1>
                <span>
                  <span>Connect.</span>
                </span>
                <span>
                  <span>Investigate.</span>
                </span>
                <span>
                  <span>
                    Resolve<span className="period">.</span>
                  </span>
                </span>
              </h1>
              <p className="hero-text">
                AxiomOps connects your enterprise systems, uncovers root causes, and resolves incidents with
                human approval.
              </p>
              <div className="hero-buttons">
                <Launch />
                <a className="action secondary-action" data-cursor="investigate" href={demo}>
                  <Play size={15} strokeWidth={1.8} />
                  Explore live demo
                </a>
              </div>
            </div>
            <Network data={data} />
          </div>
        </section>
        <Telemetry data={data} />
        <Sections />
      </main>
    </div>
  )
}
