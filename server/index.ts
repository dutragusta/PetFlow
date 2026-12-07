import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createClient } from '@supabase/supabase-js'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { apply, RuleError } from '../src/engine'
import { commandInput, type State } from '../src/model'
import { parseWebhook, signatureMatches, secureEqual } from './meta'
import { makeStore } from './store'
import { makeWorker } from './worker'

const env = process.env
const app = express()
app.disable('x-powered-by')
if (env.TRUST_PROXY_HOPS && /^\d$/.test(env.TRUST_PROXY_HOPS))
  app.set('trust proxy', Number(env.TRUST_PROXY_HOPS))
const store =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? makeStore(
        createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      )
    : undefined
const uuid = z.uuid()
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'DENY')
  next()
})
app.get('/api/health', (_req, res) => res.json({ ok: true, mode: store ? 'production' : 'static' }))
app.get('/webhooks/meta', (req, res) => {
  const verify = env.META_VERIFY_TOKEN
  if (!verify || !store) return res.sendStatus(503)
  const mode = req.query['hub.mode']
  const token = req.query['hub.verify_token']
  const challenge = req.query['hub.challenge']
  if (
    mode !== 'subscribe' ||
    typeof token !== 'string' ||
    !secureEqual(token, verify) ||
    typeof challenge !== 'string' ||
    !/^\d{1,100}$/.test(challenge)
  )
    return res.sendStatus(403)
  return res.type('text/plain').send(challenge)
})
app.post(
  '/webhooks/meta',
  rateLimit({ windowMs: 60000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false }),
  express.raw({ type: 'application/json', limit: '256kb', inflate: false }),
  async (req, res) => {
    if (!store || !env.META_APP_SECRET) return res.sendStatus(503)
    if (
      !Buffer.isBuffer(req.body) ||
      !signatureMatches(req.body, req.get('x-hub-signature-256') ?? '', env.META_APP_SECRET)
    )
      return res.sendStatus(401)
    let body: unknown
    try {
      body = JSON.parse(req.body.toString('utf8'))
    } catch {
      return res.sendStatus(400)
    }
    const events = parseWebhook(body, Date.now())
    if (!events.length) return res.sendStatus(200)
    const ids = [...new Set(events.map((e) => e.number))]
    const result = await store.client
      .from('petflow_organizations')
      .select('id,meta_phone_id')
      .in('meta_phone_id', ids)
    if (result.error) throw result.error
    const lookup = new Map(result.data.map((r) => [r.meta_phone_id, r.id]))
    const rows = events.flatMap((e) => {
      const org = lookup.get(e.number)
      return org
        ? [{ organization_id: org, event_key: e.key, kind: e.kind, payload: e.payload }]
        : []
    })
    if (rows.length) {
      const inserted = await store.client
        .from('petflow_webhook_events')
        .upsert(rows, { onConflict: 'organization_id,event_key', ignoreDuplicates: true })
      if (inserted.error) throw inserted.error
    }
    return res.sendStatus(200)
  },
)
app.use(
  '/api/workspace',
  rateLimit({ windowMs: 60000, limit: 150, standardHeaders: 'draft-8', legacyHeaders: false }),
  express.json({ limit: '24kb' }),
  (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  },
)
const envelope = z.object({ id: uuid, command: commandInput })
function toClient(state: State): State {
  return { ...state, inboundIds: [], processed: [] }
}
app.all('/api/workspace/:org', async (req, res) => {
  if (!store) return res.status(503).json({ error: 'O Supabase ainda não está configurado.' })
  const org = uuid.safeParse(req.params.org)
  const accessToken = req.get('authorization')?.match(/^Bearer ([\w.-]{10,5000})$/)?.[1]
  if (!accessToken || !org.success)
    return res.status(401).json({ error: 'Acesso inválido. Entre novamente.' })
  const acting = await store.access(org.data, accessToken)
  if (!acting) return res.status(403).json({ error: 'Sem acesso a este estabelecimento.' })
  if (req.method === 'GET') {
    const { state } = await store.workspace(org.data)
    return res.json({ state: toClient(state), role: acting.role })
  }
  if (req.method !== 'POST') return res.sendStatus(405)
  const command = envelope.safeParse(req.body)
  if (!command.success)
    return res.status(400).json({ error: command.error.issues[0]?.message ?? 'Dados inválidos.' })
  try {
    const options = {
      id: command.data.id,
      now: Date.now(),
      simulate: false,
      role: acting.role,
      actor: acting.user,
    }
    const { state } = await store.update(org.data, (state) => {
      if (state.processed.includes(options.id)) return undefined
      apply(state, command.data.command, options)
      return true
    })
    return res.json({ state: toClient(state), role: acting.role })
  } catch (error) {
    if (error instanceof RuleError) return res.status(409).json({ error: error.message })
    throw error
  }
})
app.use('/api', (_req, res) => {
  res.sendStatus(404)
})
app.use('/webhooks', (_req, res) => {
  res.sendStatus(404)
})
app.use(
  express.static(fileURLToPath(new URL('../dist/', import.meta.url)), {
    setHeaders: (res, path) => {
      if (path.endsWith('.html') || path.endsWith('/sw.js'))
        res.setHeader('Cache-Control', 'no-cache')
      else if (path.includes('/assets/'))
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    },
  }),
)
const handleError: express.ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if ([400, 413, 415].includes(error?.status)) {
    res.status(error.status).json({ error: 'Não foi possível ler a requisição.' })
    return
  }
  console.error(
    'PetFlow: operação interrompida.',
    typeof error?.code === 'string' ? error.code : '',
  )
  res.status(500).json({ error: 'Falha ao concluir a operação. Tente novamente.' })
}
app.use(handleError)
const worker = store ? makeWorker(store, env) : undefined
const server = app.listen(Number(env.PORT ?? 8787), () =>
  console.log(`PetFlow na porta ${env.PORT ?? 8787}`),
)
const timer = worker
  ? setInterval(
      () => void worker().catch(() => console.error('PetFlow: fila temporariamente indisponível.')),
      2500,
    )
  : undefined
function terminate() {
  if (timer) clearInterval(timer)
  server.close()
}
process.on('SIGTERM', terminate)
process.on('SIGINT', terminate)
