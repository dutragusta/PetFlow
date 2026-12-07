import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { phoneNumber, type Conversation, type Outgoing } from '../src/model'

export function secureEqual(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}
export function signatureMatches(raw: Buffer, supplied: string, secret: string) {
  return (
    /^sha256=[0-9a-f]{64}$/.test(supplied) &&
    secureEqual(supplied, `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`)
  )
}
const changeSchema = z.object({
  field: z.literal('messages'),
  value: z.object({
    metadata: z.object({ phone_number_id: z.string().regex(/^\d{5,30}$/) }),
    messages: z.array(z.unknown()).optional(),
    statuses: z.array(z.unknown()).optional(),
  }),
})
const webhookSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(z.object({ changes: z.array(z.unknown()) })),
})
const messageSchema = z.object({
  id: z.string().min(1).max(200),
  from: z.string().regex(/^\d{10,15}$/),
  timestamp: z.string().regex(/^\d{9,12}$/),
  type: z.string().max(50),
  text: z.object({ body: z.string().min(1) }).optional(),
})
const statusSchema = z.object({
  id: z.string().min(1).max(200),
  status: z.enum(['sent', 'delivered', 'read', 'failed']),
  timestamp: z.string().regex(/^\d{9,12}$/),
  errors: z.array(z.object({ code: z.number().int() })).optional(),
})
export type MetaEvent = { key: string; number: string } & (
  | {
      kind: 'message' | 'unsupported'
      payload: { id: string; phone: string; text: string; at: number }
    }
  | {
      kind: 'status'
      payload: { id: string; status: 'sent' | 'delivered' | 'read' | 'failed'; code?: number }
    }
)
export function parseWebhook(body: unknown, now: number) {
  const root = webhookSchema.safeParse(body)
  if (!root.success) return []
  const events: MetaEvent[] = []
  for (const entry of root.data.entry)
    for (const raw of entry.changes) {
      const change = changeSchema.safeParse(raw)
      if (!change.success) continue
      const val = change.data.value
      const number = val.metadata.phone_number_id
      for (const row of val.messages ?? []) {
        const msg = messageSchema.safeParse(row)
        if (!msg.success) continue
        const { id, from, timestamp, type, text } = msg.data
        const at = Number(timestamp) * 1000
        if (at < now - 7 * 86400000 || at > now + 5 * 60000) continue
        const supported = type === 'text' && !!text?.body.trim() && text.body.length <= 1500
        events.push({
          key: `msg:${id}`,
          number,
          kind: supported ? 'message' : 'unsupported',
          payload: {
            id,
            phone: phoneNumber(from),
            text: supported ? text!.body : '[Mensagem encaminhada para a equipe]',
            at,
          },
        })
      }
      for (const row of val.statuses ?? []) {
        const st = statusSchema.safeParse(row)
        if (!st.success) continue
        const { id, status, timestamp, errors } = st.data
        const at = Number(timestamp) * 1000
        if (at < now - 7 * 86400000 || at > now + 5 * 60000) continue
        events.push({
          key: `status:${id}:${status}`,
          number,
          kind: 'status',
          payload: { id, status, code: errors?.[0]?.code },
        })
      }
    }
  return events
}
export type Templates = Record<string, { name: string; language: string; textParameter: boolean }>
export const templatesInput = z.record(
  z.string(),
  z.object({
    name: z.string().regex(/^[a-z0-9_]+$/),
    language: z
      .string()
      .regex(/^[a-z]{2}(?:_[A-Z]{2})?$/)
      .default('pt_BR'),
    textParameter: z.boolean().default(false),
  }),
)
export function buildMessage(
  entry: Outgoing,
  conversation: Conversation | undefined,
  templates: Templates,
  now: number,
) {
  const common = { messaging_product: 'whatsapp', recipient_type: 'individual', to: entry.phone }
  if (
    conversation?.lastInbound &&
    now - conversation.lastInbound < 24 * 3600000 &&
    entry.event !== 'marketing'
  ) {
    return { ...common, type: 'text', text: { body: entry.text, preview_url: false } }
  }
  const approved = entry.event ? templates[entry.event] : undefined
  if (!approved) return null
  const components = approved.textParameter
    ? [{ type: 'body', parameters: [{ type: 'text', text: entry.text }] }]
    : []
  return {
    ...common,
    type: 'template',
    template: { name: approved.name, language: { code: approved.language }, components },
  }
}
export type DeliveryResult =
  { kind: 'accepted'; id: string } | { kind: 'retry' | 'failed' | 'unknown'; error: string }
export async function sendMeta(
  data: ReturnType<typeof buildMessage> & object,
  config: { number: string; token: string; version: string },
  request = fetch,
): Promise<DeliveryResult> {
  try {
    const response = await request(
      `https://graph.facebook.com/${config.version}/${config.number}/messages`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(10000),
      },
    )
    if (response.status === 429) return { kind: 'retry', error: 'Limite temporário da Meta.' }
    if (response.status >= 500)
      return { kind: 'unknown', error: `Resultado incerto da Meta (HTTP ${response.status}).` }
    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      const code = typeof payload?.error?.code === 'number' ? ` · código ${payload.error.code}` : ''
      return { kind: 'failed', error: `Meta recusou o envio (HTTP ${response.status}${code}).` }
    }
    const id = payload?.messages?.[0]?.id
    return typeof id === 'string' && id.length
      ? { kind: 'accepted', id }
      : { kind: 'unknown', error: 'A Meta não retornou o identificador do envio.' }
  } catch {
    return { kind: 'unknown', error: 'A resposta da Meta não chegou. Verifique antes de reenviar.' }
  }
}
