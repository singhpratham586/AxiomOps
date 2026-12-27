import React, { Suspense, lazy, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './base.css'
import { useMotion } from './motion/useMotion'
const app = /^\/app(\/|$)/.test(location.pathname)
const View = app ? lazy(() => import('./workspace/Workspace.jsx')) : lazy(() => import('./Landing.jsx'))
if (app) document.title = 'Operations workspace · AxiomOps'
function Root() {
  const { reduced, lowPower } = useMotion()
  useEffect(() => {
    if (reduced || lowPower || !Element.prototype.animate) return
    let transition
    const curtain = document.querySelector('.page-curtain')
    const reset = () => {
      transition?.cancel()
      transition = null
    }
    function follow(e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.shiftKey || e.altKey || e.ctrlKey) return
      const a = e.target.closest('a[href]')
      if (!a || a.target || a.download || a.origin !== location.origin) return
      const nextApp = /^\/app(\/|$)/.test(a.pathname)
      if (app === nextApp) return
      e.preventDefault()
      if (transition) return
      transition = curtain.animate(
        [
          { opacity: 0, transform: 'translateY(26%)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 225, fill: 'forwards', easing: 'cubic-bezier(.33,0,.68,1)' }
      )
      transition.onfinish = () => location.assign(a.href)
    }
    document.addEventListener('click', follow)
    window.addEventListener('pageshow', reset)
    return () => {
      reset()
      document.removeEventListener('click', follow)
      window.removeEventListener('pageshow', reset)
    }
  }, [reduced, lowPower])
  return (
    <>
      <Suspense fallback={<div role="status" aria-label="Loading AxiomOps" />}>
        <View />
      </Suspense>
      <div aria-hidden="true" className="page-curtain" />
    </>
  )
}
createRoot(document.getElementById('root')).render(<Root />)
