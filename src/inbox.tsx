import { useEffect, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronRight,
  FlaskConical,
  MessageCircle,
  NotebookPen,
  PawPrint,
  Plus,
  Search,
  Send,
  UserRound,
} from 'lucide-react'
import { useData } from './data'
import {
  active,
  clock,
  dateLabel,
  labels,
  normalize,
  phoneNumber,
  today,
  type Conversation,
  type Message,
} from './model'
import { packageBalance } from './engine'
import { Badge, Button, Empty, FormAction, Modal, PageTitle, value } from './components/ui'
import { BookingForm } from './schedule'

const detailTone = { auto: 'mint', waiting: 'sand', human: 'lavender', closed: 'neutral' }
const sideLabel = {
  client: 'Cliente',
  assistant: 'Assistente virtual',
  staff: 'Equipe',
  note: 'Nota interna',
  notification: 'Notificação',
}
const deliveryLabel: Record<string, string> = {
  sent: 'Enviado',
  delivered: 'Entregue',
  read: 'Lido',
  failed: 'Falha',
  unknown: 'Resultado incerto',
  skipped: 'Não enviado',
  simulated: 'Simulado',
}
const contactInitials = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
function timeOf(at: number) {
  return new Date(at).toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  })
}
function Thread({ messages, demo }: { messages: Message[]; demo: boolean }) {
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (area.current) area.current.scrollTop = area.current.scrollHeight
  }, [messages.length])
  return (
    <div className="thread" ref={area} role="log" aria-label="Mensagens">
      {!messages.length && <Empty icon={MessageCircle} title="Nenhuma mensagem ainda" />}
      {messages.map((m) => (
        <div key={m.id} className={`bubble ${m.side}`}>
          <strong>{sideLabel[m.side]}</strong>
          <p>{m.text}</p>
          <small>
            {timeOf(m.at)}
            {m.delivery && (demo || m.delivery !== 'simulated')
              ? ` · ${deliveryLabel[m.delivery] ?? m.delivery}`
              : ''}
          </small>
        </div>
      ))}
    </div>
  )
}
function Compose({
  label,
  placeholder,
  onSend,
  note = false,
  initial = '',
}: {
  label: string
  placeholder: string
  onSend: (text: string) => Promise<boolean>
  note?: boolean
  initial?: string
}) {
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="compose"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy || !text.trim()) return
        setBusy(true)
        try {
          if (await onSend(text.trim())) setText('')
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="sr-only" htmlFor={note ? 'note' : 'message'}>
        {label}
      </label>
      <input
        name="message"
        id={note ? 'note' : 'message'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        maxLength={1500}
        required
      />
      <Button
        variant="primary"
        type="submit"
        size="icon"
        disabled={busy || !text.trim()}
        aria-label={note ? 'Salvar nota' : 'Enviar mensagem'}
      >
        {note ? <NotebookPen size={19} /> : <Send size={19} />}
      </Button>
    </form>
  )
}
export function Inbox() {
  const { state, demo, send } = useData()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [sim, setSim] = useState(params.get('simular') === '1')
  const [tab, setTab] = useState(params.get('fila') ?? 'all')
  const [panel, setPanel] = useState<'booking' | 'context' | 'assign' | null>(null)
  const [note, setNote] = useState(false)
  const [quick, setQuick] = useState('')
  const selected = params.get('contato') ?? ''
  const c = state.conversations.find((row) => row.phone === selected)
  const tutor = state.tutors.find((t) => t.phone === selected)
  const pets = state.pets.filter((p) => p.tutorId === tutor?.id)
  const activeAppointments = state.appointments.filter(
    (a) => active(a) && pets.some((p) => p.id === a.petId) && a.day >= today(),
  )
  const activePackages = state.packages.filter(
    (p) => p.until >= today() && pets.some((pet) => p.petId === pet.id),
  )
  const displayName = (entry: Conversation) =>
    state.tutors.find((t) => t.phone === entry.phone)?.name ?? 'Novo contato'
  const rows = state.conversations
    .filter(
      (c) =>
        (tab === 'all' || tab === c.mode) &&
        normalize(displayName(c) + c.phone).includes(normalize(search)),
    )
    .sort((a, b) => (b.messages.at(-1)?.at ?? 0) - (a.messages.at(-1)?.at ?? 0))
  const select = (phone: string) => {
    setParams(phone ? { contato: phone } : {})
    setNote(false)
    setQuick('')
    if (state.conversations.some((c) => c.phone === phone && c.unread))
      void send({ type: 'read', phone })
  }
  return (
    <>
      <PageTitle
        title="WhatsApp"
        description={
          demo
            ? 'Caixa de entrada da equipe. As conversas deste ambiente são simuladas.'
            : 'Acompanhe a recepção virtual e responda aos clientes.'
        }
      >
        {demo && (
          <Button variant="primary" onClick={() => setSim(true)}>
            <FlaskConical size={19} /> Simulador de WhatsApp
          </Button>
        )}
      </PageTitle>
      <div className={`surface inbox-shell ${selected ? 'has-thread' : ''}`}>
        <aside className="inbox-list">
          <div className="inbox-tools">
            <label className="search">
              <Search size={18} />
              <span className="sr-only">Buscar conversas</span>
              <input
                placeholder="Buscar conversas"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label>
              <span className="sr-only">Fila de conversas</span>
              <select value={tab} onChange={(e) => setTab(e.target.value)}>
                <option value="all">Todas as conversas</option>
                {Object.entries(labels).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {rows.length ? (
            rows.map((row) => (
              <button
                key={row.id}
                onClick={() => select(row.phone)}
                aria-pressed={row.phone === selected}
                className="conversation"
              >
                <span className={`avatar ${detailTone[row.mode]}`}>
                  {contactInitials(displayName(row))}
                </span>
                <span className="conversation-body">
                  <strong>{displayName(row)}</strong>
                  <small>{row.messages.at(-1)?.text ?? labels[row.mode]}</small>
                </span>
                <span className="conversation-meta">
                  <small>{row.messages.at(-1) ? timeOf(row.messages.at(-1)!.at) : ''}</small>
                  {row.unread ? <i>{row.unread}</i> : null}
                </span>
              </button>
            ))
          ) : (
            <Empty icon={MessageCircle} title="Nenhuma conversa encontrada" />
          )}
        </aside>
        <section className="inbox-main">
          {!selected ? (
            <Empty
              icon={MessageCircle}
              title="Selecione uma conversa"
              description="Veja o histórico, assuma o atendimento ou consulte os dados do tutor."
            />
          ) : (
            <>
              <header className="thread-head">
                <Button
                  className="mobile-back"
                  size="icon"
                  variant="ghost"
                  aria-label="Voltar às conversas"
                  onClick={() => select('')}
                >
                  <ArrowLeft size={21} />
                </Button>
                <span className="avatar aqua">
                  {contactInitials(tutor?.name ?? 'Novo contato')}
                </span>
                <div>
                  <strong>{tutor?.name ?? selected}</strong>
                  <small>
                    {c?.assignee
                      ? state.professionals.find((p) => p.id === c.assignee)?.name
                      : pets.map((p) => p.name).join(' · ')}
                  </small>
                </div>
                <Badge tone={detailTone[c?.mode ?? 'auto']}>{labels[c?.mode ?? 'auto']}</Badge>
              </header>
              <div className="thread-actions">
                {c?.mode !== 'human' && (
                  <Button size="small" onClick={() => setPanel('assign')}>
                    <UserRound size={17} /> Assumir conversa
                  </Button>
                )}
                {c?.mode === 'human' && (
                  <Button size="small" onClick={() => setPanel('assign')}>
                    Atribuir
                  </Button>
                )}
                {c?.mode !== 'auto' && (
                  <Button
                    size="small"
                    onClick={() =>
                      void send(
                        { type: 'inbox', phone: selected, mode: 'auto' },
                        'Automação reativada.',
                      )
                    }
                  >
                    <Bot size={17} /> Reativar automação
                  </Button>
                )}
                {c?.mode !== 'closed' && (
                  <Button
                    size="small"
                    onClick={() =>
                      void send(
                        { type: 'inbox', phone: selected, mode: 'closed' },
                        'Conversa encerrada.',
                      )
                    }
                  >
                    <Check size={17} /> Encerrar
                  </Button>
                )}
                <Button size="small" onClick={() => setPanel('context')}>
                  Dados do tutor
                </Button>
                {pets.length > 0 && (
                  <Button size="small" onClick={() => setPanel('booking')}>
                    <Plus size={17} /> Agendar
                  </Button>
                )}
              </div>
              <Thread messages={c?.messages ?? []} demo={demo} />
              <div className="compose-box">
                {c?.mode === 'human' && !note && (
                  <div className="quick-replies">
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() =>
                        setQuick('Olá! Sou da equipe e vou continuar seu atendimento por aqui.')
                      }
                    >
                      Saudação
                    </Button>
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() =>
                        setQuick(
                          'Vou verificar a informação para você. Assim que confirmar, aviso por aqui.',
                        )
                      }
                    >
                      Vou verificar
                    </Button>
                  </div>
                )}
                {note || c?.mode === 'human' ? (
                  <Compose
                    key={`${selected}:${note}:${quick}`}
                    label={note ? 'Nota interna' : 'Resposta da equipe'}
                    placeholder={note ? 'Escrever nota interna…' : 'Escrever resposta…'}
                    initial={note ? '' : quick}
                    note={note}
                    onSend={(text) =>
                      send(
                        { type: 'reply', phone: selected, text, note },
                        note ? 'Nota salva.' : undefined,
                      )
                    }
                  />
                ) : (
                  <p className="inline-empty">Assuma a conversa para enviar uma resposta manual.</p>
                )}
                <Button size="small" variant="ghost" onClick={() => setNote((v) => !v)}>
                  <NotebookPen size={16} />{' '}
                  {note ? 'Voltar para respostas' : 'Adicionar nota interna'}
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
      {sim && demo && (
        <Simulator
          onClose={() => setSim(false)}
          onSelect={(phone) => {
            select(phone)
            setSim(false)
          }}
        />
      )}
      {panel === 'booking' && (
        <BookingForm
          petId={pets.length === 1 ? pets[0].id : undefined}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'assign' && (
        <Modal
          title="Assumir conversa"
          description="O assistente será pausado neste atendimento."
          onClose={() => setPanel(null)}
        >
          <FormAction
            submit="Assumir e pausar assistente"
            onSubmit={async (f) => {
              if (
                await send(
                  {
                    type: 'inbox',
                    phone: selected,
                    mode: 'human',
                    professionalId: value(f, 'staff') || undefined,
                  },
                  'Conversa assumida.',
                )
              )
                setPanel(null)
            }}
          >
            <label>
              Profissional
              <select name="staff" defaultValue={c?.assignee ?? ''}>
                <option value="">Equipe</option>
                {state.professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </FormAction>
        </Modal>
      )}
      {panel === 'context' && (
        <Modal
          title={tutor?.name ?? 'Novo contato'}
          onClose={() => setPanel(null)}
          description={selected}
        >
          <div className="stack">
            <section>
              <h3>Pets</h3>
              {pets.map((p) => (
                <p key={p.id}>
                  {p.name} · {p.breed} · {p.size}
                </p>
              ))}
            </section>
            <section>
              <h3>Próximos atendimentos</h3>
              {activeAppointments.length ? (
                activeAppointments.map((a) => (
                  <p key={a.id}>
                    {dateLabel(a.day, 'dd/MM')} · {clock(a.start)} ·{' '}
                    {pets.find((p) => p.id === a.petId)?.name}
                  </p>
                ))
              ) : (
                <p>Sem atendimentos futuros.</p>
              )}
            </section>
            <section>
              <h3>Pacotes em vigor</h3>
              {activePackages.length ? (
                activePackages.map((p) => (
                  <p key={p.id}>
                    {p.name} · {packageBalance(state, p).available} disponíveis
                  </p>
                ))
              ) : (
                <p>Sem pacotes vigentes.</p>
              )}
            </section>
            {c?.reason && <p className="soft-panel">{c.reason}</p>}
            {tutor && (
              <Link
                className="btn"
                to={`/tutores?contato=${selected}`}
                onClick={() => setPanel(null)}
              >
                <PawPrint size={18} /> Abrir cadastro e histórico <ChevronRight size={17} />
              </Link>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
function Simulator({
  onClose,
  onSelect,
}: {
  onClose: () => void
  onSelect: (phone: string) => void
}) {
  const { state, simulate } = useData()
  const [contact, setContact] = useState(state.tutors[0]?.phone ?? 'new')
  const [extra, setExtra] = useState('')
  const [template, setTemplate] = useState({ text: '', id: 0 })
  const phone = contact === 'new' ? phoneNumber(extra || '5500900009999') : contact
  const conversation = state.conversations.find((c) => c.phone === phone)
  const send = (text: string) => simulate(phone, text)
  return (
    <Modal
      title="Simulador de WhatsApp"
      description="Envie mensagens como cliente. Os efeitos ficam na agenda e no histórico da demonstração."
      onClose={onClose}
    >
      <div className="simulator">
        <label>
          Cliente fictício
          <select
            value={contact}
            onChange={(e) => {
              setContact(e.target.value)
              setTemplate({ text: '', id: 0 })
            }}
          >
            {state.tutors.map((t) => (
              <option key={t.id} value={t.phone}>
                {t.name}
              </option>
            ))}
            <option value="new">Novo cliente</option>
          </select>
        </label>
        {contact === 'new' && (
          <label>
            Número fictício
            <input
              type="tel"
              inputMode="tel"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="5500900009999"
              maxLength={22}
            />
          </label>
        )}
        {conversation && ['human', 'waiting'].includes(conversation.mode) && (
          <p className="soft-panel">
            A automação está pausada nesta conversa. Reative pela caixa de entrada para testar o
            assistente.
          </p>
        )}
        <Thread messages={conversation?.messages ?? []} demo />
        <div className="quick-replies">
          {['Tem horário amanhã?', 'Quanto custa banho?', 'Quero falar com alguém'].map((text) => (
            <Button
              size="small"
              key={text}
              onClick={() => setTemplate({ text, id: template.id + 1 })}
            >
              {text}
            </Button>
          ))}
        </div>
        <Compose
          key={`${phone}:${template.id}`}
          label="Mensagem do cliente"
          placeholder="Escreva como cliente…"
          initial={template.text}
          onSend={send}
        />
        {conversation && (
          <Button onClick={() => onSelect(phone)}>
            <MessageCircle size={17} /> Ver na caixa de entrada
          </Button>
        )}
      </div>
    </Modal>
  )
}
