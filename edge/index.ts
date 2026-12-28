// Deploy with the SHA-256 verifier for a dedicated random server credential.
// This is a one-way verifier. The credential itself is only held by the API.
const verifier = 'c80b2248e9efbb88d00dd92417e449109beff3b360c86eaad642587863eb4019'
const session = new Supabase.ai.Session('gte-small')
Deno.serve(async (req) => {
  const bearer = req.headers.get('authorization') ?? ''
  if (req.method !== 'POST' || !/^Bearer [a-f0-9]{64}$/.test(bearer))
    return new Response(null, { status: 401 })
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bearer.slice(7)))
  const hex = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
  if (hex !== verifier) return new Response(null, { status: 403 })
  try {
    const { text } = await req.json()
    if (typeof text !== 'string' || !text.trim() || text.length > 4300)
      return new Response(null, { status: 400 })
    const vector = await session.run(text, { mean_pool: true, normalize: true })
    return Response.json(
      { model: 'gte-small', vector: Array.from(vector) },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return Response.json({ error: 'Inference unavailable' }, { status: 503 })
  }
})
