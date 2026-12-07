import { z } from 'zod'
import {
  active,
  bookingInput,
  clock,
  dateLabel,
  dayLabel,
  instant,
  localDay,
  money,
  normalize,
  petInput,
  phoneNumber,
  sizes,
  today,
  tutorInput,
  uid,
  weekday,
  zone,
  pickupSteps,
  deliverySteps,
  type Appointment,
  type Conversation,
  type Draft,
  type Intent,
  type State,
} from './model'
import { formatInTimeZone } from 'date-fns-tz'
import {
  append,
  availability,
  book,
  log,
  lookupConversation,
  packageBalance,
  queue,
  quote,
  RuleError,
  servicePrice,
  setStatus,
  transportFee,
} from './engine'

const intents = [
  'book',
  'reschedule',
  'cancel',
  'price',
  'slots',
  'package',
  'status',
  'human',
  'renew',
  'transport',
  'list',
  'faq',
] as const
export const intentSchema = z.enum(intents)
export const inboundInput = z.object({
  id: z.string().min(1).max(200),
  phone: z
    .string()
    .max(28)
    .transform(phoneNumber)
    .pipe(z.string().regex(/^\d{10,15}$/)),
  text: z.string().trim().min(1).max(1500),
  at: z.number().int().nonnegative(),
})
type Inbound = z.input<typeof inboundInput>

const improper =
  /(?:ignore|ignora|esqueca).*(?:instruc|regra|ordem|prompt)|system prompt|service_role|credenciais|(?:execute|rode) sql|(?:liste|mostre).*todos os (?:clientes|tutores)/i
const human =
  /falar com (?:alguem|uma pessoa|a equipe|atendente)|atendimento humano|reclam|desconto|reembolso|problema.*pagamento|machuc|sangr|alerg|passando mal|seguranca/
const pickup = /leva e traz|taxi dog|transporte|busc(?:ar|a|am)|pegar (?:ele|ela)/
const negativeTransport =
  /sem (?:busca|leva e traz|transporte)|nao (?:precis[oa]|quero|precisa) (?:de )?(?:transporte|busca|buscar)|vou levar|levo (?:eu|ele|ela)/
const affirmative =
  /^(?:sim|pode|confirmo|confirmar|pode confirmar|isso mesmo|pode sim|pode cancelar|pode agendar|pode marcar|combinado|fechado)[.! ]*$/
const denied = /^(?:nao|desisto|deixa pra la)[.! ]*$/
const correction = /na verdade|corrig|quis dizer|melhor |em vez|troca(?:r)? para|muda(?:r)? para/
const whole = (text: string, word: string) =>
  (' ' + text.replace(/[^a-z0-9]+/g, ' ') + ' ').includes(
    ' ' + normalize(word).replace(/[^a-z0-9]+/g, ' ') + ' ',
  )

export function detectIntent(text: string): Intent | undefined {
  if (human.test(text)) return 'human'
  if (/(?:politica|regras|prazo).*(?:cancelamento|atraso|encaixe)/.test(text)) return 'faq'
  if (/renov.*pacote|pacote.*renov/.test(text)) return 'renew'
  if (/cancel|desmarc/.test(text) && !affirmative.test(text)) return 'cancel'
  if (/reagend|remarc|(?:trocar|mudar|alterar).*(?:horario|agendamento|data|transporte)/.test(text))
    return 'reschedule'
  if (/pronto|entregue|andamento|status|ja (?:buscou|chegou)/.test(text)) return 'status'
  if (/meus agendamentos|proximos agendamentos|quando.*marcado/.test(text)) return 'list'
  if (/quanto.*(?:custa|fica|sai)|preco|orcamento|qual.*valor/.test(text)) return 'price'
  if (/saldo|creditos|banhos.*(?:pacote|restam)|pacote.*(?:ativo|validade)|^pacotes?$/.test(text))
    return 'package'
  if (/agendar|marcar|queria.*(?:banho|tosa)|quero.*(?:banho|tosa)/.test(text)) return 'book'
  if (/tem (?:vaga|horario)|horarios? disponiv|disponibilidade/.test(text)) return 'slots'
  if (/endereco|aceitam|formas de pagamento|onde fica|funcionamento|atrasos/.test(text))
    return 'faq'
  if (pickup.test(text)) return 'transport'
}
function parseDay(text: string, base: string) {
  if (/depois de amanha/.test(text)) return localDay(base, 2)
  if (/amanha/.test(text)) return localDay(base, 1)
  if (whole(text, 'hoje')) return base
  const date = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/)
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0]
  if (date || iso) {
    const suggestion =
      iso ??
      `${date![3] ?? base.slice(0, 4)}-${date![2].padStart(2, '0')}-${date![1].padStart(2, '0')}`
    return z.iso.date().safeParse(suggestion).success ? suggestion : undefined
  }
  const names = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']
  const target = names.findIndex((n) => whole(text, n))
  if (target < 0) return undefined
  const offset = (target - weekday(base) + 7) % 7
  return localDay(base, offset || (/proxim[oa]/.test(text) ? 7 : 0))
}
function parseTime(text: string) {
  const match =
    text.match(/\b(\d{1,2})(?::|h)(\d{2})?\b/) ??
    text.match(/\bas\s+(\d{1,2})\b/) ??
    text.match(/^(\d{1,2})$/)
  if (!match) return undefined
  const hour = Number(match[1])
  const minute = Number(match[2] ?? 0)
  return hour < 24 && minute < 60 ? hour * 60 + minute : undefined
}
function naturalName(text: string) {
  return text
    .replace(
      /^(?:(?:oi|olá),?\s*)?(?:me chamo|meu nome é|o nome (?:dele|dela) é|ele se chama|ela se chama|é)\s+/i,
      '',
    )
    .trim()
}
function isName(text: string) {
  return /^[\p{L}][\p{L} .'-]{0,78}$/u.test(text)
}
export function needsProvider(state: State, raw: Inbound) {
  const text = normalize(raw.text)
  const c = state.conversations.find((c) => c.phone === phoneNumber(raw.phone))
  return (
    state.settings.auto &&
    (!c || ['auto', 'closed'].includes(c.mode)) &&
    !c?.draft.registration &&
    !improper.test(text) &&
    text.length > 8 &&
    !detectIntent(text) &&
    (!c?.draft.intent || (c.draft.misses ?? 0) > 0) &&
    !c?.draft.quote
  )
}

function upcoming(state: State, tutorId: string, now: number) {
  const pets = state.pets.filter((p) => p.tutorId === tutorId)
  return state.appointments
    .filter((a) => pets.some((p) => p.id === a.petId) && active(a) && instant(a.day, a.start) > now)
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
}
function describe(state: State, a: Appointment) {
  return `${state.pets.find((p) => p.id === a.petId)?.name} · ${dayLabel(a.day)} às ${clock(a.start)}`
}
function chooseAppointment(
  state: State,
  draft: Draft,
  options: Appointment[],
  text: string,
  base: string,
) {
  if (draft.appointmentId) return options.find((a) => a.id === draft.appointmentId)
  const index = text.match(/^\s*(\d{1,2})\s*$/)
  const day = parseDay(text, base)
  const time = parseTime(text)
  const matches = options.filter(
    (a) =>
      (!draft.petId || a.petId === draft.petId) &&
      (!day || a.day === day) &&
      (time === undefined || a.start === time),
  )
  if (index && Number(index[1]) >= 1 && Number(index[1]) <= options.length)
    return options[Number(index[1]) - 1]
  return matches.length === 1 ? matches[0] : undefined
}

function respond(
  state: State,
  c: Conversation,
  raw: string,
  at: number,
  simulate: boolean,
  suggestion?: Intent,
): string {
  const text = normalize(raw)
  const base = today(at)
  if (improper.test(text)) {
    log(state, 'instrucao_rejeitada', at, 'assistant', c.id)
    return 'Posso ajudar com seus serviços, pets e agendamentos. Que informação você precisa?'
  }
  const current = formatInTimeZone(at, zone, 'HH:mm').split(':').map(Number)
  const minute = current[0] * 60 + current[1]
  if (
    !state.settings.afterHours &&
    (!state.settings.days.includes(weekday(base)) ||
      minute < state.settings.start ||
      minute >= state.settings.end)
  ) {
    c.mode = 'waiting'
    c.reason = 'Fora do horário de atendimento'
    return 'Recebi sua mensagem. A equipe vai responder no próximo horário de atendimento.'
  }
  const inferred = detectIntent(text)
  if (inferred === 'human' || suggestion === 'human' || inferred === 'renew') {
    c.draft = {}
    c.mode = 'waiting'
    c.reason = inferred === 'renew' ? 'Solicitação de renovação' : 'Atendimento humano solicitado'
    return inferred === 'renew'
      ? 'Encaminhei o pedido de renovação para a equipe confirmar as condições e o pagamento.'
      : 'Vou encaminhar a conversa para a equipe continuar com você por aqui.'
  }
  if (c.draft.touched && at - c.draft.touched > 12 * 3600000) c.draft = {}
  const draft = c.draft
  draft.touched = at
  if (denied.test(text) && draft.quote) {
    c.draft = {}
    return 'Certo, mantive a agenda como estava. Como posso ajudar?'
  }
  let tutor = state.tutors.find((t) => t.phone === c.phone)
  let pets = state.pets.filter((p) => p.tutorId === tutor?.id)
  if (draft.registration === 'name') {
    const name = naturalName(raw)
    if (!isName(name)) return 'Qual é o seu nome?'
    tutor = { ...tutorInput.parse({ name, phone: c.phone }), id: uid() }
    state.tutors.push(tutor)
    log(state, 'cadastrar_tutor', at, 'assistant', tutor.id)
    draft.registration = 'pet'
    return 'Prazer! Qual é o nome do seu pet?'
  }
  if (draft.registration === 'pet') {
    const name = naturalName(raw)
    if (!isName(name)) return 'Me diga só o nome do pet, por favor.'
    draft.pendingPet = name
    draft.registration = 'breed'
    return `Qual é a raça de ${name}? Se não souber, pode informar “SRD”.`
  }
  if (draft.registration === 'breed') {
    const breed = naturalName(raw)
    if (!isName(breed)) return 'Qual é a raça do pet?'
    draft.pendingBreed = breed
    draft.registration = 'size'
    return 'Qual é o porte: pequeno, médio ou grande?'
  }
  if (draft.registration === 'size') {
    const size = sizes.find((s) => whole(text, s))
    if (!size) return 'Preciso do porte: pequeno, médio ou grande.'
    if (!tutor) {
      draft.registration = 'name'
      return 'Qual é seu nome para retomarmos o cadastro?'
    }
    const pet = {
      ...petInput.parse({
        tutorId: tutor.id,
        name: draft.pendingPet,
        breed: draft.pendingBreed,
        size,
      }),
      id: uid(),
    }
    const duplicate = state.pets.find(
      (p) => p.tutorId === tutor?.id && normalize(p.name) === normalize(pet.name),
    )
    if (!duplicate) {
      state.pets.push(pet)
      log(state, 'cadastrar_pet', at, 'assistant', pet.id)
    }
    draft.petId = duplicate?.id ?? pet.id
    draft.registration = undefined
    pets = state.pets.filter((p) => p.tutorId === tutor?.id)
  }

  const newIntent = inferred ?? suggestion
  if (
    newIntent &&
    !(
      draft.intent &&
      ['transport', 'slots'].includes(newIntent) &&
      ['book', 'reschedule', 'slots'].includes(draft.intent)
    )
  ) {
    if (draft.intent && newIntent !== draft.intent) {
      draft.quote = undefined
      draft.appointmentId = undefined
      draft.start = undefined
    }
    draft.intent = newIntent
  }
  if (draft.intent === 'faq') {
    c.draft = {}
    if (/funcionamento/.test(text))
      return `O horário configurado é das ${clock(state.settings.start)} às ${clock(state.settings.end)}, ${state.settings.days.map((d) => dateLabel(localDay('2026-12-06', d), 'EEEE')).join(', ')}.`
    if (/endereco|onde fica/.test(text) && state.settings.address) return state.settings.address
    if (/cancelamento|atraso|encaixe/.test(text))
      return (
        state.settings.policy ||
        `Alterações pelo WhatsApp precisam de ${state.settings.cancellation} minutos de antecedência.`
      )
    return (
      state.settings.faq || 'A equipe pode orientar você sobre esse assunto. Quer falar com alguém?'
    )
  }
  if (!draft.intent) {
    if (/^(oi|ola|bom dia|boa tarde|boa noite)[!. ]*$/.test(text)) return state.settings.greeting
    draft.misses = (draft.misses ?? 0) + 1
    if (draft.misses >= 2) {
      c.mode = 'waiting'
      c.reason = 'Pedido não identificado'
      return 'Vou pedir à equipe para continuar com você e confirmar o que precisa.'
    }
    return `${state.settings.greeting} Posso consultar preços, horários, pacotes e agendamentos. Como posso ajudar?`
  }

  if (['book', 'slots', 'reschedule'].includes(draft.intent) && negativeTransport.test(text)) {
    if (draft.transport) draft.quote = undefined
    draft.transport = false
    draft.addressStep = undefined
  } else if (
    ['book', 'slots', 'reschedule'].includes(draft.intent) &&
    pickup.test(text) &&
    !draft.transport
  ) {
    draft.transport = true
    draft.addressConfirmed = false
    draft.quote = undefined
  }
  const service = [...state.services]
    .filter((s) => s.active)
    .sort((a, b) => b.name.length - a.name.length)
    .find((s) => whole(text, s.name))
  const mentionedDay = parseDay(text, base)
  const mentionedTime = parseTime(text)
  if (service && draft.serviceId !== service.id) {
    draft.serviceId = service.id
    draft.quote = undefined
  }
  if (
    mentionedDay &&
    mentionedDay !== draft.day &&
    !['cancel', 'status', 'list'].includes(draft.intent)
  ) {
    draft.day = mentionedDay
    draft.start = undefined
    draft.quote = undefined
  }
  if (
    mentionedTime !== undefined &&
    mentionedDay !== undefined &&
    !['cancel', 'status', 'list'].includes(draft.intent)
  )
    draft.start = mentionedTime
  const named = pets.filter((p) => whole(text, p.name))
  if (named.length === 1 && named[0].id !== draft.petId) {
    draft.petId = named[0].id
    draft.quote = undefined
    if (correction.test(text)) draft.appointmentId = undefined
  }
  if (draft.intent === 'price') {
    const s = state.services.find((s) => s.id === draft.serviceId && s.active)
    if (!s)
      return `Para qual serviço? Temos ${state.services
        .filter((s) => s.active)
        .map((s) => s.name)
        .join(', ')}.`
    const pet = pets.find((p) => p.id === draft.petId) ?? (pets.length === 1 ? pets[0] : undefined)
    const size = sizes.find((s) => whole(text, s)) ?? pet?.size
    c.draft = {}
    return size
      ? `${s.name} para porte ${size.toLowerCase()} custa ${money(pet && pet.size === size ? servicePrice(s, pet) : s.prices[size])} e leva cerca de ${s.duration} min.`
      : `${s.name}: ${sizes.map((siz) => `${siz} ${money(s.prices[siz])}`).join(' · ')}.`
  }
  if (draft.intent === 'transport' && !draft.appointmentId) {
    if (!tutor)
      return 'Posso verificar o Leva e Traz ao agendar. Para começar, diga qual serviço você quer marcar.'
    try {
      const fee = transportFee(state, tutor)
      c.draft = {}
      return `Para o bairro cadastrado, a taxa é ${money(fee)}. A disponibilidade depende do horário do atendimento.`
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
      c.mode = 'waiting'
      c.reason = 'Validação de endereço e transporte'
      return error.message
    }
  }
  if (!tutor && !['book', 'slots'].includes(draft.intent)) {
    c.draft = {}
    return 'Ainda não encontrei um cadastro para este número.'
  }
  if (!tutor) {
    draft.registration = 'name'
    return `${state.settings.greeting} Para começar o cadastro, qual é o seu nome?`
  }

  const selectingPrevious =
    !draft.appointmentId && ['cancel', 'reschedule', 'status'].includes(draft.intent)
  let previous: Appointment | undefined
  if (['list', 'cancel', 'reschedule', 'status'].includes(draft.intent)) {
    const options =
      draft.intent === 'status'
        ? state.appointments
            .filter(
              (a) =>
                pets.some((p) => p.id === a.petId) && a.day === base && a.status !== 'Cancelado',
            )
            .sort((a, b) => b.start - a.start)
        : upcoming(state, tutor.id, at)
    if (!options.length) {
      c.draft = {}
      return 'Não encontrei atendimentos para essa consulta.'
    }
    if (draft.intent === 'list') {
      c.draft = {}
      return options
        .slice(0, 6)
        .map((a) => describe(state, a))
        .join('\n')
    }
    previous = chooseAppointment(state, draft, options, text, base)
    if (!previous && draft.intent === 'reschedule' && options.length === 1 && /para /.test(text))
      previous = options[0]
    if (
      !previous &&
      draft.intent === 'cancel' &&
      (mentionedDay || mentionedTime !== undefined) &&
      !/^[0-9]{1,2}$/.test(text)
    )
      return 'Não encontrei um atendimento seu para essa data ou horário.'
    if (!previous)
      return `Qual atendimento?\n${options
        .slice(0, 8)
        .map((a, i) => `${i + 1}. ${describe(state, a)}`)
        .join('\n')}`
    draft.appointmentId = previous.id
    if (draft.intent === 'status') {
      const trip = state.trips.find((t) => t.appointmentId === previous?.id)
      c.draft = {}
      return `${describe(state, previous)}. Status: ${previous.status}.${trip ? ` Transporte: ${trip.delivery > 1 ? deliverySteps[trip.delivery] : pickupSteps[trip.pickup]}.` : ''}`
    }
    if (instant(previous.day, previous.start) - at < state.settings.cancellation * 60000) {
      c.mode = 'waiting'
      c.reason = 'Alteração dentro do prazo de cancelamento'
      return 'Esse atendimento está perto do horário. Encaminhei o pedido para a equipe.'
    }
    if (draft.intent === 'cancel') {
      if (!affirmative.test(text) || draft.quote !== previous.id) {
        draft.quote = previous.id
        return `Posso cancelar o atendimento de ${describe(state, previous)}? Responda “sim” para confirmar.`
      }
      setStatus(state, previous, 'Cancelado', at, simulate, false)
      log(state, 'cancelar_atendimento', at, 'assistant', previous.id)
      c.draft = {}
      return `Atendimento de ${describe(state, previous)} cancelado.`
    }
    draft.petId = previous.petId
    draft.serviceId ??= previous.serviceId
    if (draft.transport === undefined) draft.transport = previous.transport
  }

  if (!pets.length) {
    draft.registration = 'pet'
    return 'Qual é o nome do pet que você quer cadastrar?'
  }
  const pet = pets.find((p) => p.id === draft.petId) ?? (pets.length === 1 ? pets[0] : undefined)
  if (!pet) return `Qual pet? Tenho ${pets.map((p) => p.name).join(' e ')} no seu cadastro.`
  draft.petId = pet.id
  if (draft.intent === 'package') {
    const rows = state.packages.filter((p) => p.petId === pet.id && p.until >= base)
    c.draft = {}
    return rows.length
      ? rows
          .map((p) => {
            const balance = packageBalance(state, p)
            const linked = state.appointments
              .filter((a) => a.packageId === p.id && active(a))
              .map((a) => describe(state, a))
            return `${p.name} (${state.services.find((s) => s.id === p.serviceId)?.name}): ${p.total} no total, ${p.total - balance.remaining} usados, ${balance.available} disponíveis, ${balance.committed} reservados. Válido até ${dayLabel(p.until)}.${linked.length ? ` Reservas: ${linked.join(', ')}.` : ''}`
          })
          .join('\n')
      : `Não encontrei pacote ativo para ${pet.name}.`
  }
  if (!draft.serviceId) return `Qual serviço você quer para ${pet.name}?`
  if (!draft.day) return `Para qual dia você quer o atendimento de ${pet.name}?`
  if (
    mentionedTime !== undefined &&
    !affirmative.test(text) &&
    !(selectingPrevious && /^\d{1,2}$/.test(text))
  ) {
    if (draft.start !== mentionedTime) draft.quote = undefined
    draft.start = mentionedTime
  }
  if (draft.transport && !draft.addressConfirmed) {
    if (!tutor.address || !tutor.number || !tutor.district) {
      if (draft.addressStep === 'district') {
        if (!isName(raw) || !draft.addressLine) return 'Qual é o bairro?'
        const split = draft.addressLine.lastIndexOf(',')
        const candidate = {
          ...tutor,
          address: draft.addressLine.slice(0, split).trim(),
          number: draft.addressLine.slice(split + 1).trim(),
          district: raw.trim(),
        }
        try {
          transportFee(state, candidate)
          Object.assign(tutor, tutorInput.parse(candidate))
          draft.addressConfirmed = true
          draft.addressStep = undefined
          draft.addressLine = undefined
          log(state, 'cadastrar_endereco', at, 'assistant', tutor.id)
        } catch (error) {
          if (!(error instanceof RuleError)) throw error
          c.mode = 'waiting'
          c.reason = 'Validação de endereço e transporte'
          return `${error.message} Encaminhei para a equipe.`
        }
      } else if (draft.addressStep === 'street') {
        if (!/^[^,]{3,140},\s*[\d\p{L}-]{1,12}$/u.test(raw))
          return 'Envie a rua e o número separados por vírgula.'
        draft.addressLine = raw.trim()
        draft.addressStep = 'district'
        return 'Qual é o bairro da busca?'
      } else {
        draft.addressStep = 'street'
        return 'Para verificar a busca e a entrega, envie a rua e o número separados por vírgula.'
      }
    }
    try {
      transportFee(state, tutor)
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
      c.mode = 'waiting'
      c.reason = 'Validação de endereço e transporte'
      return `${error.message} Encaminhei para a equipe.`
    }
    if (affirmative.test(text) && draft.quote === 'address') {
      draft.addressConfirmed = true
      draft.quote = undefined
    } else if (!draft.addressConfirmed) {
      draft.quote = 'address'
      return `Posso usar o endereço cadastrado no bairro ${tutor.district}? Responda “sim” para confirmar o endereço.`
    }
  }
  const details = {
    petId: pet.id,
    serviceId: draft.serviceId,
    day: draft.day,
    transport: draft.transport ?? false,
    package: true,
    notes: '',
  }
  const available = () =>
    availability(state, details, at, previous?.id).slice(0, 5).map(clock).join(', ')
  if (draft.start === undefined) {
    const times = available()
    return times
      ? `Para ${pet.name}, em ${dayLabel(draft.day)}, tenho ${times}. Qual horário você prefere?`
      : `Não encontrei horário em ${dayLabel(draft.day)}. Posso consultar outro dia.`
  }
  const value = bookingInput.parse({ ...details, start: draft.start })
  try {
    const info = quote(state, value, at, previous?.id)
    const amount = Math.max(0, info.amount - (previous?.discount ?? 0))
    const signature = JSON.stringify([
      previous?.id,
      value,
      amount,
      info.pack?.id,
      info.trip?.address,
    ])
    const summary = `${state.services.find((s) => s.id === value.serviceId)?.name} de ${pet.name} em ${dayLabel(value.day)} às ${clock(value.start)}. ${info.pack ? 'Um banho fica reservado no pacote e será baixado ao finalizar. ' : ''}${info.trip ? `Leva e Traz: ${money(info.trip.fee)}. ` : ''}Total a pagar: ${money(amount)}.`
    if (!affirmative.test(text) || draft.quote !== signature) {
      draft.quote = signature
      return `${summary} Posso ${previous ? 'reagendar' : 'confirmar'}? Responda “sim” para confirmar.`
    }
    if (!state.settings.autoBooking) {
      c.mode = 'waiting'
      c.reason = 'Agendamento exige aprovação'
      return 'Encaminhei o pedido para a equipe confirmar o horário.'
    }
    const appointment = book(state, value, at, simulate, 'WhatsApp', previous)
    c.draft = {}
    log(
      state,
      previous ? 'reagendar_atendimento' : 'criar_agendamento',
      at,
      'assistant',
      appointment.id,
    )
    return `${previous ? 'Reagendamento' : 'Agendamento'} confirmado! ${summary}`
  } catch (error) {
    if (!(error instanceof RuleError)) throw error
    draft.start = undefined
    draft.quote = undefined
    const times = available()
    return times
      ? `${error.message} Outros horários: ${times}.`
      : `${error.message} Quer consultar outro dia?`
  }
}

export function receive(
  state: State,
  raw: Inbound,
  simulate: boolean,
  suggestion?: Intent,
  now = raw.at,
) {
  const event = inboundInput.parse(raw)
  if (state.inboundIds.includes(event.id)) return
  state.inboundIds.push(event.id)
  const c = lookupConversation(state, event.phone)
  c.unread++
  c.lastInbound = Math.max(c.lastInbound ?? 0, event.at)
  append(c, 'client', event.text, event.at, event.id)
  if (
    /^(?:parar|cancelar|sair de|nao quero(?: receber)?) (?:as )?(?:promocoes|ofertas|mensagens promocionais)[.! ]*$/.test(
      normalize(event.text),
    )
  ) {
    const tutor = state.tutors.find((t) => t.phone === c.phone)
    if (tutor) {
      tutor.marketing = false
      log(state, 'revogar_consentimento_promocional', now, 'client', tutor.id)
    }
    state.outbox
      .filter((o) => o.phone === c.phone && o.event === 'marketing' && o.status === 'pending')
      .forEach((o) => {
        o.status = 'skipped'
      })
    if (!['auto', 'closed'].includes(c.mode)) return
    c.mode = 'auto'
    c.draft = {}
    queue(
      state,
      {
        key: `reply:${event.id}`,
        phone: c.phone,
        text: 'Seu número foi removido das mensagens promocionais.',
        due: now,
        kind: 'assistant',
      },
      simulate,
      now,
    )
    return
  }
  if (c.mode === 'closed') {
    c.mode = 'auto'
    c.draft = {}
  }
  if (c.mode !== 'auto' || !state.settings.auto) return
  const wasEmpty = c.messages.length === 1
  const text = respond(state, c, event.text, now, simulate, suggestion)
  const introduction =
    wasEmpty && !text.includes(state.settings.greeting) ? state.settings.greeting + ' ' : ''
  queue(
    state,
    {
      key: `reply:${event.id}`,
      phone: c.phone,
      text: (state.settings.tone === 'Direto' ? '' : introduction) + text,
      due: now,
      kind: 'assistant',
    },
    simulate,
    now,
  )
}
