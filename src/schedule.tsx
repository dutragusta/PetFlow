import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Dog,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  Scissors,
  Truck,
  Wallet,
  Ban,
  ListPlus,
} from 'lucide-react'
import { useData } from './data'
import {
  bookingInput,
  clock,
  dateLabel,
  dayLabel,
  localDay,
  mapsLink,
  methods,
  money,
  statuses,
  today,
  weekday,
  type Appointment,
  type Status,
} from './model'
import { availability, paid, quote } from './engine'
import {
  Badge,
  Button,
  Empty,
  FormAction,
  Modal,
  PageTitle,
  number,
  toMinutes,
  value,
} from './components/ui'

const statusTone: Record<Status, string> = {
  Agendado: 'neutral',
  Confirmado: 'mint',
  'Aguardando atendimento': 'sand',
  'Em atendimento': 'lavender',
  Pronto: 'mint',
  Finalizado: 'neutral',
  Cancelado: 'rose',
  'Não compareceu': 'rose',
}
const tones = ['mint', 'sand', 'lavender', 'rose', 'blue']
export function AppointmentRows({
  appointments,
  onOpen,
  showDay = false,
}: {
  appointments: Appointment[]
  onOpen: (a: Appointment) => void
  showDay?: boolean
}) {
  const { state } = useData()
  return (
    <div className="appointment-table">
      <div className="table-head">
        <span>Horário</span>
        <span>Pet e tutor</span>
        <span>Serviço</span>
        <span>Status</span>
        <span />
      </div>
      {appointments.map((a, i) => {
        const p = state.pets.find((p) => p.id === a.petId)
        const t = state.tutors.find((t) => t.id === p?.tutorId)
        const s = state.services.find((s) => s.id === a.serviceId)
        const prof = state.professionals.find((pro) => pro.id === a.professionalId)
        return (
          <button
            className="appointment-row"
            key={a.id}
            onClick={() => onOpen(a)}
            aria-label={`${p?.name} às ${clock(a.start)}, ${a.status}`}
          >
            <span className="table-time">
              <strong>{clock(a.start)}</strong>
              <small>{showDay ? dateLabel(a.day, 'dd/MM') : `${a.end - a.start} min`}</small>
            </span>
            <span className="table-pet">
              <span className={`pet-icon ${tones[i % tones.length]}`}>
                <Dog size={20} />
              </span>
              <span>
                <strong>{p?.name ?? 'Pet'}</strong>
                <small>{t?.name}</small>
                <small className="mobile-service">{s?.name}</small>
              </span>
            </span>
            <span className="table-service">
              <strong>{s?.name}</strong>
              <small>
                {prof?.name}
                {a.transport && <Truck size={13} aria-label="Leva e Traz" />}
                {a.packageId && <Package size={13} aria-label="Pacote" />}
              </small>
            </span>
            <span className="table-status">
              <Badge tone={statusTone[a.status]}>{a.status}</Badge>
            </span>
            <ChevronRight size={16} className="row-arrow" />
          </button>
        )
      })}
    </div>
  )
}

const formSchema = bookingInput.extend({
  start: z.number().int().min(0, { message: 'Escolha um horário disponível.' }).max(1439),
  repeat: z.number().int().min(1).max(8),
  frequency: z.union([z.literal(7), z.literal(14), z.literal(28)]),
})
type BookingFields = z.input<typeof formSchema>
export function BookingForm({
  onClose,
  appointment,
  day: defaultDay,
  petId,
}: {
  onClose: () => void
  appointment?: Appointment
  day?: string
  petId?: string
}) {
  const { state, send } = useData()
  const [now] = useState(Date.now)
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<BookingFields, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      petId: appointment?.petId ?? petId ?? '',
      serviceId: appointment?.serviceId ?? '',
      day: appointment?.day ?? defaultDay ?? today(),
      start: appointment?.start ?? -1,
      professionalId: appointment?.professionalId,
      transport: appointment?.transport ?? false,
      package: appointment?.package ?? true,
      notes: appointment?.notes ?? '',
      repeat: 1,
      frequency: 7,
    },
  })
  const [pet, service, day, transport, usePackage, staff, start, repeat] = watch([
    'petId',
    'serviceId',
    'day',
    'transport',
    'package',
    'professionalId',
    'start',
    'repeat',
  ])
  const daysValid = /^\d{4}-\d{2}-\d{2}$/.test(day)
  const options =
    pet && service && daysValid
      ? availability(
          state,
          {
            petId: pet,
            serviceId: service,
            day,
            transport: transport ?? false,
            package: usePackage ?? true,
            professionalId: staff || undefined,
            notes: '',
          },
          now,
          appointment?.id,
        )
      : []
  const estimate = options.includes(start)
    ? quote(
        state,
        bookingInput.parse({
          petId: pet,
          serviceId: service,
          day,
          start,
          transport,
          package: usePackage,
          professionalId: staff || undefined,
        }),
        now,
        appointment?.id,
      )
    : undefined
  return (
    <Modal
      title={appointment ? 'Reagendar atendimento' : 'Novo atendimento'}
      onClose={onClose}
      description="Consulte a disponibilidade e confirme a reserva."
    >
      <form
        className="form"
        onSubmit={handleSubmit(async ({ repeat: count, frequency: every, ...values }) => {
          const data = { ...values, professionalId: values.professionalId || undefined }
          const ok = await send(
            count > 1
              ? { type: 'recurring', value: data, count, every }
              : { type: 'book', id: appointment?.id, value: data },
            appointment
              ? 'Atendimento reagendado.'
              : count > 1
                ? 'Série agendada.'
                : 'Atendimento confirmado.',
          )
          if (ok) onClose()
        })}
      >
        <label>
          Pet e tutor
          <select
            {...register('petId')}
            required
            onChange={(e) => {
              setValue('petId', e.target.value)
              setValue('start', -1)
            }}
          >
            <option value="">Selecione um pet</option>
            {state.pets.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name} · {state.tutors.find((t) => t.id === p.tutorId)?.name}
              </option>
            ))}
          </select>
        </label>
        {!state.pets.length && (
          <Link onClick={onClose} to="/tutores">
            Cadastrar tutor e pet
          </Link>
        )}
        <label>
          Serviço
          <select
            {...register('serviceId')}
            required
            onChange={(e) => {
              setValue('serviceId', e.target.value)
              setValue('start', -1)
            }}
          >
            <option value="">Selecione um serviço</option>
            {state.services
              .filter((s) => s.active)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.duration} min
                </option>
              ))}
          </select>
        </label>
        <div className="form-grid">
          <label>
            Dia
            <input
              type="date"
              {...register('day')}
              min={today()}
              required
              onChange={(e) => {
                setValue('day', e.target.value)
                setValue('start', -1)
              }}
            />
          </label>
          <label>
            Profissional
            <select
              {...register('professionalId', { setValueAs: (v) => v || undefined })}
              onChange={(e) => {
                setValue('professionalId', e.target.value || undefined)
                setValue('start', -1)
              }}
            >
              <option value="">Disponível</option>
              {state.professionals
                .filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="toggle-grid">
          <label className="check">
            <input
              type="checkbox"
              {...register('transport')}
              onChange={(e) => {
                setValue('transport', e.target.checked)
                setValue('start', -1)
              }}
            />{' '}
            Leva e Traz
          </label>
          <label className="check">
            <input type="checkbox" {...register('package')} /> Usar pacote elegível
          </label>
        </div>
        <fieldset className="slots">
          <legend>Horários disponíveis</legend>
          {options.length ? (
            options.map((m) => (
              <Button
                key={m}
                size="small"
                variant={start === m ? 'primary' : 'outline'}
                aria-pressed={start === m}
                onClick={() => setValue('start', m, { shouldValidate: true })}
              >
                {clock(m)}
              </Button>
            ))
          ) : (
            <p>
              {pet && service && daysValid
                ? 'Nenhum horário disponível para estes filtros.'
                : 'Escolha um pet, um serviço e o dia.'}
            </p>
          )}
        </fieldset>
        {estimate && (
          <p className="soft-panel">
            {estimate.professional.name} ·{' '}
            {money(Math.max(0, estimate.amount - (appointment?.discount ?? 0)))}
            {estimate.pack && ' · Crédito de pacote reservado'}
            {estimate.trip && ` · Leva e Traz ${money(estimate.trip.fee)}`}
          </p>
        )}
        {Object.keys(errors).length > 0 && (
          <p className="form-error" role="alert">
            {Object.values(errors).find((e) => e?.message)?.message ?? 'Revise os campos.'}
          </p>
        )}
        <label>
          Observações
          <textarea {...register('notes')} maxLength={500} rows={2} />
        </label>
        {!appointment && (
          <div className="form-grid">
            <label>
              Atendimentos na série
              <input
                type="number"
                min={1}
                max={8}
                {...register('repeat', { valueAsNumber: true })}
              />
            </label>
            {repeat > 1 && (
              <label>
                Repetir a cada
                <select
                  {...register('frequency', { valueAsNumber: true, setValueAs: (v) => Number(v) })}
                >
                  <option value={7}>7 dias</option>
                  <option value={14}>14 dias</option>
                  <option value={28}>28 dias</option>
                </select>
              </label>
            )}
          </div>
        )}
        <Button type="submit" variant="primary" disabled={isSubmitting || !options.includes(start)}>
          Confirmar {appointment ? 'reagendamento' : 'atendimento'}
        </Button>
      </form>
    </Modal>
  )
}

const nextStatus: Partial<Record<Status, Status>> = {
  Agendado: 'Confirmado',
  Confirmado: 'Em atendimento',
  'Aguardando atendimento': 'Em atendimento',
  'Em atendimento': 'Pronto',
  Pronto: 'Finalizado',
}
const actionText: Partial<Record<Status, string>> = {
  Confirmado: 'Confirmar',
  'Em atendimento': 'Iniciar atendimento',
  Pronto: 'Marcar como pronto',
  Finalizado: 'Finalizar',
}

export function AppointmentDetails({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, send, role } = useData()
  const [form, setForm] = useState<'reschedule' | 'payment' | 'cancel' | 'discount' | null>(null)
  const a = state.appointments.find((a) => a.id === id)
  if (!a) return null
  const p = state.pets.find((p) => p.id === a.petId)
  const t = state.tutors.find((t) => t.id === p?.tutorId)
  const s = state.services.find((s) => s.id === a.serviceId)
  const trip = state.trips.find((trip) => trip.appointmentId === a.id)
  const outstanding = a.amount - paid(state, a.id)
  const next = nextStatus[a.status]
  const editable = ['Agendado', 'Confirmado'].includes(a.status)
  if (form === 'reschedule') return <BookingForm appointment={a} onClose={() => setForm(null)} />
  return (
    <Modal
      title={p?.name ?? 'Atendimento'}
      onClose={onClose}
      description={`${t?.name ?? ''} · ${p?.breed ?? ''} · ${p?.size ?? ''}`}
    >
      <div className="stack">
        <div className="detail-line">
          <Badge tone={statusTone[a.status]}>{a.status}</Badge>
          <span>{a.source}</span>
        </div>
        <div className="detail-line">
          <Clock3 size={19} />
          <span>
            {dayLabel(a.day)} · {clock(a.start)}–{clock(a.end)}
          </span>
        </div>
        <div className="detail-line">
          <Scissors size={19} />
          <span>
            {s?.name} · {state.professionals.find((pr) => pr.id === a.professionalId)?.name}
          </span>
        </div>
        {a.packageId && (
          <div className="detail-line">
            <Package size={19} />
            <span>Crédito de pacote vinculado</span>
          </div>
        )}
        <div className="detail-line">
          <Wallet size={19} />
          <span>
            {money(a.amount)} ·{' '}
            {outstanding ? `${money(outstanding)} pendente` : 'Sem saldo pendente'}
          </span>
        </div>
        {!!a.discount && <p className="soft-panel">Desconto de {money(a.discount)} aplicado</p>}
        {a.notes && <p className="soft-panel">{a.notes}</p>}
        <div className="action-wrap">
          {next && (
            <Button
              variant="primary"
              onClick={() => void send({ type: 'status', id, value: next }, 'Status atualizado.')}
            >
              {actionText[next]}
            </Button>
          )}
          {a.status === 'Confirmado' && (
            <Button
              onClick={() =>
                void send(
                  { type: 'status', id, value: 'Aguardando atendimento' },
                  'Chegada registrada.',
                )
              }
            >
              Registrar chegada
            </Button>
          )}
          {outstanding > 0 && a.status !== 'Cancelado' && (
            <Button onClick={() => setForm('payment')}>Registrar pagamento</Button>
          )}
          {editable && role === 'admin' && (
            <Button onClick={() => setForm('discount')}>Aplicar desconto</Button>
          )}
          {editable && <Button onClick={() => setForm('reschedule')}>Reagendar</Button>}
          {t && (
            <Link className="btn" to={`/whatsapp?contato=${t.phone}`} onClick={onClose}>
              <MessageCircle size={18} /> Conversa
            </Link>
          )}
          {trip && (
            <a className="btn" href={mapsLink(trip.address)} target="_blank" rel="noreferrer">
              <MapPin size={18} /> Abrir GPS
            </a>
          )}
          {editable && (
            <Button variant="danger" onClick={() => setForm('cancel')}>
              Cancelar atendimento
            </Button>
          )}
          {editable && (
            <Button
              variant="ghost"
              onClick={() =>
                void send({ type: 'status', id, value: 'Não compareceu' }, 'Falta registrada.')
              }
            >
              Não compareceu
            </Button>
          )}
        </div>
        {form === 'cancel' && (
          <div className="soft-panel stack">
            <strong>Confirmar cancelamento?</strong>
            <p>O horário será liberado na agenda.</p>
            <div className="action-wrap">
              <Button
                variant="danger"
                onClick={async () => {
                  if (
                    await send({ type: 'status', id, value: 'Cancelado' }, 'Atendimento cancelado.')
                  )
                    setForm(null)
                }}
              >
                Confirmar cancelamento
              </Button>
              <Button onClick={() => setForm(null)}>Voltar</Button>
            </div>
          </div>
        )}
        {form === 'discount' && (
          <div className="soft-panel">
            <FormAction
              submit="Salvar desconto"
              onSubmit={async (f) => {
                if (
                  await send(
                    {
                      type: 'discount',
                      id,
                      amount: Math.round(number(f, 'amount') * 100),
                      reason: value(f, 'reason'),
                    },
                    'Desconto registrado.',
                  )
                )
                  setForm(null)
              }}
            >
              <div className="form-grid">
                <label>
                  Desconto em reais
                  <input
                    name="amount"
                    type="number"
                    step=".01"
                    min="0"
                    max={(outstanding + (a.discount ?? 0)) / 100}
                    defaultValue={((a.discount ?? 0) / 100).toFixed(2)}
                    required
                  />
                </label>
                <label>
                  Motivo
                  <input name="reason" maxLength={160} required />
                </label>
              </div>
            </FormAction>
          </div>
        )}
        {form === 'payment' && (
          <div className="soft-panel">
            <FormAction
              submit="Salvar pagamento"
              onSubmit={async (f) => {
                if (
                  await send(
                    {
                      type: 'payment',
                      id,
                      amount: Math.round(number(f, 'amount') * 100),
                      method: value(f, 'method') as (typeof methods)[number],
                    },
                    'Pagamento registrado.',
                  )
                )
                  setForm(null)
              }}
            >
              <div className="form-grid">
                <label>
                  Valor em reais
                  <input
                    name="amount"
                    type="number"
                    step=".01"
                    min=".01"
                    max={outstanding / 100}
                    defaultValue={(outstanding / 100).toFixed(2)}
                    required
                  />
                </label>
                <label>
                  Forma de pagamento
                  <select name="method">
                    {methods.map((method) => (
                      <option key={method}>{method}</option>
                    ))}
                  </select>
                </label>
              </div>
            </FormAction>
          </div>
        )}
        <details className="history">
          <summary>Histórico do atendimento</summary>
          {state.audit
            .filter((entry) => entry.reference === id)
            .slice()
            .reverse()
            .map((entry) => (
              <p key={entry.id}>
                {new Date(entry.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} ·{' '}
                {entry.action.replaceAll('_', ' ')}
              </p>
            ))}
        </details>
      </div>
    </Modal>
  )
}

export function Agenda() {
  const { state, send } = useData()
  const [query] = useSearchParams()
  const [view, setView] = useState('Dia')
  const [day, setDay] = useState(today)
  const [status, setStatus] = useState(query.get('status') ?? '')
  const [staff, setStaff] = useState('')
  const [modal, setModal] = useState<'book' | 'block' | 'wait' | null>(null)
  const [detail, setDetail] = useState<string>()
  const [year, month] = day.split('-').map(Number)
  const first = `${year}-${String(month).padStart(2, '0')}-01`
  const firstWeek = localDay(day, -((weekday(day) + 6) % 7))
  const firstMonth = localDay(first, -((weekday(first) + 6) % 7))
  const dates =
    view === 'Mês'
      ? Array.from({ length: 42 }, (_, i) => localDay(firstMonth, i))
      : view === 'Semana'
        ? Array.from({ length: 7 }, (_, i) => localDay(firstWeek, i))
        : [day]
  const all = state.appointments
    .filter(
      (a) =>
        (view === 'Lista' ? a.day >= day : dates.includes(a.day)) &&
        (!status || a.status === status) &&
        (!staff || staff === a.professionalId),
    )
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
  const shift = (delta: number) => {
    if (view !== 'Mês') setDay(localDay(day, delta * (view === 'Semana' ? 7 : 1)))
    else {
      const shifted = new Date(Date.UTC(year, month - 1 + delta, 1))
      setDay(shifted.toISOString().slice(0, 10))
    }
  }
  const blocks = state.blocks.filter((b) => dates.includes(b.day))
  return (
    <>
      <PageTitle
        title="Agenda"
        description="Organize os horários da equipe e acompanhe as reservas."
      >
        <Button onClick={() => setModal('wait')}>
          <ListPlus size={19} /> Lista de espera
        </Button>
        <Button onClick={() => setModal('block')}>
          <Ban size={18} /> Bloquear horário
        </Button>
        <Button variant="primary" onClick={() => setModal('book')}>
          <Plus size={20} /> Novo atendimento
        </Button>
      </PageTitle>
      <section className="surface">
        <div className="schedule-tools">
          <div className="tabs" aria-label="Visualização da agenda">
            {['Dia', 'Semana', 'Mês', 'Lista', 'Profissional'].map((tab) => (
              <Button
                variant="ghost"
                key={tab}
                aria-pressed={view === tab}
                onClick={() => setView(tab)}
              >
                {tab}
              </Button>
            ))}
          </div>
          <div className="calendar-picker">
            <Button size="icon" aria-label="Período anterior" onClick={() => shift(-1)}>
              <ChevronLeft size={19} />
            </Button>
            <label>
              <span className="sr-only">Data da agenda</span>
              <input
                type="date"
                value={day}
                onChange={(e) => e.target.value && setDay(e.target.value)}
              />
            </label>
            <Button size="icon" aria-label="Próximo período" onClick={() => shift(1)}>
              <ChevronRight size={19} />
            </Button>
            <Button onClick={() => setDay(today())}>Hoje</Button>
          </div>
        </div>
        <div className="calendar-heading">
          <div>
            <h2>
              {view === 'Mês'
                ? dateLabel(day, 'MMMM yyyy')
                : view === 'Semana'
                  ? `${dayLabel(dates[0])} a ${dayLabel(dates[6])}`
                  : dateLabel(day)}
            </h2>
            <p>{all.length} atendimentos</p>
          </div>
          <div className="filter-set">
            <label>
              <span className="sr-only">Status dos atendimentos</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Todos os status</option>
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Profissional da agenda</span>
              <select value={staff} onChange={(e) => setStaff(e.target.value)}>
                <option value="">Toda a equipe</option>
                {state.professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {view === 'Mês' && (
          <div className="month-grid">
            {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => (
              <span key={d} className="month-label">
                {d}
              </span>
            ))}
            {dates.map((d) => (
              <button
                className={`month-cell ${d.slice(0, 7) !== day.slice(0, 7) ? 'outside' : ''} ${d === today() ? 'current-day' : ''}`}
                key={d}
                onClick={() => {
                  setDay(d)
                  setView('Dia')
                }}
              >
                <strong>{Number(d.slice(8))}</strong>
                {all.some((a) => a.day === d) && (
                  <small>
                    {all.filter((a) => a.day === d).length}
                    <span> atend.</span>
                  </small>
                )}
              </button>
            ))}
          </div>
        )}
        {view === 'Semana' && (
          <div className="week-list">
            {dates.map((d) => (
              <div key={d} className="week-row">
                <button
                  onClick={() => {
                    setDay(d)
                    setView('Dia')
                  }}
                >
                  <strong>{dateLabel(d, 'EEEE')}</strong>
                  <small>{dateLabel(d, 'dd/MM')}</small>
                  <ArrowRight size={17} />
                </button>
                {all.some((a) => a.day === d) ? (
                  <AppointmentRows
                    appointments={all.filter((a) => a.day === d)}
                    onOpen={(a) => setDetail(a.id)}
                  />
                ) : (
                  <p>Sem atendimentos</p>
                )}
              </div>
            ))}
          </div>
        )}
        {view === 'Profissional' &&
          state.professionals
            .filter((p) => !staff || p.id === staff)
            .map((p) => (
              <div className="week-row" key={p.id}>
                <h3>{p.name}</h3>
                {all.some((a) => a.professionalId === p.id) ? (
                  <AppointmentRows
                    appointments={all.filter((a) => a.professionalId === p.id)}
                    onOpen={(a) => setDetail(a.id)}
                  />
                ) : (
                  <p>Sem atendimentos</p>
                )}
              </div>
            ))}
        {(view === 'Lista' || view === 'Dia') &&
          (all.length ? (
            <AppointmentRows
              appointments={all}
              showDay={view === 'Lista'}
              onOpen={(a) => setDetail(a.id)}
            />
          ) : (
            <Empty
              icon={CalendarDays}
              title="Nenhum atendimento neste período"
              description="Use os filtros ou escolha outro dia."
            />
          ))}
        {blocks.map((b) => (
          <div className="blocked-line" key={b.id}>
            <Ban size={17} />
            <span>
              {dayLabel(b.day)} · {clock(b.start)}–{clock(b.end)} · {b.notes}
            </span>
            <Button
              size="small"
              onClick={() => void send({ type: 'unblock', id: b.id }, 'Horário liberado.')}
            >
              Remover
            </Button>
          </div>
        ))}
      </section>
      {detail && <AppointmentDetails id={detail} onClose={() => setDetail(undefined)} />}
      {modal === 'book' && <BookingForm day={day} onClose={() => setModal(null)} />}
      {modal === 'block' && (
        <Modal title="Bloquear horário" onClose={() => setModal(null)}>
          <FormAction
            submit="Bloquear"
            onSubmit={async (f) => {
              if (
                await send(
                  {
                    type: 'block',
                    value: {
                      day: value(f, 'day'),
                      start: toMinutes(value(f, 'start')),
                      end: toMinutes(value(f, 'end')),
                      notes: value(f, 'notes'),
                      professionalId: value(f, 'staff') || undefined,
                    },
                  },
                  'Horário bloqueado.',
                )
              )
                setModal(null)
            }}
          >
            <label>
              Dia
              <input type="date" name="day" defaultValue={day} required />
            </label>
            <div className="form-grid">
              <label>
                Início
                <input type="time" name="start" defaultValue="12:00" required />
              </label>
              <label>
                Fim
                <input type="time" name="end" defaultValue="13:00" required />
              </label>
            </div>
            <label>
              Profissional
              <select name="staff">
                <option value="">Toda a equipe</option>
                {state.professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Motivo
              <input name="notes" required maxLength={160} />
            </label>
          </FormAction>
        </Modal>
      )}
      {modal === 'wait' && (
        <Modal title="Lista de espera" onClose={() => setModal(null)}>
          <div className="stack">
            {state.waitlist.map((w) => (
              <div className="menu-row" key={w.id}>
                <span>
                  <strong>{state.pets.find((p) => p.id === w.petId)?.name}</strong>
                  <small>
                    {state.services.find((s) => s.id === w.serviceId)?.name} · {w.notes}
                  </small>
                </span>
                <Button
                  size="small"
                  onClick={() => void send({ type: 'resolveWait', id: w.id }, 'Pedido removido.')}
                >
                  Remover
                </Button>
              </div>
            ))}
            <FormAction
              submit="Adicionar à fila"
              onSubmit={(f) =>
                send(
                  {
                    type: 'wait',
                    value: {
                      petId: value(f, 'pet'),
                      serviceId: value(f, 'service'),
                      notes: value(f, 'notes'),
                    },
                  },
                  'Adicionado à lista de espera.',
                )
              }
            >
              <label>
                Pet
                <select name="pet" required>
                  <option value="">Selecione</option>
                  {state.pets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Serviço
                <select name="service" required>
                  <option value="">Selecione</option>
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
                Preferência de horário
                <input name="notes" maxLength={500} />
              </label>
            </FormAction>
          </div>
        </Modal>
      )}
    </>
  )
}
