import { useState } from 'react'
import { CalendarDays, CircleAlert, MessageCircle, Send, TrendingUp } from 'lucide-react'
import { useData } from './data'
import { campaignRecipients } from './engine'
import { today, localDay, type Campaign } from './model'
import { Badge, Button, Empty, FormAction, Modal, PageTitle, number, value } from './components/ui'

const segments: Record<Campaign['kind'], string> = {
  inactive: 'Clientes inativos',
  expired: 'Pacote vencido',
  unbooked: 'Sem próxima reserva',
  cancellations: 'Cancelamentos recentes',
}
export function Insights() {
  const { state, demo, role, send } = useData()
  const [modal, setModal] = useState<'create' | Campaign>()
  const [kind, setKind] = useState<Campaign['kind']>('inactive')
  const [days, setDays] = useState(30)
  const since = localDay(today(), -29)
  const counter = (action: string) =>
    state.audit.filter((a) => a.action === action && today(a.at) >= since).length
  const measures = [
    {
      icon: CalendarDays,
      name: 'Reservas automáticas registradas',
      value: counter('criar_agendamento'),
    },
    {
      icon: MessageCircle,
      name: 'Conversas aguardando a equipe',
      value: state.conversations.filter((c) => c.mode === 'waiting').length,
    },
    {
      icon: CircleAlert,
      name: 'Envios com falha ou incertos',
      value: state.outbox.filter(
        (o) => ['failed', 'unknown'].includes(o.status) && today(o.due) >= since,
      ).length,
    },
    {
      icon: TrendingUp,
      name: 'Cancelamentos automatizados',
      value: counter('cancelar_atendimento'),
    },
  ]
  const recipients = campaignRecipients(state, { kind, days }, Date.now())
  return (
    <>
      <PageTitle
        title="Indicadores e retorno"
        description={
          demo
            ? 'Os indicadores abaixo usam registros da demonstração.'
            : 'Acompanhe os registros da automação e revise campanhas de retorno.'
        }
      />
      <div className="record-grid">
        {measures.map(({ icon: Icon, name, value }) => (
          <section key={name} className="surface record-card">
            <span className="stat-icon mint">
              <Icon size={20} />
            </span>
            <h2>{value}</h2>
            <p>{name}</p>
          </section>
        ))}
      </div>
      <p className="inline-empty">
        Período de 30 dias para reservas, cancelamentos e falhas. A fila humana mostra o total
        atual.
      </p>
      <section className="surface list-area">
        <div className="section-head">
          <div>
            <h2>Campanhas de retorno</h2>
            <p>Revise os contatos com consentimento antes de aprovar.</p>
          </div>
          {role === 'admin' && (
            <Button variant="primary" onClick={() => setModal('create')}>
              Criar campanha
            </Button>
          )}
        </div>
        {state.campaigns?.length ? (
          state.campaigns.map((c) => (
            <button className="menu-row" key={c.id} onClick={() => setModal(c)}>
              <span>
                <strong>{c.name}</strong>
                <small>
                  {segments[c.kind]} · {c.recipients.length} contatos revisados
                </small>
              </span>
              <Badge tone={c.approvedAt ? 'mint' : 'sand'}>
                {c.approvedAt ? 'Aprovada' : 'Aguardando revisão'}
              </Badge>
            </button>
          ))
        ) : (
          <Empty icon={Send} title="Nenhuma campanha criada" />
        )}
      </section>
      {modal === 'create' && (
        <Modal title="Preparar campanha" onClose={() => setModal(undefined)}>
          <FormAction
            submit="Salvar para revisão"
            onSubmit={async (f) => {
              if (
                await send(
                  {
                    type: 'campaign',
                    value: {
                      name: value(f, 'name'),
                      kind,
                      days: number(f, 'days'),
                      text: value(f, 'text'),
                    },
                  },
                  'Campanha preparada para revisão.',
                )
              )
                setModal(undefined)
            }}
          >
            <label>
              Nome
              <input name="name" required maxLength={160} />
            </label>
            <label>
              Público
              <select value={kind} onChange={(e) => setKind(e.target.value as Campaign['kind'])}>
                {Object.entries(segments).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Período em dias
              <input
                name="days"
                type="number"
                min={1}
                max={365}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                required
              />
            </label>
            <label>
              Mensagem
              <textarea name="text" maxLength={500} required rows={3} />
            </label>
            <p className="soft-panel">
              {recipients.length} contatos atendem aos critérios e autorizaram promoções.
            </p>
          </FormAction>
        </Modal>
      )}
      {modal && modal !== 'create' && (
        <Modal
          title={modal.name}
          onClose={() => setModal(undefined)}
          description={segments[modal.kind]}
        >
          <div className="stack">
            <p className="soft-panel">{modal.text}</p>
            <h3>Contatos selecionados</h3>
            {state.tutors
              .filter((t) => modal.recipients.includes(t.id))
              .map((t) => (
                <p key={t.id}>
                  {t.name} {!t.marketing && <Badge tone="rose">Consentimento revogado</Badge>}
                </p>
              ))}
            {role === 'admin' && !modal.approvedAt && (
              <Button
                variant="primary"
                onClick={async () => {
                  if (
                    await send(
                      { type: 'approveCampaign', id: modal.id },
                      demo ? 'Campanha simulada.' : 'Campanha aprovada para envio.',
                    )
                  )
                    setModal(undefined)
                }}
              >
                {demo ? 'Aprovar simulação' : 'Aprovar envio'}
              </Button>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
