import { formatInTimeZone } from 'date-fns-tz'
import { inboundInput, needsProvider, receive } from '../src/assistant'
import { append, log, lookupConversation, maintenance, queue } from '../src/engine'
import { today, zone, type Intent, type Outgoing } from '../src/model'
import { classify, providerFromEnv } from './ai'
import { buildMessage, sendMeta, templatesInput, type MetaEvent } from './meta'
import type { Store } from './store'

type Org = { id: string; meta_phone_id: string }
type Event = {
  organization_id: string
  event_key: string
  kind: MetaEvent['kind']
  payload: MetaEvent['payload']
  attempts: number
}
const resultRank: Record<string, number> = { sending: 0, sent: 1, delivered: 2, read: 3 }
const limit = (input: string | undefined, fallback: number) =>
  input && /^\d+$/.test(input) ? Math.min(Number(input), 100000) : fallback
export function makeWorker(store: Store, env: NodeJS.ProcessEnv) {
  const provider = providerFromEnv(env)
  const daily = limit(env.AI_DAILY_CALLS, 100)
  const sends = limit(env.META_HOURLY_SEND_LIMIT, 100)
  const templates = templatesInput.parse(
    env.META_TEMPLATES_JSON ? JSON.parse(env.META_TEMPLATES_JSON) : {},
  )
  const token = env.META_ACCESS_TOKEN
  const version = env.META_GRAPH_VERSION
  if (env.META_ENABLE_SEND === 'true' && (!token || !/^v\d+\.\d+$/.test(version ?? ''))) {
    throw new Error('Configure META_ACCESS_TOKEN e META_GRAPH_VERSION para habilitar o envio.')
  }

  async function inbound(org: Org, event: Event) {
    if (event.kind === 'status') {
      const payload = event.payload as Extract<MetaEvent, { kind: 'status' }>['payload']
      const updated = await store.update(org.id, (state) => {
        const item = state.outbox.find((o) => o.metaId === payload.id)
        if (!item) return undefined
        const status = payload.status
        if (
          (status === 'failed' && ['sent', 'sending'].includes(item.status)) ||
          (resultRank[status] ?? -1) > (resultRank[item.status] ?? -1)
        ) {
          item.status = status
          if (status === 'failed')
            item.failure = payload.code
              ? `Meta: código ${payload.code}`
              : 'Falha reportada pela Meta.'
          const msg = state.conversations
            .find((c) => c.phone === item.phone)
            ?.messages.find((m) => m.id === item.id)
          if (msg) msg.delivery = item.status
        }
        return true
      })
      if (!updated.value) throw new Error('status_pending_id')
      return
    }
    const value = inboundInput.parse(event.payload)
    let suggestion: Intent | undefined
    const now = Date.now()
    const { state } = await store.workspace(org.id)
    if (state.inboundIds.includes(value.id)) return
    if (
      event.kind === 'message' &&
      provider &&
      now - value.at < 24 * 3600000 &&
      needsProvider(state, value)
    ) {
      const day = today(now)
      const permit = await store.client.rpc('petflow_reserve_ai', {
        p_org: org.id,
        p_day: day,
        p_limit: daily,
      })
      if (!permit.error && permit.data) {
        try {
          const choice = await classify(provider, value.text)
          suggestion = choice.intent
          await store.client.rpc('petflow_record_ai', {
            p_org: org.id,
            p_day: day,
            p_input: choice.input,
            p_output: choice.output,
          })
        } catch {
          console.warn('PetFlow: classificação indisponível, usando interpretação local.')
        }
      }
    }
    await store.update(org.id, (ws) => {
      if (ws.inboundIds.includes(value.id)) return undefined
      if (event.kind === 'unsupported' || now - value.at >= 24 * 3600000) {
        const c = lookupConversation(ws, value.phone)
        ws.inboundIds.push(value.id)
        append(c, 'client', value.text, value.at, value.id)
        c.lastInbound = Math.max(c.lastInbound ?? 0, value.at)
        c.unread++
        if (c.mode !== 'human') c.mode = 'waiting'
        c.reason =
          now - value.at >= 24 * 3600000
            ? 'Mensagem fora da janela de atendimento'
            : 'Formato encaminhado para a equipe'
        if (
          event.kind === 'unsupported' &&
          now - value.at < 24 * 3600000 &&
          c.mode === 'waiting' &&
          ws.settings.auto
        ) {
          queue(
            ws,
            {
              key: `unsupported:${value.id}`,
              phone: c.phone,
              text: 'Recebi sua mensagem. A equipe vai continuar por aqui.',
              due: now,
              kind: 'assistant',
            },
            false,
            now,
          )
        }
      } else receive(ws, value, false, suggestion, now)
      return true
    })
  }

  async function outbound(org: Org) {
    if (env.META_ENABLE_SEND !== 'true' || !token || !version) return
    const now = Date.now()
    const { value: claim } = await store.update(org.id, (state) => {
      let updated = false
      for (const item of state.outbox) {
        if (item.status === 'sending' && (item.claimedAt ?? 0) < now - 120000) {
          item.status = 'unknown'
          item.failure = 'Envio interrompido antes da confirmação.'
          updated = true
        }
      }
      const hourly = state.outbox.filter((o) => (o.claimedAt ?? 0) >= now - 3600000).length
      if (hourly >= sends) return updated ? { item: null } : undefined
      const hour = Number(formatInTimeZone(now, zone, 'HH'))
      const next = state.outbox
        .filter(
          (o) =>
            o.status === 'pending' &&
            o.due <= now &&
            (o.kind !== 'notification' || (hour >= 8 && hour < 20)),
        )
        .sort(
          (a, b) =>
            Number(a.kind === 'notification') - Number(b.kind === 'notification') || a.due - b.due,
        )[0]
      if (!next) return updated ? { item: null } : undefined
      const conversation = state.conversations.find((c) => c.phone === next.phone)
      const tutor = state.tutors.find((t) => t.phone === next.phone)
      const allowed =
        next.kind === 'assistant'
          ? state.settings.auto && ['auto', 'waiting'].includes(conversation?.mode ?? '')
          : next.kind === 'staff'
            ? conversation?.mode === 'human'
            : state.settings.notifications &&
              (next.event === 'marketing' ? tutor?.marketing : tutor?.notifications)
      if (
        !allowed ||
        (next.kind === 'notification' &&
          next.event?.startsWith('lembrete') &&
          next.due < now - 3600000)
      ) {
        next.status = 'skipped'
        next.failure = 'Envio indisponível pela regra, preferência ou prazo.'
        return { item: null }
      }
      const body = buildMessage(next, conversation, templates, now)
      if (!body) {
        next.status = 'failed'
        next.failure = 'Janela de 24 horas encerrada e modelo aprovado ausente.'
        return { item: null }
      }
      next.status = 'sending'
      next.claimedAt = now
      next.attempts++
      return { item: { id: next.id, body } }
    })
    if (!claim?.item) return
    const { id, body } = claim.item
    const result = await sendMeta(body, { number: org.meta_phone_id, version, token })
    await store.update(org.id, (state) => {
      const item = state.outbox.find((o) => o.id === id)
      if (!item || item.status !== 'sending') return undefined
      const status: Outgoing['status'] =
        result.kind === 'accepted'
          ? 'sent'
          : result.kind === 'retry' && item.attempts < 4
            ? 'pending'
            : result.kind === 'unknown'
              ? 'unknown'
              : 'failed'
      item.status = status
      if (result.kind === 'accepted') item.metaId = result.id
      else item.failure = result.error
      if (status === 'pending') item.due = Date.now() + 10000 * 2 ** item.attempts
      else {
        append(
          lookupConversation(state, item.phone),
          item.kind,
          item.text,
          Date.now(),
          item.id,
          status,
        )
        log(state, `meta_${status}`, Date.now(), 'worker', item.id)
      }
      return true
    })
  }

  const maintained = new Map<string, string>()
  let busy = false
  return async function tick() {
    if (busy) return
    busy = true
    try {
      const { data, error } = await store.client
        .from('petflow_organizations')
        .select('id,meta_phone_id')
        .not('meta_phone_id', 'is', null)
      if (error) throw error
      for (const org of data as Org[]) {
        const day = today()
        if (maintained.get(org.id) !== day) {
          await store.update(org.id, (ws) => maintenance(ws, Date.now(), false))
          maintained.set(org.id, day)
        }
        const claim = await store.client.rpc('petflow_claim_inbound', { p_org: org.id })
        if (claim.error) throw claim.error
        const event = claim.data?.[0] as Event | undefined
        if (event) {
          let patch: Record<string, unknown>
          try {
            await inbound(org, event)
            patch = { state: 'processed', payload: {}, error_code: null, lease_until: null }
          } catch (error) {
            const retry = event.attempts < 5
            patch = {
              state: retry ? 'pending' : 'failed',
              ready_at: new Date(Date.now() + 2000 * 2 ** event.attempts).toISOString(),
              error_code:
                error instanceof Error && error.message === 'status_pending_id'
                  ? 'meta_id_unavailable'
                  : 'processing_failed',
              lease_until: null,
              ...(!retry ? { payload: {} } : {}),
            }
          }
          const commit = await store.client
            .from('petflow_webhook_events')
            .update(patch)
            .eq('organization_id', org.id)
            .eq('event_key', event.event_key)
            .eq('attempts', event.attempts)
          if (commit.error) throw commit.error
        }
        await outbound(org)
      }
    } finally {
      busy = false
    }
  }
}
