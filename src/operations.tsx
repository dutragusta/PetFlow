import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bot,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Download,
  MapPin,
  MessageCircle,
  Package,
  PawPrint,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Truck,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useData } from './data'
import { AppointmentDetails } from './schedule'
import { paid, packageBalance } from './engine'
import {
  active,
  clock,
  dateLabel,
  deliverySteps,
  localDay,
  mapsLink,
  methods,
  money,
  normalize,
  pickupSteps,
  sizes,
  today,
  zone,
  type BathPackage,
  type Pet,
  type Professional,
  type Service,
  type Tutor,
} from './model'
import {
  Badge,
  Button,
  Empty,
  FormAction,
  Modal,
  PageTitle,
  checked,
  number,
  toMinutes,
  value,
} from './components/ui'

const timeDisplay = (at: number) => new Date(at).toLocaleString('pt-BR', { timeZone: zone })
const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const cents = (f: FormData, k: string) => Math.round(number(f, k) * 100)
const selectedDays = (f: FormData) => f.getAll('days').map(Number)
function Days({ values }: { values: number[] }) {
  return (
    <fieldset className="slots">
      <legend>Dias de trabalho</legend>
      {days.map((d, i) => (
        <label className="day-toggle" key={d}>
          <input type="checkbox" name="days" value={i} defaultChecked={values.includes(i)} />
          <span>{d}</span>
        </label>
      ))}
    </fieldset>
  )
}
function AccessHint() {
  return (
    <p className="soft-panel">As edições desta seção são reservadas ao perfil administrador.</p>
  )
}
function SearchBox({
  label,
  text,
  onChange,
}: {
  label: string
  text: string
  onChange: (value: string) => void
}) {
  return (
    <label className="search">
      <Search size={19} />
      <span className="sr-only">{label}</span>
      <input value={text} placeholder={label} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
function RecordCard({
  icon: Icon,
  title,
  description,
  badge,
  children,
}: {
  icon: LucideIcon
  title: string
  description: string
  badge?: ReactNode
  children?: ReactNode
}) {
  return (
    <article className="surface record-card">
      <div className="record-head">
        <span className="stat-icon mint">
          <Icon size={21} />
        </span>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {badge}
      </div>
      {children}
    </article>
  )
}
function FieldPair({ children }: { children: ReactNode }) {
  return <div className="form-grid">{children}</div>
}
function MoneyInput({
  name,
  label,
  defaultValue,
}: {
  name: string
  label: string
  defaultValue?: number
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="number"
        min="0"
        step=".01"
        defaultValue={defaultValue === undefined ? undefined : (defaultValue / 100).toFixed(2)}
        required
      />
    </label>
  )
}
export function More({ items }: { items: { path: string; title: string; icon: LucideIcon }[] }) {
  const { demo, logout } = useData()
  return (
    <>
      <PageTitle title="Mais" />
      <div className="surface menu-list">
        {items.map(({ path, title, icon: Icon }) => (
          <Link className="menu-row" to={path} key={path}>
            <Icon size={21} />
            <span>{title}</span>
            <ChevronRight size={18} />
          </Link>
        ))}
        {!demo && <Button onClick={logout}>Sair da conta</Button>}
      </div>
    </>
  )
}

export function Customers() {
  const { state } = useData()
  const [params] = useSearchParams()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Tutor | true>()
  const [detail, setDetail] = useState(
    state.tutors.find((t) => t.phone === params.get('contato'))?.id,
  )
  const [pet, setPet] = useState<Pet | true>()
  const tutor = state.tutors.find((t) => t.id === detail)
  const rows = state.tutors.filter((t) =>
    normalize(
      [t.name, t.phone, ...state.pets.filter((p) => p.tutorId === t.id).map((p) => p.name)].join(
        ' ',
      ),
    ).includes(normalize(search)),
  )
  const linked = state.pets.filter((p) => p.tutorId === tutor?.id)
  const history = state.appointments
    .filter((a) => linked.some((p) => p.id === a.petId))
    .sort((a, b) => b.day.localeCompare(a.day))
  return (
    <>
      <PageTitle
        title="Tutores e pets"
        description="Cadastros, cuidados e histórico de atendimentos."
      >
        <Button variant="primary" onClick={() => setEditing(true)}>
          <Plus size={20} /> Novo tutor
        </Button>
      </PageTitle>
      <div className="surface customer-list">
        <div className="list-tools">
          <SearchBox label="Buscar tutor, pet ou WhatsApp" text={search} onChange={setSearch} />
          <span>{rows.length} tutores</span>
        </div>
        {rows.length ? (
          rows.map((t) => (
            <button key={t.id} className="menu-row" onClick={() => setDetail(t.id)}>
              <span className="avatar aqua">
                {t.name
                  .split(' ')
                  .slice(0, 2)
                  .map((v) => v[0])
                  .join('')}
              </span>
              <span>
                <strong>{t.name}</strong>
                <small>
                  {state.pets
                    .filter((p) => p.tutorId === t.id)
                    .map((p) => p.name)
                    .join(' · ') || 'Sem pets cadastrados'}
                </small>
              </span>
              <ChevronRight size={18} />
            </button>
          ))
        ) : (
          <Empty icon={UsersRound} title="Nenhum tutor encontrado" />
        )}
      </div>
      {editing && (
        <TutorEditor
          entry={editing === true ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {tutor && !editing && !pet && (
        <Modal
          title={tutor.name}
          description={`${tutor.phone} · ${tutor.district || 'Bairro a confirmar'}`}
          onClose={() => setDetail(undefined)}
        >
          <div className="stack">
            <div className="action-wrap">
              <Button onClick={() => setEditing(tutor)}>Editar tutor</Button>
              <Button variant="primary" onClick={() => setPet(true)}>
                <Plus size={18} /> Novo pet
              </Button>
              <Link className="btn" to={`/whatsapp?contato=${tutor.phone}`}>
                Conversas
              </Link>
            </div>
            <p>
              {[
                tutor.address,
                tutor.number,
                tutor.complement,
                tutor.reference,
                tutor.city,
                tutor.postal,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
            {tutor.notes && <p className="soft-panel">{tutor.notes}</p>}
            <section>
              <h3>Pets</h3>
              {linked.map((p) => (
                <button className="menu-row" key={p.id} onClick={() => setPet(p)}>
                  <PawPrint size={19} />
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.breed} · {p.size}
                    </small>
                  </span>
                  <ChevronRight size={18} />
                </button>
              ))}
            </section>
            <section>
              <h3>Atendimentos</h3>
              {history.length ? (
                history.map((a) => (
                  <p key={a.id}>
                    {dateLabel(a.day, 'dd/MM')} ·{' '}
                    {state.services.find((s) => s.id === a.serviceId)?.name} · {a.status} ·{' '}
                    {money(paid(state, a.id))} pagos {a.transport && ' · Leva e Traz'}
                  </p>
                ))
              ) : (
                <p>Sem histórico de atendimento.</p>
              )}
            </section>
            <section>
              <h3>Pacotes</h3>
              {state.packages
                .filter((p) => linked.some((pet) => pet.id === p.petId))
                .map((p) => (
                  <p key={p.id}>
                    {p.name} · {packageBalance(state, p).remaining} créditos
                  </p>
                ))}
            </section>
          </div>
        </Modal>
      )}
      {pet && tutor && (
        <PetEditor
          tutor={tutor}
          entry={pet === true ? undefined : pet}
          onClose={() => setPet(undefined)}
        />
      )}
    </>
  )
}
function TutorEditor({ entry, onClose }: { entry?: Tutor; onClose: () => void }) {
  const { send } = useData()
  return (
    <Modal title={entry ? 'Editar tutor' : 'Novo tutor'} onClose={onClose}>
      <FormAction
        onSubmit={async (f) => {
          if (
            await send(
              {
                type: 'tutor',
                id: entry?.id,
                value: {
                  name: value(f, 'name'),
                  phone: value(f, 'phone'),
                  address: value(f, 'address'),
                  district: value(f, 'district'),
                  number: value(f, 'number'),
                  complement: value(f, 'complement'),
                  city: value(f, 'city'),
                  postal: value(f, 'postal'),
                  reference: value(f, 'reference'),
                  notes: value(f, 'notes'),
                  notifications: checked(f, 'notifications'),
                  marketing: checked(f, 'marketing'),
                },
              },
              'Tutor salvo.',
            )
          )
            onClose()
        }}
      >
        <FieldPair>
          <label>
            Nome
            <input name="name" defaultValue={entry?.name} required maxLength={160} />
          </label>
          <label>
            WhatsApp
            <input
              name="phone"
              type="tel"
              defaultValue={entry?.phone}
              readOnly={!!entry}
              required
              maxLength={28}
            />
          </label>
        </FieldPair>
        <FieldPair>
          <label>
            Rua
            <input name="address" defaultValue={entry?.address} />
          </label>
          <label>
            Número
            <input name="number" defaultValue={entry?.number} />
          </label>
        </FieldPair>
        <FieldPair>
          <label>
            Bairro
            <input name="district" defaultValue={entry?.district} />
          </label>
          <label>
            Cidade
            <input name="city" defaultValue={entry?.city} />
          </label>
        </FieldPair>
        <FieldPair>
          <label>
            CEP
            <input name="postal" defaultValue={entry?.postal} />
          </label>
          <label>
            Complemento
            <input name="complement" defaultValue={entry?.complement} />
          </label>
        </FieldPair>
        <label>
          Referência de localização
          <input name="reference" defaultValue={entry?.reference} />
        </label>
        <label>
          Observações
          <textarea name="notes" defaultValue={entry?.notes} />
        </label>
        <label className="check">
          <input
            name="notifications"
            type="checkbox"
            defaultChecked={entry?.notifications ?? true}
          />{' '}
          Autoriza avisos operacionais
        </label>
        <label className="check">
          <input name="marketing" type="checkbox" defaultChecked={entry?.marketing ?? false} />{' '}
          Autoriza mensagens promocionais
        </label>
      </FormAction>
    </Modal>
  )
}
function PetEditor({ tutor, entry, onClose }: { tutor: Tutor; entry?: Pet; onClose: () => void }) {
  const { send } = useData()
  return (
    <Modal title={entry ? 'Editar pet' : 'Novo pet'} description={tutor.name} onClose={onClose}>
      <FormAction
        onSubmit={async (f) => {
          if (
            await send(
              {
                type: 'pet',
                id: entry?.id,
                value: {
                  tutorId: tutor.id,
                  name: value(f, 'name'),
                  breed: value(f, 'breed'),
                  size: value(f, 'size') as (typeof sizes)[number],
                  species: value(f, 'species'),
                  coat: value(f, 'coat'),
                  birth: value(f, 'birth'),
                  notes: value(f, 'notes'),
                  behavior: value(f, 'behavior'),
                  allergies: value(f, 'allergies'),
                },
              },
              'Pet salvo.',
            )
          )
            onClose()
        }}
      >
        <FieldPair>
          <label>
            Nome
            <input name="name" defaultValue={entry?.name} required />
          </label>
          <label>
            Espécie
            <input name="species" defaultValue={entry?.species ?? 'Cão'} required />
          </label>
        </FieldPair>
        <FieldPair>
          <label>
            Raça
            <input name="breed" defaultValue={entry?.breed} required />
          </label>
          <label>
            Porte
            <select name="size" defaultValue={entry?.size}>
              {sizes.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </FieldPair>
        <FieldPair>
          <label>
            Pelagem
            <input name="coat" defaultValue={entry?.coat} />
          </label>
          <label>
            Nascimento
            <input type="date" name="birth" defaultValue={entry?.birth} />
          </label>
        </FieldPair>
        <label>
          Comportamento
          <input name="behavior" defaultValue={entry?.behavior} />
        </label>
        <label>
          Alergias
          <input name="allergies" defaultValue={entry?.allergies} />
        </label>
        <label>
          Cuidados e observações
          <textarea name="notes" defaultValue={entry?.notes} />
        </label>
      </FormAction>
    </Modal>
  )
}

export function Transport() {
  const { state, send } = useData()
  const [day, setDay] = useState(today)
  const [kind, setKind] = useState<'pickup' | 'delivery'>('pickup')
  const [details, setDetails] = useState<string>()
  const [pending, setPending] = useState(false)
  const steps = kind === 'pickup' ? pickupSteps : deliverySteps
  const rows = state.trips
    .filter(
      (t) =>
        t.day === day &&
        state.appointments.some(
          (a) => a.id === t.appointmentId && !['Cancelado', 'Não compareceu'].includes(a.status),
        ),
    )
    .filter((t) => !pending || t[kind] < steps.length - 1)
    .sort((a, b) => a.order - b.order)
  return (
    <>
      <PageTitle
        title="Leva e Traz"
        description="Organize as paradas e atualize cada etapa da rota."
      />
      <div className="surface schedule-tools">
        <div className="tabs">
          <Button
            aria-pressed={kind === 'pickup'}
            variant="ghost"
            onClick={() => setKind('pickup')}
          >
            Buscas
          </Button>
          <Button
            aria-pressed={kind === 'delivery'}
            variant="ghost"
            onClick={() => setKind('delivery')}
          >
            Entregas
          </Button>
        </div>
        <div className="filter-set">
          <label>
            <span className="sr-only">Data da rota</span>
            <input
              type="date"
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={pending}
              onChange={(e) => setPending(e.target.checked)}
            />{' '}
            Somente pendentes
          </label>
        </div>
      </div>
      {rows.length ? (
        <div className="record-grid">
          {rows.map((t, i) => {
            const a = state.appointments.find((a) => a.id === t.appointmentId)!
            const p = state.pets.find((p) => p.id === a.petId)
            const owner = state.tutors.find((t) => t.id === p?.tutorId)
            const canAdvance =
              active(a) &&
              t[kind] < steps.length - 1 &&
              (kind === 'pickup' || a.status === 'Pronto')
            return (
              <RecordCard
                key={t.id}
                icon={Truck}
                title={p?.name ?? 'Pet'}
                description={`${clock(kind === 'pickup' ? t.pickupAt : t.deliveryAt)} · ${owner?.name ?? ''}`}
                badge={
                  <Badge tone={t[kind] === steps.length - 1 ? 'mint' : 'sand'}>
                    {steps[t[kind]]}
                  </Badge>
                }
              >
                <div className="detail-line">
                  <MapPin size={18} />
                  <span>{t.address}</span>
                </div>
                <div className="detail-line">
                  <UsersRound size={18} />
                  <span>
                    {state.professionals.find((p) => p.id === t.driverId)?.name} · {money(t.fee)}
                  </span>
                </div>
                <div className="action-wrap">
                  {canAdvance && (
                    <Button
                      variant="primary"
                      onClick={() =>
                        void send(
                          { type: 'trip', id: t.id, kind, value: t[kind] + 1 },
                          'Rota atualizada.',
                        )
                      }
                    >
                      {steps[t[kind] + 1]}
                    </Button>
                  )}
                  <a className="btn" href={mapsLink(t.address)} rel="noreferrer" target="_blank">
                    Abrir GPS <ArrowRight size={17} />
                  </a>
                  <Button onClick={() => setDetails(a.id)}>Ver atendimento</Button>
                  <Button
                    size="icon"
                    aria-label="Mover parada para cima"
                    disabled={i === 0}
                    onClick={() => void send({ type: 'tripOrder', id: t.id, direction: -1 })}
                  >
                    <ArrowUp size={17} />
                  </Button>
                  <Button
                    size="icon"
                    aria-label="Mover parada para baixo"
                    disabled={i === rows.length - 1}
                    onClick={() => void send({ type: 'tripOrder', id: t.id, direction: 1 })}
                  >
                    <ArrowDown size={17} />
                  </Button>
                </div>
              </RecordCard>
            )
          })}
        </div>
      ) : (
        <div className="surface">
          <Empty icon={Truck} title="Nenhuma parada nesta rota" />
        </div>
      )}
      {details && <AppointmentDetails id={details} onClose={() => setDetails(undefined)} />}
    </>
  )
}

export function Packages() {
  const { state, send, role } = useData()
  const [create, setCreate] = useState(false)
  const [templates, setTemplates] = useState(false)
  const [templateId, setTemplateId] = useState('')
  const template = state.templates?.find((t) => t.id === templateId)
  const [selected, setSelected] = useState<BathPackage>()
  const [filter, setFilter] = useState('all')
  const rows = state.packages.filter(
    (p) =>
      filter === 'all' ||
      (filter === 'active'
        ? p.until >= today() && packageBalance(state, p).remaining > 0
        : p.until < today() || packageBalance(state, p).remaining === 0),
  )
  const current = selected ? state.packages.find((p) => p.id === selected.id) : undefined
  return (
    <>
      <PageTitle
        title="Pacotes"
        description="Acompanhe validade, reservas e movimentação de créditos."
      >
        {role === 'admin' && <Button onClick={() => setTemplates(true)}>Modelos</Button>}
        <Button variant="primary" onClick={() => setCreate(true)}>
          <Plus size={20} /> Novo pacote
        </Button>
      </PageTitle>
      <div className="tabs content-tabs">
        {[
          ['all', 'Todos'],
          ['active', 'Ativos'],
          ['closed', 'Encerrados'],
        ].map(([k, v]) => (
          <Button key={k} aria-pressed={filter === k} variant="ghost" onClick={() => setFilter(k)}>
            {v}
          </Button>
        ))}
      </div>
      {rows.length ? (
        <div className="record-grid">
          {rows.map((p) => {
            const pet = state.pets.find((pet) => pet.id === p.petId)
            const balance = packageBalance(state, p)
            const expired = p.until < today()
            const warning =
              !expired &&
              balance.remaining &&
              (balance.available <= 1 || p.until <= localDay(today(), 7))
            return (
              <RecordCard
                key={p.id}
                icon={Package}
                title={pet?.name ?? 'Pet'}
                description={p.name}
                badge={
                  <Badge
                    tone={expired || !balance.remaining ? 'neutral' : warning ? 'sand' : 'mint'}
                  >
                    {expired
                      ? 'Vencido'
                      : !balance.remaining
                        ? 'Encerrado'
                        : warning
                          ? 'Atenção'
                          : 'Ativo'}
                  </Badge>
                }
              >
                <p>
                  <strong>{balance.available}</strong> de {p.total} disponíveis ·{' '}
                  {balance.committed} reservados
                </p>
                <progress
                  value={p.total - balance.remaining}
                  max={p.total}
                  aria-label="Créditos utilizados"
                />
                <div className="detail-line">
                  <CalendarDays size={17} />
                  <span>Vence em {dateLabel(p.until, 'dd/MM/yyyy')}</span>
                  <Button size="small" onClick={() => setSelected(p)}>
                    Ver movimentações
                  </Button>
                </div>
              </RecordCard>
            )
          })}
        </div>
      ) : (
        <div className="surface">
          <Empty icon={Package} title="Nenhum pacote neste filtro" />
        </div>
      )}
      {templates && (
        <Modal title="Modelos de pacote" onClose={() => setTemplates(false)}>
          <div className="stack">
            {state.templates?.map((t) => (
              <div key={t.id} className="menu-row">
                <span>
                  <strong>{t.name}</strong>
                  <small>
                    {t.total} créditos · {t.validDays} dias · {money(t.price)}
                  </small>
                </span>
              </div>
            ))}
            <FormAction
              submit="Salvar modelo"
              onSubmit={(f) =>
                send(
                  {
                    type: 'packageTemplate',
                    value: {
                      name: value(f, 'name'),
                      serviceId: value(f, 'service'),
                      total: number(f, 'total'),
                      price: cents(f, 'price'),
                      validDays: number(f, 'validDays'),
                    },
                  },
                  'Modelo salvo.',
                )
              }
            >
              <label>
                Nome
                <input name="name" required maxLength={160} />
              </label>
              <label>
                Serviço
                <select name="service" required>
                  {state.services
                    .filter((s) => s.active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </label>
              <FieldPair>
                <label>
                  Créditos
                  <input name="total" type="number" min={1} max={99} defaultValue={4} required />
                </label>
                <label>
                  Validade em dias
                  <input
                    name="validDays"
                    type="number"
                    min={1}
                    max={730}
                    defaultValue={30}
                    required
                  />
                </label>
              </FieldPair>
              <MoneyInput name="price" label="Valor em reais" />
            </FormAction>
          </div>
        </Modal>
      )}
      {create && (
        <Modal
          title="Novo pacote"
          onClose={() => {
            setCreate(false)
            setTemplateId('')
          }}
        >
          {!!state.templates?.length && (
            <label>
              Modelo
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">Personalizado</option>
                {state.templates.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <FormAction
            key={templateId}
            onSubmit={async (f) => {
              if (
                await send(
                  {
                    type: 'package',
                    value: {
                      petId: value(f, 'pet'),
                      serviceId: value(f, 'service'),
                      name: value(f, 'name'),
                      total: number(f, 'total'),
                      price: cents(f, 'price'),
                      until: value(f, 'date'),
                    },
                  },
                  'Pacote cadastrado.',
                )
              ) {
                setCreate(false)
                setTemplateId('')
              }
            }}
          >
            <label>
              Pet
              <select name="pet" required>
                <option value="">Selecione</option>
                {state.pets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {state.tutors.find((t) => t.id === p.tutorId)?.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Serviço incluído
              <select name="service" defaultValue={template?.serviceId} required>
                {state.services
                  .filter((s) => s.active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Nome
              <input
                name="name"
                defaultValue={template?.name}
                list="package-presets"
                placeholder="Digite ou selecione um modelo"
                required
              />
              <datalist id="package-presets">
                <option>Dois banhos</option>
                <option>Quatro banhos</option>
                <option>Pacote semanal</option>
                <option>Pacote quinzenal</option>
                <option>Pacote mensal</option>
              </datalist>
            </label>
            <FieldPair>
              <label>
                Créditos
                <input
                  name="total"
                  type="number"
                  min={1}
                  max={99}
                  defaultValue={template?.total ?? 4}
                  required
                />
              </label>
              <MoneyInput name="price" label="Valor em reais" defaultValue={template?.price} />
            </FieldPair>
            <label>
              Validade
              <input
                type="date"
                name="date"
                min={today()}
                defaultValue={localDay(today(), template?.validDays ?? 30)}
                required
              />
            </label>
          </FormAction>
        </Modal>
      )}
      {current && (
        <Modal
          title={current.name}
          description="Histórico de consumo e estornos."
          onClose={() => setSelected(undefined)}
        >
          <div className="stack">
            <p>
              {packageBalance(state, current).available} créditos disponíveis ·{' '}
              {money(current.price)}
            </p>
            {!state.movements.some((m) => m.packageId === current.id) && <p>Sem movimentações.</p>}
            {state.movements
              .filter((m) => m.packageId === current.id)
              .map((m) => (
                <div className="menu-row" key={m.id}>
                  <span>
                    <strong>{m.delta < 0 ? 'Consumo' : 'Estorno'}</strong>
                    <small>{timeDisplay(m.at)}</small>
                  </span>
                  {role === 'admin' &&
                    m.delta < 0 &&
                    !state.movements.some(
                      (r) => r.appointmentId === m.appointmentId && r.delta === 1,
                    ) && (
                      <Button
                        size="small"
                        onClick={() =>
                          void send({ type: 'refund', id: m.appointmentId }, 'Crédito estornado.')
                        }
                      >
                        Estornar
                      </Button>
                    )}
                </div>
              ))}
          </div>
        </Modal>
      )}
    </>
  )
}

export function Finance() {
  const { state, send } = useData()
  const [range, setRange] = useState(0)
  const [detail, setDetail] = useState<string>()
  const [pack, setPack] = useState<BathPackage>()
  const current = today()
  const from = localDay(current, -range)
  const receipts = state.payments.filter((p) => today(p.at) >= from && today(p.at) <= current)
  const balance = state.appointments.filter(
    (a) => !['Cancelado', 'Não compareceu'].includes(a.status) && a.day >= from && a.day <= current,
  )
  const unpaid = balance.filter((a) => a.amount > paid(state, a.id))
  const pendingPackages = state.packages.filter(
    (p) => p.price > paid(state, p.id) && p.created >= from && p.created <= current,
  )
  const outstanding =
    unpaid.reduce((sum, a) => sum + a.amount - paid(state, a.id), 0) +
    pendingPackages.reduce((sum, p) => sum + p.price - paid(state, p.id), 0)
  return (
    <>
      <PageTitle title="Financeiro" description="Pagamentos recebidos e valores a conferir." />
      <div className="tabs content-tabs">
        {[
          [0, 'Hoje'],
          [6, 'Últimos 7 dias'],
          [29, 'Últimos 30 dias'],
        ].map(([d, label]) => (
          <Button
            key={d}
            aria-pressed={range === d}
            variant="ghost"
            onClick={() => setRange(Number(d))}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="record-grid finance-grid">
        <RecordCard
          icon={Wallet}
          title={money(receipts.reduce((s, p) => s + p.amount, 0))}
          description="Recebido no período"
        />
        <RecordCard
          icon={ClipboardList}
          title={money(outstanding)}
          description="Pendente no período"
        />
      </div>
      <section className="surface list-area">
        <div className="section-head">
          <h2>Valores pendentes</h2>
        </div>
        {unpaid.map((a) => (
          <button className="menu-row" key={a.id} onClick={() => setDetail(a.id)}>
            <span>
              <strong>{state.pets.find((p) => p.id === a.petId)?.name}</strong>
              <small>
                {dateLabel(a.day, 'dd/MM')} ·{' '}
                {state.services.find((s) => s.id === a.serviceId)?.name}
              </small>
            </span>
            <Badge tone="sand">{money(a.amount - paid(state, a.id))}</Badge>
            <ChevronRight size={17} />
          </button>
        ))}
        {pendingPackages.map((p) => (
          <button className="menu-row" key={p.id} onClick={() => setPack(p)}>
            <span>
              <strong>{state.pets.find((pet) => pet.id === p.petId)?.name}</strong>
              <small>{p.name}</small>
            </span>
            <Badge tone="sand">{money(p.price - paid(state, p.id))}</Badge>
            <ChevronRight size={17} />
          </button>
        ))}
        {!unpaid.length && !pendingPackages.length && (
          <Empty icon={Wallet} title="Sem pendências neste período" />
        )}
      </section>
      <section className="surface list-area">
        <div className="section-head">
          <h2>Últimos recebimentos</h2>
        </div>
        {receipts.length ? (
          receipts
            .slice()
            .sort((a, b) => b.at - a.at)
            .map((p) => {
              const a = state.appointments.find((a) => a.id === p.reference)
              const pack = state.packages.find((a) => a.id === p.reference)
              const pet = state.pets.find((p) => p.id === (a?.petId ?? pack?.petId))
              return (
                <div key={p.id} className="menu-row">
                  <span>
                    <strong>
                      {pet?.name ?? 'Recebimento'} · {p.method}
                    </strong>
                    <small>{timeDisplay(p.at)}</small>
                  </span>
                  <strong>{money(p.amount)}</strong>
                </div>
              )
            })
        ) : (
          <Empty icon={Wallet} title="Nenhum recebimento neste período" />
        )}
      </section>
      {detail && <AppointmentDetails id={detail} onClose={() => setDetail(undefined)} />}
      {pack && (
        <Modal
          title="Receber pagamento do pacote"
          description={pack.name}
          onClose={() => setPack(undefined)}
        >
          <FormAction
            onSubmit={async (f) => {
              if (
                await send(
                  {
                    type: 'payment',
                    id: pack.id,
                    amount: cents(f, 'amount'),
                    method: value(f, 'method') as (typeof methods)[number],
                  },
                  'Pagamento registrado.',
                )
              )
                setPack(undefined)
            }}
          >
            <label>
              Valor em reais
              <input
                name="amount"
                type="number"
                min=".01"
                max={(pack.price - paid(state, pack.id)) / 100}
                step=".01"
                required
                defaultValue={((pack.price - paid(state, pack.id)) / 100).toFixed(2)}
              />
            </label>
            <label>
              Forma de pagamento
              <select name="method">
                {methods.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          </FormAction>
        </Modal>
      )}
    </>
  )
}

export function Services() {
  const { state, role } = useData()
  const [editing, setEditing] = useState<Service | true>()
  return (
    <>
      <PageTitle
        title="Serviços"
        description="Configure duração, preços e capacidade de cada serviço."
      >
        {role === 'admin' && (
          <Button variant="primary" onClick={() => setEditing(true)}>
            <Plus size={20} /> Novo serviço
          </Button>
        )}
      </PageTitle>
      {role !== 'admin' && <AccessHint />}
      {state.services.length ? (
        <div className="record-grid">
          {state.services.map((s) => (
            <RecordCard
              icon={Scissors}
              key={s.id}
              title={s.name}
              description={`${s.duration} min · ${s.capacity} por vez`}
              badge={
                <Badge tone={s.active ? 'mint' : 'neutral'}>{s.active ? 'Ativo' : 'Inativo'}</Badge>
              }
            >
              <div className="price-list">
                {sizes.map((size) => (
                  <div key={size}>
                    <span>{size}</span>
                    <strong>{money(s.prices[size])}</strong>
                  </div>
                ))}
              </div>
              {role === 'admin' && <Button onClick={() => setEditing(s)}>Editar serviço</Button>}
            </RecordCard>
          ))}
        </div>
      ) : (
        <div className="surface">
          <Empty icon={Scissors} title="Nenhum serviço cadastrado" />
        </div>
      )}
      {editing && (
        <ServiceEditor
          entry={editing === true ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  )
}
function ServiceEditor({ entry, onClose }: { entry?: Service; onClose: () => void }) {
  const { state, send } = useData()
  return (
    <Modal title={entry ? 'Editar serviço' : 'Novo serviço'} onClose={onClose}>
      <FormAction
        onSubmit={async (f) => {
          if (
            await send(
              {
                type: 'service',
                id: entry?.id,
                value: {
                  name: value(f, 'name'),
                  description: value(f, 'description'),
                  duration: number(f, 'duration'),
                  capacity: number(f, 'capacity'),
                  prices: {
                    Pequeno: cents(f, 'Pequeno'),
                    Médio: cents(f, 'Médio'),
                    Grande: cents(f, 'Grande'),
                  },
                  priceRules: value(f, 'priceRules')
                    .split('\n')
                    .filter((line) => line.trim())
                    .map((line) => {
                      const [breed = '', coat = '', amount = ''] = line
                        .split(';')
                        .map((v) => v.trim())
                      return {
                        breed,
                        coat,
                        amount: amount ? Math.round(Number(amount.replace(',', '.')) * 100) : -1,
                      }
                    }),
                  professionalIds: f.getAll('staff').map(String),
                  active: checked(f, 'active'),
                },
              },
              'Serviço salvo.',
            )
          )
            onClose()
        }}
      >
        <label>
          Nome
          <input name="name" defaultValue={entry?.name} required />
        </label>
        <label>
          Descrição
          <textarea name="description" defaultValue={entry?.description} />
        </label>
        <FieldPair>
          <label>
            Duração em minutos
            <input
              name="duration"
              type="number"
              min={15}
              max={480}
              defaultValue={entry?.duration ?? 45}
              required
            />
          </label>
          <label>
            Capacidade simultânea
            <input
              name="capacity"
              type="number"
              min={1}
              max={10}
              defaultValue={entry?.capacity ?? 1}
              required
            />
          </label>
        </FieldPair>
        <div className="form-grid three">
          {sizes.map((size) => (
            <MoneyInput key={size} name={size} label={size} defaultValue={entry?.prices[size]} />
          ))}
        </div>
        <label>
          Preços específicos por raça ou pelagem
          <textarea
            name="priceRules"
            rows={2}
            defaultValue={entry?.priceRules
              ?.map((r) => `${r.breed};${r.coat};${(r.amount / 100).toFixed(2)}`)
              .join('\n')}
          />
          <small>
            Uma regra por linha no formato Raça;Pelagem;Valor. Deixe vazia a coluna que não se
            aplica.
          </small>
        </label>
        <fieldset className="stack">
          <legend>Profissionais habilitados</legend>
          {state.professionals.map((p) => (
            <label className="check" key={p.id}>
              <input
                name="staff"
                type="checkbox"
                value={p.id}
                defaultChecked={entry?.professionalIds.includes(p.id) ?? true}
              />{' '}
              {p.name}
            </label>
          ))}
          {!state.professionals.length && (
            <Link to="/profissionais" onClick={onClose}>
              Cadastrar profissional
            </Link>
          )}
        </fieldset>
        <label className="check">
          <input name="active" type="checkbox" defaultChecked={entry?.active ?? true} /> Serviço
          ativo
        </label>
      </FormAction>
    </Modal>
  )
}
export function Professionals() {
  const { state, send, role } = useData()
  const [editing, setEditing] = useState<Professional | true>()
  const entry = editing !== true ? editing : undefined
  return (
    <>
      <PageTitle title="Profissionais" description="Disponibilidade e responsabilidades da equipe.">
        {role === 'admin' && (
          <Button variant="primary" onClick={() => setEditing(true)}>
            <Plus size={20} /> Novo profissional
          </Button>
        )}
      </PageTitle>
      {role !== 'admin' && <AccessHint />}
      {state.professionals.length ? (
        <div className="record-grid">
          {state.professionals.map((p) => (
            <RecordCard
              key={p.id}
              title={p.name}
              icon={UsersRound}
              description={p.transport ? 'Atendimento e transporte' : 'Atendimento'}
              badge={
                <Badge tone={p.active ? 'mint' : 'neutral'}>{p.active ? 'Ativo' : 'Inativo'}</Badge>
              }
            >
              <p>
                {clock(p.start)}–{clock(p.end)} · {p.days.map((d) => days[d]).join(', ')}
              </p>
              <p>
                {state.services
                  .filter((s) => s.professionalIds.includes(p.id))
                  .map((s) => s.name)
                  .join(' · ') || 'Sem serviços atribuídos'}
              </p>
              {role === 'admin' && (
                <Button onClick={() => setEditing(p)}>Editar disponibilidade</Button>
              )}
            </RecordCard>
          ))}
        </div>
      ) : (
        <div className="surface">
          <Empty icon={UsersRound} title="Nenhum profissional cadastrado" />
        </div>
      )}
      {editing && (
        <Modal
          title={entry ? 'Editar profissional' : 'Novo profissional'}
          onClose={() => setEditing(undefined)}
        >
          <FormAction
            onSubmit={async (f) => {
              if (
                await send(
                  {
                    type: 'professional',
                    id: entry?.id,
                    value: {
                      name: value(f, 'name'),
                      start: toMinutes(value(f, 'start')),
                      end: toMinutes(value(f, 'end')),
                      days: selectedDays(f),
                      transport: checked(f, 'transport'),
                      active: checked(f, 'active'),
                    },
                  },
                  'Profissional salvo.',
                )
              )
                setEditing(undefined)
            }}
          >
            <label>
              Nome
              <input name="name" defaultValue={entry?.name} required />
            </label>
            <FieldPair>
              <label>
                Entrada
                <input
                  type="time"
                  name="start"
                  defaultValue={clock(entry?.start ?? 480)}
                  required
                />
              </label>
              <label>
                Saída
                <input type="time" name="end" defaultValue={clock(entry?.end ?? 1080)} required />
              </label>
            </FieldPair>
            <Days values={entry?.days ?? [1, 2, 3, 4, 5, 6]} />
            <label className="check">
              <input type="checkbox" name="transport" defaultChecked={entry?.transport} /> Pode
              fazer transporte
            </label>
            <label className="check">
              <input type="checkbox" name="active" defaultChecked={entry?.active ?? true} />{' '}
              Profissional ativo
            </label>
          </FormAction>
        </Modal>
      )}
    </>
  )
}

type InstallPrompt = Event & { prompt: () => Promise<void> }
let installPrompt: InstallPrompt | undefined
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installPrompt = e as InstallPrompt
})
const queueLabels: Record<string, string> = {
  pending: 'Na fila',
  sending: 'Enviando',
  sent: 'Enviado',
  delivered: 'Entregue',
  read: 'Lido',
  failed: 'Falhou',
  unknown: 'Resultado incerto',
  simulated: 'Simulado',
  skipped: 'Não enviado',
}
export function Settings() {
  const { state, role, demo, send, reset, notice } = useData()
  const [modal, setModal] = useState<'reset' | 'queue' | null>(null)
  const s = state.settings
  const queue = state.outbox.slice().reverse().slice(0, 60)
  return (
    <>
      <PageTitle
        title="Configurações"
        description="Ajuste o atendimento automático e as regras da operação."
      />
      {role !== 'admin' ? (
        <AccessHint />
      ) : (
        <div className="surface settings-panel" key={JSON.stringify(s)}>
          <div className="section-head">
            <div>
              <h2>Recepção virtual</h2>
              <p>Configure como a equipe recebe e confirma pedidos.</p>
            </div>
            <span className="stat-icon mint">
              <Bot size={22} />
            </span>
          </div>
          <FormAction
            submit="Salvar configurações"
            onSubmit={(f) => {
              const regions = value(f, 'regions')
                .split('\n')
                .filter((row) => row.trim())
                .map((row) => {
                  const separator = row.lastIndexOf('=')
                  const fee = row
                    .slice(separator + 1)
                    .trim()
                    .replace(',', '.')
                  return {
                    name: separator < 1 ? '' : row.slice(0, separator).trim(),
                    fee: fee ? Math.round(Number(fee) * 100) : -1,
                  }
                })
              return send(
                {
                  type: 'settings',
                  value: {
                    ...s,
                    brand: value(f, 'brand'),
                    assistant: value(f, 'assistant'),
                    greeting: value(f, 'greeting'),
                    tone: value(f, 'tone') as typeof s.tone,
                    lead: number(f, 'lead'),
                    cancellation: number(f, 'cancellation'),
                    address: value(f, 'address'),
                    faq: value(f, 'faq'),
                    policy: value(f, 'policy'),
                    regions,
                    tripMinutes: number(f, 'tripMinutes'),
                    transportStart: toMinutes(value(f, 'transportStart')),
                    transportEnd: toMinutes(value(f, 'transportEnd')),
                    start: toMinutes(value(f, 'start')),
                    end: toMinutes(value(f, 'end')),
                    days: selectedDays(f),
                    auto: checked(f, 'auto'),
                    afterHours: checked(f, 'afterHours'),
                    autoBooking: checked(f, 'autoBooking'),
                    notifications: checked(f, 'notifications'),
                    reminders: checked(f, 'reminders'),
                  },
                },
                'Configurações salvas.',
              )
            }}
          >
            <FieldPair>
              <label>
                Nome do estabelecimento
                <input name="brand" defaultValue={s.brand} required />
              </label>
              <label>
                Nome do assistente
                <input name="assistant" defaultValue={s.assistant} required />
              </label>
            </FieldPair>
            <FieldPair>
              <label>
                Saudação
                <input name="greeting" defaultValue={s.greeting} required />
              </label>
              <label>
                Tom de voz
                <select name="tone" defaultValue={s.tone}>
                  <option>Cordial</option>
                  <option>Direto</option>
                </select>
              </label>
            </FieldPair>
            <label>
              Endereço
              <input name="address" defaultValue={s.address} />
            </label>
            <label>
              Resposta para perguntas frequentes
              <textarea name="faq" defaultValue={s.faq} />
            </label>
            <label>
              Política de atrasos e encaixes
              <textarea name="policy" defaultValue={s.policy} />
            </label>
            <div className="toggle-grid">
              {(
                [
                  ['auto', 'Ativar automação'],
                  ['afterHours', 'Responder fora do expediente'],
                  ['autoBooking', 'Permitir reservas automáticas'],
                  ['notifications', 'Enviar avisos operacionais'],
                  ['reminders', 'Enviar lembretes'],
                ] as const
              ).map(([k, v]) => (
                <label key={k} className="check">
                  <input name={k} type="checkbox" defaultChecked={s[k]} /> {v}
                </label>
              ))}
            </div>
            <h3>Expediente</h3>
            <FieldPair>
              <label>
                Abertura
                <input name="start" type="time" defaultValue={clock(s.start)} required />
              </label>
              <label>
                Fechamento
                <input name="end" type="time" defaultValue={clock(s.end)} required />
              </label>
            </FieldPair>
            <Days values={s.days} />
            <FieldPair>
              <label>
                Antecedência mínima para reservar (min)
                <input
                  name="lead"
                  type="number"
                  min={0}
                  max={10080}
                  defaultValue={s.lead}
                  required
                />
              </label>
              <label>
                Prazo para alterar pelo WhatsApp (min)
                <input
                  name="cancellation"
                  type="number"
                  min={0}
                  max={10080}
                  defaultValue={s.cancellation}
                  required
                />
              </label>
            </FieldPair>
            <h3>Leva e Traz</h3>
            <div className="form-grid three">
              <label>
                Início
                <input
                  name="transportStart"
                  type="time"
                  defaultValue={clock(s.transportStart)}
                  required
                />
              </label>
              <label>
                Fim
                <input
                  name="transportEnd"
                  type="time"
                  defaultValue={clock(s.transportEnd)}
                  required
                />
              </label>
              <label>
                Minutos por trecho
                <input
                  name="tripMinutes"
                  type="number"
                  min={15}
                  max={120}
                  defaultValue={s.tripMinutes}
                  required
                />
              </label>
            </div>
            <label>
              Bairros e taxa em reais
              <textarea
                name="regions"
                rows={4}
                defaultValue={s.regions
                  .map((r) => `${r.name}=${(r.fee / 100).toFixed(2)}`)
                  .join('\n')}
                placeholder="Santana=18,00"
              />
              <small>Um bairro por linha, por exemplo Santana=18,00.</small>
            </label>
          </FormAction>
        </div>
      )}
      <div className="surface settings-panel">
        <div className="section-head">
          <div>
            <h2>Aplicativo e mensagens</h2>
            <p>
              {demo
                ? 'Os dados e envios deste ambiente são fictícios.'
                : 'Acompanhe a fila e os retornos do WhatsApp.'}
            </p>
          </div>
          <span className="stat-icon lavender">
            <MessageCircle size={21} />
          </span>
        </div>
        <div className="action-wrap">
          <Button
            onClick={() =>
              installPrompt
                ? void installPrompt.prompt()
                : notice(
                    'No iPhone use Safari › Compartilhar › Adicionar à Tela de Início. No desktop, verifique o ícone de instalação do navegador.',
                  )
            }
          >
            <Download size={18} /> Instalar aplicativo
          </Button>
          <Button onClick={() => setModal('queue')}>Histórico de mensagens</Button>
          {demo && (
            <Button variant="danger" onClick={() => setModal('reset')}>
              <RotateCcw size={18} /> Restaurar demonstração
            </Button>
          )}
        </div>
      </div>
      {modal === 'reset' && (
        <Modal
          title="Restaurar demonstração?"
          description="As alterações locais serão substituídas pelos dados fictícios iniciais."
          onClose={() => setModal(null)}
        >
          <Button
            variant="danger"
            onClick={async () => {
              if (await reset()) setModal(null)
            }}
          >
            Restaurar dados
          </Button>
        </Modal>
      )}
      {modal === 'queue' && (
        <Modal title="Histórico de mensagens" onClose={() => setModal(null)}>
          {queue.length ? (
            <div className="stack">
              {queue.map((o) => (
                <div className="menu-row" key={o.id}>
                  <span>
                    <strong>{o.text}</strong>
                    <small>
                      {timeDisplay(o.due)} {o.failure && `· ${o.failure}`}
                    </small>
                  </span>
                  <Badge>{queueLabels[o.status]}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <Empty icon={MessageCircle} title="Nenhum envio registrado" />
          )}
        </Modal>
      )}
    </>
  )
}
