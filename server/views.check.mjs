// Run separately from the dependency-free service suite. Uses the actual React
// views against JSON-roundtripped snapshots without opening a browser or socket.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { createServer } from 'vite'
import { Engine } from './engine.mjs'

const vite = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})
const pages = {
  dashboard: 'Dashboard',
  incidents: 'IncidentList',
  investigations: 'IncidentList',
  approvals: 'IncidentList',
  new: 'NewIncident',
  connectors: 'Connectors',
  'knowledge-graph': 'KnowledgeGraph',
  workflows: 'Workflows',
  policies: 'Policies',
  deployments: 'Deployments',
  audit: 'Audit',
  evaluations: 'Evaluation',
}
let time = Date.now()
const engine = new Engine(':memory:', () => time)
try {
  const names = ['core', 'Operations', 'Incident', 'Systems', 'Analysis']
  const modules = await Promise.all(
    names.map((name) => vite.ssrLoadModule('/src/workspace/' + name + '.jsx'))
  )
  const views = Object.assign({}, ...modules)
  let checks = 0
  for (const tenant of ['retail', 'manufacturing']) {
    const session = engine.session()
    const read = () => JSON.parse(JSON.stringify(engine.request(session, { tenant })))
    const send = (action, fields = {}) => {
      const response = engine.request(session, { tenant, action, ...fields }, true)
      if (response instanceof Error) throw response
    }
    function render(page, data, component = pages[page], id, query = '') {
      const model = {
        page,
        data,
        tenant,
        id,
        query: new URLSearchParams(query),
        organization: data.tenants.find((t) => t.id === tenant),
        permissions: views.access(data.user.role),
      }
      const element = createElement(
        views.WorkspaceContext.Provider,
        { value: model },
        createElement(views[component])
      )
      const html = renderToString(element)
      assert.ok(html.length > 80, component + ' did not render content')
      assert.doesNotMatch(html, /NaN|undefined|Invalid Date|\[object Object\]/)
      checks++
      return html
    }
    const id = read().incidents[0].id
    for (const role of read().roles) {
      send('role', { role })
      const data = read()
      for (const page of Object.keys(pages)) render(page, data)
      for (const incident of data.incidents) {
        render('incidents', data, 'Incident', incident.id)
        render('knowledge-graph', data, 'KnowledgeGraph', null, 'case=' + incident.id)
      }
    }
    send('role', { role: 'Operations Manager' })
    send('investigate', { id })
    for (let i = 0; i < 10; i++) {
      time += 1000
      const data = read()
      render('incidents', data, 'Incident', id)
      render('dashboard', data)
      render('investigations', data)
      render('approvals', data)
    }
    const decision = read().incidents.find((item) => item.id === id).action
    assert.ok(decision?.allowed)
    send('approve', { id, proposalId: decision.proposalId })
    assert.match(render('incidents', read(), 'Incident', id), /Verified resolution/)
  }
  console.log('Passed ' + checks + ' workspace render checks across both customer domains.')
} finally {
  engine.close()
  await vite.close()
}
