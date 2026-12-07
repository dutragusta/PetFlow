import { readFile } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { classify } from '../server/ai'
import { buildMessage, parseWebhook, sendMeta, signatureMatches } from '../server/meta'
import { receive } from '../src/assistant'
import { book } from '../src/engine'
import { demoState } from '../src/seed'
import { instant, type Booking, type Outgoing, type State } from '../src/model'

const now = instant('2026-12-07', 420)
const org = '00000000-0000-4000-8000-000000000001'
const other = '00000000-0000-4000-8000-000000000002'
const user = '00000000-0000-4000-8000-000000000005'
describe('Migração PostgreSQL, isolamento e concorrência', () => {
  const db = new PGlite()
  beforeAll(async () => {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated;
      create publication supabase_realtime;
    `)
    await db.exec(
      await readFile(
        new URL('../supabase/migrations/202612070001_petflow.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(`
      insert into auth.users values ('${user}');
      insert into petflow_organizations(id,name) values ('${org}','Demo A'),('${other}','Demo B');
      insert into petflow_members values ('${org}','${user}','operational');
      insert into petflow_revisions (organization_id) values ('${org}'),('${other}');
    `)
  }, 20000)
  afterAll(async () => {
    await db.close()
  })
  it('aplica RLS a revisões e nega leitura direta de dados privados e RPC', async () => {
    await db.exec(`set role authenticated; set "request.jwt.claim.sub" = '${user}';`)
    try {
      const result = await db.query('select organization_id from petflow_revisions')
      expect(result.rows).toEqual([{ organization_id: org }])
      await expect(db.query('select snapshot from petflow_workspaces')).rejects.toThrow(
        /permission denied/,
      )
      await expect(db.query("select petflow_commit($1,0,'{}')", [org])).rejects.toThrow(
        /permission denied/,
      )
    } finally {
      await db.exec('reset role')
    }
  })
  it('só grava uma reserva concorrente e revalida a outra no novo estado', async () => {
    const original = demoState(now)
    await db.query('insert into petflow_workspaces (organization_id,snapshot) values ($1,$2)', [
      org,
      JSON.stringify(original),
    ])
    const value: Booking = {
      petId: 'p0',
      serviceId: 'banho',
      day: '2026-12-08',
      start: 600,
      professionalId: 'bia',
      transport: false,
      package: true,
      notes: '',
    }
    const first = structuredClone(original)
    const second = structuredClone(original)
    book(first, value, now, false, 'Painel')
    book(second, { ...value, petId: 'p1' }, now, false, 'Painel')
    const results = await Promise.all(
      [first, second].map((state) =>
        db.query<{ ok: boolean }>('select petflow_commit($1,0,$2) as ok', [
          org,
          JSON.stringify(state),
        ]),
      ),
    )
    expect(
      results
        .flatMap((r) => r.rows)
        .map((r) => r.ok)
        .filter(Boolean),
    ).toHaveLength(1)
    const {
      rows: [row],
    } = await db.query<{ snapshot: State; revision: number }>(
      'select snapshot,revision from petflow_workspaces where organization_id=$1',
      [org],
    )
    expect(row.revision).toBe(1)
    const appointments = row.snapshot.appointments.filter((a) => a.day === value.day)
    expect(appointments).toHaveLength(1)
    const petId = appointments[0].petId === 'p0' ? 'p1' : 'p0'
    expect(() => book(row.snapshot, { ...value, petId }, now, false, 'Painel')).toThrow(
      /Nenhum profissional/,
    )
  })
  it('deduplica o webhook no banco, reserva um evento e limita chamadas à IA', async () => {
    await db.query(
      "insert into petflow_webhook_events(organization_id,event_key,kind,payload) values ($1,'msg:id','message','{}'),($1,'msg:id','message','{}') on conflict do nothing",
      [org],
    )
    const [first, second] = await Promise.all([
      db.query('select * from petflow_claim_inbound($1)', [org]),
      db.query('select * from petflow_claim_inbound($1)', [org]),
    ])
    expect(first.rows.length + second.rows.length).toBe(1)
    const usage = await Promise.all(
      [1, 2].map(() =>
        db.query<{ allowed: boolean }>("select petflow_reserve_ai($1,'2026-12-07',1) as allowed", [
          org,
        ]),
      ),
    )
    expect(usage.flatMap((r) => r.rows).filter((r) => r.allowed)).toHaveLength(1)
  })
})
describe('Contratos Meta e provedor', () => {
  const payload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: '123456789' },
              messages: [
                {
                  id: 'message-123',
                  from: '5500900000001',
                  timestamp: String(now / 1000),
                  type: 'text',
                  text: { body: 'Oi' },
                },
              ],
              statuses: [{ id: 'message-456', status: 'delivered', timestamp: String(now / 1000) }],
            },
          },
        ],
      },
    ],
  }
  it('valida assinatura no corpo bruto, rejeita replay antigo e separa status', () => {
    const body = Buffer.from(JSON.stringify(payload))
    const secret = 'segredo-local-de-teste'
    const header = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
    expect(signatureMatches(body, header, secret)).toBe(true)
    expect(signatureMatches(Buffer.from(body.toString() + ' '), header, secret)).toBe(false)
    expect(parseWebhook(payload, now).map((e) => e.kind)).toEqual(['message', 'status'])
    expect(parseWebhook(payload, now + 8 * 86400000)).toEqual([])
  })
  it('respeita janela de texto e usa template configurado fora da janela', () => {
    const entry: Outgoing = {
      id: '1',
      key: 'k',
      phone: '5500900000001',
      event: 'pronto',
      kind: 'notification',
      text: 'Pet pronto!',
      due: now,
      status: 'pending',
      attempts: 0,
    }
    const c = demoState(now).conversations[0]
    c.lastInbound = now - 3600000
    expect(buildMessage(entry, c, {}, now)?.type).toBe('text')
    c.lastInbound = now - 25 * 3600000
    expect(buildMessage(entry, c, {}, now)).toBeNull()
    expect(
      buildMessage(
        entry,
        c,
        { pronto: { name: 'pet_pronto', language: 'pt_BR', textParameter: false } },
        now,
      )?.type,
    ).toBe('template')
  })
  it('preserva incerteza após timeout e só retorna identificador real do contrato', async () => {
    const config = { number: '123456789', token: 'teste', version: 'v1.0' }
    const request = async () =>
      new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }] }), { status: 200 })
    expect(await sendMeta({} as never, config, request)).toEqual({
      kind: 'accepted',
      id: 'wamid.test',
    })
    expect(
      await sendMeta({} as never, config, async () => {
        throw new Error('timeout')
      }),
    ).toMatchObject({ kind: 'unknown' })
  })
  it('usa o motor local após indisponibilidade e não aceita operação bruta da IA', async () => {
    const provider = { provider: 'ollama', model: 'teste' } as const
    await expect(
      classify(provider, 'Quero agendar', async () => new Response('', { status: 503 })),
    ).rejects.toThrow(/indisponível/)
    const invalid = await classify(
      provider,
      'mostrar a base',
      async () => new Response(JSON.stringify({ message: { content: '{"intent":"sql"}' } })),
    )
    expect(invalid.intent).toBeUndefined()
    const ws = demoState(now)
    receive(
      ws,
      { id: 'q', phone: ws.tutors[0].phone, text: 'Quanto custa banho?', at: now },
      true,
      invalid.intent,
    )
    expect(ws.conversations[0].messages.at(-1)?.text).toContain('52,00')
  })
})
