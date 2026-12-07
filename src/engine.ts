import {
  type State,
  type Booking,
  type Appointment,
  type BathPackage,
  type Trip,
  type Tutor,
  type Conversation,
  type Outgoing,
  type Message,
  type Command,
  type Role,
  type Status,
  type Service,
  type Pet,
  type Campaign,
  active,
  clock,
  commandInput,
  dayLabel,
  fullAddress,
  instant,
  localDay,
  money,
  normalize,
  today,
  uid,
  weekday,
  pickupSteps,
  deliverySteps,
} from './model'

export class RuleError extends Error {}
function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message)
}
const overlaps = (a: number, b: number, c: number, d: number) => a < d && c < b
const occupies = (a: Appointment) => !['Cancelado', 'Não compareceu'].includes(a.status)

export function packageBalance(state: State, pack: BathPackage, exclude?: string) {
  const remaining =
    pack.total +
    state.movements.filter((m) => m.packageId === pack.id).reduce((sum, m) => sum + m.delta, 0)
  const committed = state.appointments.filter(
    (a) => a.packageId === pack.id && a.id !== exclude && active(a),
  ).length
  return { remaining, committed, available: remaining - committed }
}
function findPackage(state: State, value: Booking, exclude?: string) {
  return state.packages
    .filter(
      (p) =>
        p.petId === value.petId &&
        p.serviceId === value.serviceId &&
        p.until >= value.day &&
        p.created <= value.day,
    )
    .sort((a, b) => a.until.localeCompare(b.until))
    .find((p) => packageBalance(state, p, exclude).available > 0)
}
function tripRegion(state: State, tutor: Tutor) {
  requireRule(
    tutor.address && tutor.number && tutor.district,
    'O endereço cadastrado precisa de rua, número e bairro.',
  )
  const region = state.settings.regions.find((r) => normalize(r.name) === normalize(tutor.district))
  requireRule(
    region,
    'O bairro fica fora da região de Leva e Traz. A equipe pode confirmar alternativas.',
  )
  return region
}
export function transportFee(state: State, tutor: Tutor) {
  return tripRegion(state, tutor).fee
}

export function servicePrice(service: Service, pet: Pick<Pet, 'breed' | 'coat' | 'size'>) {
  const rules = (service.priceRules ?? [])
    .filter(
      (rule) =>
        (!rule.breed || normalize(rule.breed) === normalize(pet.breed)) &&
        (!rule.coat || normalize(rule.coat) === normalize(pet.coat)),
    )
    .sort((a, b) => Number(!!b.breed) + Number(!!b.coat) - (Number(!!a.breed) + Number(!!a.coat)))
  return rules[0]?.amount ?? service.prices[pet.size]
}

export function quote(state: State, value: Booking, now: number, exclude?: string) {
  const { settings } = state
  const service = state.services.find((s) => s.id === value.serviceId && s.active)
  const pet = state.pets.find((p) => p.id === value.petId)
  requireRule(service && pet, 'Escolha um pet cadastrado e um serviço ativo.')
  const tutor = state.tutors.find((t) => t.id === pet.tutorId)
  requireRule(tutor, 'Tutor não encontrado.')
  const end = value.start + service.duration
  const dayOfWeek = weekday(value.day)
  requireRule(
    instant(value.day, value.start) >= now + settings.lead * 60000,
    'Este horário não atende à antecedência mínima.',
  )
  requireRule(
    settings.days.includes(dayOfWeek) && value.start >= settings.start && end <= settings.end,
    'Horário fora do expediente.',
  )
  const other = state.appointments.filter(
    (a) => a.day === value.day && a.id !== exclude && occupies(a),
  )
  const blocked = state.blocks.filter((b) => b.day === value.day)
  const trips = state.trips.filter(
    (t) =>
      t.day === value.day &&
      t.appointmentId !== exclude &&
      other.some((a) => a.id === t.appointmentId),
  )
  const current = other.filter((a) => overlaps(value.start, end, a.start, a.end))
  requireRule(
    !current.some((a) => a.petId === pet.id),
    'Este pet já tem um atendimento no horário.',
  )
  requireRule(
    current.filter((a) => a.serviceId === service.id).length < service.capacity,
    'O serviço atingiu a capacidade nesse horário.',
  )
  function free(professionalId: string, start: number, finish: number) {
    return (
      !other.some(
        (a) => a.professionalId === professionalId && overlaps(start, finish, a.start, a.end),
      ) &&
      !blocked.some(
        (b) =>
          (!b.professionalId || b.professionalId === professionalId) &&
          overlaps(start, finish, b.start, b.end),
      ) &&
      !trips.some(
        (t) =>
          t.driverId === professionalId &&
          (overlaps(start, finish, t.pickupAt, t.pickupAt + t.minutes) ||
            overlaps(start, finish, t.deliveryAt, t.deliveryAt + t.minutes)),
      )
    )
  }
  const professional = state.professionals.find(
    (p) =>
      p.active &&
      p.days.includes(dayOfWeek) &&
      p.start <= value.start &&
      p.end >= end &&
      service.professionalIds.includes(p.id) &&
      (!value.professionalId || p.id === value.professionalId) &&
      free(p.id, value.start, end),
  )
  requireRule(professional, 'Nenhum profissional habilitado está disponível nesse horário.')
  let trip: Omit<Trip, 'id' | 'appointmentId' | 'order'> | undefined
  if (value.transport) {
    const fee = tripRegion(state, tutor).fee
    const minutes = settings.tripMinutes
    const pickupAt = value.start - minutes
    requireRule(
      pickupAt >= settings.transportStart &&
        end + minutes <= settings.transportEnd &&
        instant(value.day, pickupAt) >= now,
      'A busca ou a entrega fica fora do horário de transporte.',
    )
    const driver = state.professionals.find(
      (p) =>
        p.active &&
        p.transport &&
        p.days.includes(dayOfWeek) &&
        p.start <= pickupAt &&
        p.end >= end + minutes &&
        free(p.id, pickupAt, value.start) &&
        free(p.id, end, end + minutes),
    )
    requireRule(driver, 'Não temos profissional disponível para buscar e entregar nesse horário.')
    trip = {
      day: value.day,
      driverId: driver.id,
      pickup: 1,
      delivery: 0,
      pickupAt,
      deliveryAt: end,
      minutes,
      address: fullAddress(tutor),
      fee,
    }
  }
  const pack = value.package ? findPackage(state, value, exclude) : undefined
  const serviceAmount = pack ? 0 : servicePrice(service, pet)
  return { professional, end, trip, pack, serviceAmount, amount: serviceAmount + (trip?.fee ?? 0) }
}

export function availability(
  state: State,
  value: Omit<Booking, 'start'>,
  now: number,
  exclude?: string,
  from = 0,
) {
  const result: number[] = []
  const start = Math.max(state.settings.start, Math.ceil(from / 15) * 15)
  for (let minute = start; minute < state.settings.end; minute += 15) {
    try {
      quote(state, { ...value, start: minute }, now, exclude)
      result.push(minute)
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
    }
  }
  return result
}
export function lookupConversation(state: State, phone: string) {
  let row = state.conversations.find((c) => c.phone === phone)
  if (!row) {
    row = { id: uid(), phone, mode: 'auto', messages: [], draft: {}, unread: 0 }
    state.conversations.push(row)
  }
  return row
}
export function append(
  conversation: Conversation,
  side: Message['side'],
  text: string,
  at: number,
  id: string = uid(),
  delivery?: string,
) {
  conversation.messages.push({ id, side, text, at, delivery })
}
export function log(state: State, action: string, at: number, actor: string, reference?: string) {
  state.audit.push({ id: uid(), at, action, actor, reference })
}
export function queue(
  state: State,
  value: Omit<Outgoing, 'id' | 'attempts' | 'status'>,
  simulate: boolean,
  at: number,
) {
  if (state.outbox.some((entry) => entry.key === value.key)) return
  const entry: Outgoing = { ...value, id: uid(), attempts: 0, status: 'pending' }
  state.outbox.push(entry)
  if (simulate && value.due <= at) deliverSimulation(state, entry, at)
}
function deliverSimulation(state: State, entry: Outgoing, at: number) {
  if (entry.status !== 'pending') return
  const c = lookupConversation(state, entry.phone)
  if (entry.kind === 'assistant' && c.mode !== 'auto' && c.mode !== 'waiting') {
    entry.status = 'skipped'
    return
  }
  entry.status = 'simulated'
  append(c, entry.kind, entry.text, at, entry.id, 'simulated')
}
export function runDemoQueue(state: State, at: number) {
  state.outbox.filter((o) => o.due <= at).forEach((o) => deliverSimulation(state, o, at))
}
function notice(
  state: State,
  appointment: Appointment,
  event: string,
  text: string,
  due: number,
  simulate: boolean,
  now: number,
) {
  const pet = state.pets.find((p) => p.id === appointment.petId)
  const tutor = state.tutors.find((t) => t.id === pet?.tutorId)
  if (!tutor?.notifications || !state.settings.notifications) return
  queue(
    state,
    {
      key: `${appointment.id}:${event}:${appointment.scheduleRevision ?? 0}`,
      phone: tutor.phone,
      text,
      due,
      kind: 'notification',
      event,
      appointmentId: appointment.id,
    },
    simulate,
    now,
  )
}
function clearReminders(state: State, id: string) {
  state.outbox
    .filter(
      (o) => o.appointmentId === id && o.event?.startsWith('lembrete') && o.status === 'pending',
    )
    .forEach((o) => {
      o.status = 'skipped'
    })
}
export function book(
  state: State,
  value: Booking,
  now: number,
  simulate: boolean,
  source: Appointment['source'],
  previous?: Appointment,
) {
  if (previous)
    requireRule(
      ['Agendado', 'Confirmado'].includes(previous.status) &&
        !state.trips.some((t) => t.appointmentId === previous.id && t.pickup > 2),
      'Só é possível reagendar antes do início do atendimento ou da busca.',
    )
  const detail = quote(state, value, now, previous?.id)
  const id = previous?.id ?? uid()
  if (previous) {
    requireRule(
      paid(state, id) <= Math.max(0, detail.amount - (previous.discount ?? 0)),
      'O novo valor é menor que o pagamento registrado. Encaminhe para a equipe.',
    )
    clearReminders(state, id)
    state.trips = state.trips.filter((t) => t.appointmentId !== id)
  }
  const appointment: Appointment = {
    ...value,
    id,
    end: detail.end,
    professionalId: detail.professional.id,
    scheduleRevision: (previous?.scheduleRevision ?? 0) + 1,
    status: 'Confirmado',
    discount: Math.min(previous?.discount ?? 0, detail.amount),
    amount: Math.max(0, detail.amount - (previous?.discount ?? 0)),
    packageId: detail.pack?.id,
    source: previous?.source ?? source,
  }
  state.appointments = state.appointments.filter((a) => a.id !== id).concat(appointment)
  if (detail.trip)
    state.trips.push({ ...detail.trip, id: uid(), appointmentId: id, order: state.trips.length })
  const pet = state.pets.find((p) => p.id === appointment.petId)!
  const time = `${dayLabel(appointment.day)} às ${clock(appointment.start)}`
  // The conversational confirmation and the manual operation use one notification each.
  if (source === 'Painel')
    notice(
      state,
      appointment,
      previous ? 'reagendamento' : 'confirmacao',
      `${pet.name}: atendimento ${previous ? 'reagendado' : 'confirmado'} para ${time}.`,
      now,
      simulate,
      now,
    )
  if (state.settings.reminders) {
    const due = [
      instant(localDay(appointment.day, -1), 1080),
      instant(appointment.day, appointment.start) - 3600000,
    ]
    due.forEach((at, index) => {
      if (at > now)
        notice(
          state,
          appointment,
          `lembrete_${index + 1}`,
          `Lembrete: o atendimento de ${pet.name} é ${time}.`,
          at,
          simulate,
          now,
        )
    })
  }
  return appointment
}
export function maintenance(state: State, now: number, simulate: boolean) {
  const day = today(now)
  if (state.maintenanceDay === day) return undefined
  state.maintenanceDay = day
  for (const pack of state.packages) {
    const pet = state.pets.find((p) => p.id === pack.petId)
    const tutor = state.tutors.find((t) => t.id === pet?.tutorId)
    const near = pack.until >= day && pack.until <= localDay(day, 5)
    if (
      !state.settings.notifications ||
      !tutor?.notifications ||
      !near ||
      packageBalance(state, pack).remaining <= 0
    )
      continue
    queue(
      state,
      {
        key: `pack:${pack.id}:expiring`,
        phone: tutor.phone,
        text: `O pacote de ${pet?.name} vence em ${dayLabel(pack.until)}.`,
        due: now,
        kind: 'notification',
        event: 'pacote_vencimento',
      },
      simulate,
      now,
    )
  }
  return true
}
export function campaignRecipients(
  state: State,
  campaign: Pick<Campaign, 'kind' | 'days'>,
  now: number,
) {
  const day = today(now)
  const threshold = localDay(day, -campaign.days)
  return state.tutors
    .filter((t) => {
      if (!t.marketing) return false
      const pets = state.pets.filter((p) => p.tutorId === t.id).map((p) => p.id)
      const appointments = state.appointments.filter((a) => pets.includes(a.petId))
      const incoming = appointments.some((a) => active(a) && instant(a.day, a.start) >= now)
      if (incoming) return false
      if (campaign.kind === 'unbooked') return pets.length > 0
      if (campaign.kind === 'cancellations')
        return appointments.some(
          (a) => a.status === 'Cancelado' && a.day >= threshold && a.day <= day,
        )
      if (campaign.kind === 'expired') {
        const packages = state.packages.filter((p) => pets.includes(p.petId))
        return (
          packages.some((p) => p.until >= threshold && p.until < day) &&
          !packages.some((p) => p.until >= day && packageBalance(state, p).remaining > 0)
        )
      }
      return (
        appointments.some((a) => a.status === 'Finalizado') &&
        !appointments.some((a) => a.status === 'Finalizado' && a.day >= threshold)
      )
    })
    .map((t) => t.id)
}

export function paid(state: State, id: string) {
  return state.payments.filter((p) => p.reference === id).reduce((sum, p) => sum + p.amount, 0)
}
const transitions: Record<Status, Status[]> = {
  Agendado: [
    'Confirmado',
    'Aguardando atendimento',
    'Em atendimento',
    'Cancelado',
    'Não compareceu',
  ],
  Confirmado: ['Aguardando atendimento', 'Em atendimento', 'Cancelado', 'Não compareceu'],
  'Aguardando atendimento': ['Em atendimento', 'Cancelado', 'Não compareceu'],
  'Em atendimento': ['Pronto'],
  Pronto: ['Finalizado'],
  Finalizado: [],
  Cancelado: [],
  'Não compareceu': [],
}
export function setStatus(
  state: State,
  a: Appointment,
  next: Status,
  now: number,
  simulate: boolean,
  send = true,
) {
  if (a.status === next) return
  requireRule(transitions[a.status].includes(next), 'Essa transição de status não está disponível.')
  const trip = state.trips.find((t) => t.appointmentId === a.id)
  if (next === 'Cancelado' && trip)
    requireRule(trip.pickup < 3, 'A busca já começou. A equipe precisa avaliar o cancelamento.')
  if (next === 'Em atendimento' && trip)
    requireRule(trip.pickup === 5, 'Registre a chegada antes de iniciar o atendimento.')
  if (next === 'Finalizado') {
    if (trip) requireRule(trip.delivery === 3, 'Conclua a entrega antes de finalizar.')
    if (a.packageId) {
      const pack = state.packages.find((p) => p.id === a.packageId)
      requireRule(
        pack &&
          pack.petId === a.petId &&
          pack.serviceId === a.serviceId &&
          pack.until >= today(now),
        'O pacote vinculado venceu ou é incompatível.',
      )
      requireRule(
        packageBalance(state, pack, a.id).available > 0,
        'O pacote não possui crédito disponível.',
      )
      if (!state.movements.some((m) => m.appointmentId === a.id && m.delta === -1)) {
        state.movements.push({
          id: uid(),
          packageId: pack.id,
          appointmentId: a.id,
          delta: -1,
          at: now,
        })
        const remaining = packageBalance(state, pack, a.id).remaining
        if (remaining <= 1) {
          const pet = state.pets.find((p) => p.id === a.petId)!
          notice(
            state,
            a,
            remaining ? 'pacote_ultimo' : 'pacote_encerrado',
            remaining
              ? `Resta um banho no pacote de ${pet.name}.`
              : `Os banhos do pacote de ${pet.name} foram utilizados.`,
            now,
            simulate,
            now,
          )
        }
      }
    }
  }
  a.status = next
  if (next === 'Pronto' && trip && trip.delivery === 0) trip.delivery = 1
  if (['Cancelado', 'Não compareceu', 'Finalizado'].includes(next)) clearReminders(state, a.id)
  const pet = state.pets.find((p) => p.id === a.petId)!
  if (send && ['Pronto', 'Finalizado', 'Cancelado'].includes(next)) {
    notice(
      state,
      a,
      normalize(next),
      `${pet.name}: ${next === 'Pronto' ? 'o atendimento terminou. Seu pet está pronto!' : `atendimento ${next.toLowerCase()}.`}`,
      now,
      simulate,
      now,
    )
  }
}
function replace<T extends { id: string }>(rows: T[], value: T) {
  const index = rows.findIndex((row) => row.id === value.id)
  if (index < 0) rows.push(value)
  else rows[index] = value
}
export function apply(
  state: State,
  raw: Command,
  options: { id: string; now: number; simulate: boolean; role: Role; actor: string },
) {
  const { id, now, simulate, role, actor } = options
  if (state.processed.includes(id)) return
  const command = commandInput.parse(raw)
  const requireAdmin = [
    'settings',
    'professional',
    'service',
    'refund',
    'discount',
    'packageTemplate',
    'campaign',
    'approveCampaign',
  ].includes(command.type)
  requireRule(!requireAdmin || role === 'admin', 'Apenas administradores podem executar esta ação.')
  const a = 'id' in command ? state.appointments.find((v) => v.id === command.id) : undefined
  let reference = 'id' in command ? command.id : undefined
  switch (command.type) {
    case 'tutor':
      requireRule(
        !state.tutors.some((t) => t.phone === command.value.phone && t.id !== reference),
        'Já existe um tutor com esse WhatsApp.',
      )
      requireRule(
        !reference ||
          state.tutors.some((t) => t.id === reference && t.phone === command.value.phone),
        'O telefone identificador não pode ser alterado por esta tela.',
      )
      replace(state.tutors, { ...command.value, id: reference ?? uid() })
      break
    case 'pet':
      requireRule(
        state.tutors.some((t) => t.id === command.value.tutorId),
        'Tutor não encontrado.',
      )
      requireRule(
        !reference ||
          state.pets.some((p) => p.id === reference && p.tutorId === command.value.tutorId),
        'O tutor de um pet cadastrado não pode ser alterado por esta tela.',
      )
      requireRule(
        !state.pets.some(
          (p) =>
            p.tutorId === command.value.tutorId &&
            normalize(p.name) === normalize(command.value.name) &&
            p.id !== reference,
        ),
        'Já existe um pet com esse nome para o tutor.',
      )
      replace(state.pets, { ...command.value, id: reference ?? uid() })
      break
    case 'service':
      requireRule(
        command.value.professionalIds.every((id) => state.professionals.some((p) => p.id === id)),
        'Selecione profissionais cadastrados.',
      )
      replace(state.services, { ...command.value, id: reference ?? uid() })
      break
    case 'professional':
      replace(state.professionals, { ...command.value, id: reference ?? uid() })
      break
    case 'settings':
      state.settings = command.value
      break
    case 'book':
      requireRule(!command.id || a, 'Atendimento não encontrado.')
      reference = book(state, command.value, now, simulate, 'Painel', a).id
      break
    case 'recurring':
      for (let index = 0; index < command.count; index++) {
        book(
          state,
          { ...command.value, day: localDay(command.value.day, index * command.every) },
          now,
          simulate,
          'Painel',
        )
      }
      break
    case 'status':
      requireRule(a, 'Atendimento não encontrado.')
      setStatus(state, a, command.value, now, simulate)
      break
    case 'package': {
      requireRule(
        state.pets.some((p) => p.id === command.value.petId) &&
          state.services.some((s) => s.id === command.value.serviceId && s.active),
        'Pet ou serviço inválido.',
      )
      requireRule(command.value.until >= today(now), 'A validade não pode estar no passado.')
      state.packages.push({ ...command.value, id: uid(), created: today(now) })
      break
    }
    case 'packageTemplate':
      requireRule(
        state.services.some((service) => service.id === command.value.serviceId && service.active),
        'Selecione um serviço ativo.',
      )
      state.templates ??= []
      replace(state.templates, { ...command.value, id: reference ?? uid() })
      break
    case 'campaign': {
      state.campaigns ??= []
      const recipients = campaignRecipients(state, command.value, now)
      requireRule(recipients.length > 0, 'Nenhum tutor elegível com consentimento promocional.')
      state.campaigns.push({ ...command.value, id: uid(), createdAt: now, recipients })
      break
    }
    case 'approveCampaign': {
      const campaign = state.campaigns?.find((c) => c.id === command.id)
      requireRule(campaign && !campaign.approvedAt, 'Campanha indisponível ou já aprovada.')
      requireRule(
        state.settings.notifications,
        'Ative as notificações antes de aprovar a campanha.',
      )
      const eligible = new Set(campaignRecipients(state, campaign, now))
      const recipients = state.tutors.filter(
        (t) => eligible.has(t.id) && campaign.recipients.includes(t.id),
      )
      requireRule(recipients.length > 0, 'Nenhum dos tutores revisados continua elegível.')
      campaign.approvedAt = now
      for (const tutor of recipients)
        queue(
          state,
          {
            key: `marketing:${campaign.id}:${tutor.id}`,
            phone: tutor.phone,
            text: campaign.text,
            due: now,
            kind: 'notification',
            event: 'marketing',
          },
          simulate,
          now,
        )
      break
    }
    case 'refund': {
      const debit = state.movements.find((m) => m.appointmentId === command.id && m.delta === -1)
      requireRule(
        debit && !state.movements.some((m) => m.appointmentId === command.id && m.delta === 1),
        'Não existe consumo disponível para estorno.',
      )
      state.movements.push({ ...debit, id: uid(), delta: 1, at: now })
      break
    }
    case 'discount': {
      requireRule(a && active(a), 'O desconto precisa de um atendimento ativo.')
      const gross = a.amount + (a.discount ?? 0)
      requireRule(
        command.amount <= gross - paid(state, a.id),
        'O desconto reduziria o total para abaixo do valor recebido.',
      )
      a.discount = command.amount
      a.amount = gross - command.amount
      log(state, `motivo do desconto: ${command.reason}`, now, actor, a.id)
      break
    }
    case 'payment': {
      const pack = state.packages.find((p) => p.id === command.id)
      const total = a?.amount ?? pack?.price
      requireRule(
        total !== undefined &&
          a?.status !== 'Cancelado' &&
          command.amount <= total - paid(state, command.id),
        'O pagamento excede o valor pendente ou o atendimento foi cancelado.',
      )
      state.payments.push({
        id: uid(),
        reference: command.id,
        amount: command.amount,
        method: command.method,
        at: now,
      })
      if (a && paid(state, a.id) === total)
        notice(
          state,
          a,
          'pagamento',
          `Pagamento de ${money(total)} registrado. Obrigado!`,
          now,
          simulate,
          now,
        )
      break
    }
    case 'trip': {
      const t = state.trips.find((v) => v.id === command.id)
      const appointment = state.appointments.find((v) => v.id === t?.appointmentId)
      requireRule(t && appointment && active(appointment), 'Transporte não está ativo.')
      const steps = command.kind === 'pickup' ? pickupSteps : deliverySteps
      requireRule(
        command.value === t[command.kind] + 1 && !!steps[command.value],
        'Avance uma etapa de cada vez.',
      )
      requireRule(
        command.kind === 'pickup' || appointment.status === 'Pronto',
        'Marque o pet como pronto para liberar a entrega.',
      )
      reference = appointment.id
      t[command.kind] = command.value
      const pet = state.pets.find((p) => p.id === appointment.petId)!
      notice(
        state,
        appointment,
        `${command.kind}_${command.value}`,
        `${pet.name}: ${steps[command.value]}.`,
        now,
        simulate,
        now,
      )
      break
    }
    case 'tripOrder': {
      const t = state.trips.find((row) => row.id === command.id)
      requireRule(t, 'Transporte não encontrado.')
      const rows = state.trips
        .filter(
          (row) =>
            row.day === t.day &&
            state.appointments.some((a) => a.id === row.appointmentId && occupies(a)),
        )
        .sort((a, b) => a.order - b.order)
      const other = rows[rows.indexOf(t) + command.direction]
      if (other) [other.order, t.order] = [t.order, other.order]
      break
    }
    case 'block': {
      const b = command.value
      requireRule(b.end > b.start, 'O fim deve ser posterior ao início.')
      requireRule(
        !b.professionalId || state.professionals.some((p) => p.id === b.professionalId),
        'Profissional inválido.',
      )
      requireRule(
        !state.appointments.some(
          (a) =>
            a.day === b.day &&
            occupies(a) &&
            (!b.professionalId || a.professionalId === b.professionalId) &&
            overlaps(a.start, a.end, b.start, b.end),
        ) &&
          !state.trips.some(
            (t) =>
              t.day === b.day &&
              (!b.professionalId || t.driverId === b.professionalId) &&
              state.appointments.some((a) => a.id === t.appointmentId && occupies(a)) &&
              (overlaps(t.pickupAt, t.pickupAt + t.minutes, b.start, b.end) ||
                overlaps(t.deliveryAt, t.deliveryAt + t.minutes, b.start, b.end)),
          ),
        'Existe atendimento ou transporte nesse intervalo.',
      )
      state.blocks.push({ ...b, id: uid() })
      break
    }
    case 'unblock':
      state.blocks = state.blocks.filter((b) => b.id !== command.id)
      break
    case 'inbox': {
      const c = lookupConversation(state, command.phone)
      requireRule(
        !state.outbox.some(
          (o) =>
            o.phone === c.phone &&
            (o.kind === 'assistant' || o.kind === 'staff') &&
            o.status === 'sending',
        ),
        'Uma resposta já está sendo enviada. Tente assumir em instantes.',
      )
      requireRule(
        !command.professionalId || state.professionals.some((p) => p.id === command.professionalId),
        'Profissional inválido.',
      )
      c.mode = command.mode
      c.assignee = command.mode === 'human' ? (command.professionalId ?? c.assignee) : undefined
      c.unread = 0
      if (c.mode === 'closed') c.draft = {}
      if (c.mode !== 'auto')
        state.outbox
          .filter((o) => o.phone === c.phone && o.kind === 'assistant' && o.status === 'pending')
          .forEach((o) => {
            o.status = 'skipped'
          })
      break
    }
    case 'reply': {
      const c = lookupConversation(state, command.phone)
      requireRule(command.note || c.mode === 'human', 'Assuma a conversa antes de responder.')
      if (command.note) append(c, 'note', command.text, now)
      else
        queue(
          state,
          { key: `staff:${id}`, phone: c.phone, kind: 'staff', text: command.text, due: now },
          simulate,
          now,
        )
      break
    }
    case 'read':
      lookupConversation(state, command.phone).unread = 0
      break
    case 'wait':
      requireRule(
        state.pets.some((p) => p.id === command.value.petId) &&
          state.services.some((s) => s.id === command.value.serviceId),
        'Pet ou serviço inválido.',
      )
      state.waitlist.push({ ...command.value, id: uid() })
      break
    case 'resolveWait':
      state.waitlist = state.waitlist.filter((row) => row.id !== command.id)
      break
  }
  state.processed.push(id)
  log(state, command.type, now, actor, reference)
}
