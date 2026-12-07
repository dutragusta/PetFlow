import { addDays, format, parseISO } from 'date-fns'
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'
import { ptBR } from 'date-fns/locale'
import { z } from 'zod'

export const zone = 'America/Sao_Paulo'
export const today = (now = Date.now()) => formatInTimeZone(now, zone, 'yyyy-MM-dd')
export const localDay = (day: string, offset: number) =>
  format(addDays(parseISO(day), offset), 'yyyy-MM-dd')
export const weekday = (day: string) => parseISO(day).getDay()
export const dateLabel = (day: string, pattern = "EEEE, d 'de' MMMM") =>
  format(parseISO(day), pattern, { locale: ptBR })
export const dayLabel = (day: string) => dateLabel(day, 'dd/MM/yyyy')
export const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
export const instant = (day: string, minute: number) =>
  fromZonedTime(`${day}T${clock(minute)}:00`, zone).getTime()
export const money = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
export function phoneNumber(text: string) {
  const digits = text.replace(/\D/g, '')
  return digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
}
export const uid = () => crypto.randomUUID()

export const sizes = ['Pequeno', 'Médio', 'Grande'] as const
export const statuses = [
  'Agendado',
  'Confirmado',
  'Aguardando atendimento',
  'Em atendimento',
  'Pronto',
  'Finalizado',
  'Cancelado',
  'Não compareceu',
] as const
export const pickupSteps = [
  'Busca solicitada',
  'Busca confirmada',
  'Aguardando saída',
  'A caminho',
  'Pet coletado',
  'Pet no estabelecimento',
] as const
export const deliverySteps = [
  'Aguardando liberação',
  'Aguardando saída',
  'Em rota',
  'Entregue',
] as const
export const methods = ['Pix', 'Dinheiro', 'Crédito', 'Débito', 'Outros'] as const
export const labels = {
  auto: 'Automatizada',
  waiting: 'Aguardando equipe',
  human: 'Em atendimento',
  closed: 'Encerrada',
} as const
const required = z.string().trim().min(1).max(160)
const optional = z.string().trim().max(500).default('')
const id = z.string().min(1).max(160)
const day = z.iso.date()
const time = z.number().int().min(0).max(1439)
const cents = z.number().int().min(0).max(100000000)
const phone = z
  .string()
  .max(28)
  .transform(phoneNumber)
  .pipe(z.string().regex(/^\d{10,15}$/, 'Informe um telefone válido.'))
const status = z.enum(statuses)
export const tutorInput = z.object({
  name: required,
  phone,
  address: optional,
  district: optional,
  number: optional,
  complement: optional,
  city: optional,
  postal: optional,
  reference: optional,
  notes: optional,
  notifications: z.boolean().default(true),
  marketing: z.boolean().default(false),
})
export const petInput = z.object({
  tutorId: id,
  name: required,
  breed: required,
  size: z.enum(sizes),
  species: required.default('Cão'),
  coat: optional,
  birth: z.union([day, z.literal('')]).default(''),
  notes: optional,
  behavior: optional,
  allergies: optional,
})
export const serviceInput = z.object({
  name: required,
  description: optional,
  duration: z.number().int().min(15).max(480),
  capacity: z.number().int().min(1).max(10),
  prices: z.object({ Pequeno: cents, Médio: cents, Grande: cents }),
  professionalIds: z.array(id).min(1),
  active: z.boolean(),
  priceRules: z
    .array(
      z
        .object({ breed: optional, coat: optional, amount: cents })
        .refine((r) => !!(r.breed || r.coat), 'Informe raça ou pelagem.'),
    )
    .max(30)
    .optional(),
})
export const professionalInput = z
  .object({
    name: required,
    start: time,
    end: time,
    days: z.array(z.number().int().min(0).max(6)).min(1),
    transport: z.boolean(),
    active: z.boolean(),
  })
  .refine((v) => v.end > v.start, 'A saída deve ser posterior à entrada.')
export const settingsInput = z
  .object({
    brand: required,
    assistant: required,
    greeting: required,
    tone: z.enum(['Cordial', 'Direto']),
    start: time,
    end: time,
    days: z.array(z.number().int().min(0).max(6)).min(1),
    lead: z.number().int().min(0).max(10080),
    cancellation: z.number().int().min(0).max(10080),
    auto: z.boolean(),
    afterHours: z.boolean(),
    autoBooking: z.boolean(),
    address: optional,
    faq: optional,
    policy: optional,
    tripMinutes: z.number().int().min(15).max(120),
    transportStart: time,
    transportEnd: time,
    regions: z.array(z.object({ name: required, fee: cents })).max(30),
    notifications: z.boolean(),
    reminders: z.boolean(),
  })
  .refine(
    (v) => v.end > v.start && v.transportEnd > v.transportStart,
    'Revise os horários de encerramento.',
  )
export const bookingInput = z.object({
  petId: id,
  serviceId: id,
  day,
  start: time,
  professionalId: id.optional(),
  transport: z.boolean().default(false),
  package: z.boolean().default(true),
  notes: optional,
})
export const packageInput = z.object({
  petId: id,
  serviceId: id,
  name: required,
  total: z.number().int().min(1).max(99),
  price: cents,
  until: day,
})
const templateInput = packageInput
  .omit({ petId: true, until: true })
  .extend({ validDays: z.number().int().min(1).max(730) })
const campaignKind = z.enum(['inactive', 'expired', 'unbooked', 'cancellations'])
export const commandInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tutor'), id: id.optional(), value: tutorInput }),
  z.object({ type: z.literal('pet'), id: id.optional(), value: petInput }),
  z.object({ type: z.literal('service'), id: id.optional(), value: serviceInput }),
  z.object({ type: z.literal('professional'), id: id.optional(), value: professionalInput }),
  z.object({ type: z.literal('settings'), value: settingsInput }),
  z.object({ type: z.literal('book'), id: id.optional(), value: bookingInput }),
  z.object({
    type: z.literal('recurring'),
    value: bookingInput,
    count: z.number().int().min(2).max(8),
    every: z.union([z.literal(7), z.literal(14), z.literal(28)]),
  }),
  z.object({ type: z.literal('status'), id, value: status }),
  z.object({ type: z.literal('package'), value: packageInput }),
  z.object({ type: z.literal('packageTemplate'), id: id.optional(), value: templateInput }),
  z.object({
    type: z.literal('campaign'),
    value: z.object({
      name: required,
      kind: campaignKind,
      days: z.number().int().min(1).max(365),
      text: z.string().trim().min(1).max(500),
    }),
  }),
  z.object({ type: z.literal('approveCampaign'), id }),
  z.object({ type: z.literal('refund'), id }),
  z.object({ type: z.literal('discount'), id, amount: cents, reason: required }),
  z.object({ type: z.literal('payment'), id, amount: cents.min(1), method: z.enum(methods) }),
  z.object({
    type: z.literal('trip'),
    id,
    kind: z.enum(['pickup', 'delivery']),
    value: z.number().int().min(0).max(5),
  }),
  z.object({ type: z.literal('tripOrder'), id, direction: z.union([z.literal(-1), z.literal(1)]) }),
  z.object({
    type: z.literal('block'),
    value: z.object({
      day,
      start: time,
      end: time,
      notes: required,
      professionalId: id.optional(),
    }),
  }),
  z.object({ type: z.literal('unblock'), id }),
  z.object({
    type: z.literal('inbox'),
    phone,
    mode: z.enum(['auto', 'human', 'closed']),
    professionalId: id.optional(),
  }),
  z.object({
    type: z.literal('reply'),
    phone,
    text: z.string().trim().min(1).max(1500),
    note: z.boolean().default(false),
  }),
  z.object({ type: z.literal('read'), phone }),
  z.object({
    type: z.literal('wait'),
    value: z.object({ petId: id, serviceId: id, notes: optional }),
  }),
  z.object({ type: z.literal('resolveWait'), id }),
])
export type Command = z.input<typeof commandInput>
export type Role = 'admin' | 'operational'
export type Tutor = z.output<typeof tutorInput> & { id: string }
export type Pet = z.output<typeof petInput> & { id: string }
export type Service = z.output<typeof serviceInput> & { id: string }
export type Professional = z.output<typeof professionalInput> & { id: string }
export type Settings = z.output<typeof settingsInput>
export type Booking = z.output<typeof bookingInput>
export type Status = (typeof statuses)[number]
export type Appointment = Booking & {
  id: string
  end: number
  professionalId: string
  status: Status
  packageId?: string
  scheduleRevision?: number
  discount?: number
  amount: number
  source: 'WhatsApp' | 'Painel'
}
export type BathPackage = z.output<typeof packageInput> & { id: string; created: string }
export type PackageTemplate = z.output<typeof templateInput> & { id: string }
export type Campaign = {
  id: string
  name: string
  kind: z.output<typeof campaignKind>
  days: number
  text: string
  recipients: string[]
  createdAt: number
  approvedAt?: number
}
export type Movement = {
  id: string
  packageId: string
  appointmentId: string
  delta: -1 | 1
  at: number
}
export type Trip = {
  id: string
  appointmentId: string
  driverId: string
  pickup: number
  delivery: number
  pickupAt: number
  deliveryAt: number
  minutes: number
  day: string
  address: string
  fee: number
  order: number
}
export type Payment = {
  id: string
  reference: string
  amount: number
  method: (typeof methods)[number]
  at: number
}
export type Message = {
  id: string
  side: 'client' | 'assistant' | 'staff' | 'note' | 'notification'
  text: string
  at: number
  delivery?: string
}
export type Intent =
  | 'book'
  | 'reschedule'
  | 'cancel'
  | 'price'
  | 'slots'
  | 'package'
  | 'status'
  | 'human'
  | 'renew'
  | 'transport'
  | 'list'
  | 'faq'
export type Draft = {
  intent?: Intent
  touched?: number
  petId?: string
  serviceId?: string
  day?: string
  start?: number
  transport?: boolean
  addressConfirmed?: boolean
  appointmentId?: string
  quote?: string
  addressStep?: 'street' | 'district'
  addressLine?: string
  registration?: 'name' | 'pet' | 'breed' | 'size'
  pendingPet?: string
  pendingBreed?: string
  misses?: number
}
export type Conversation = {
  id: string
  phone: string
  mode: keyof typeof labels
  messages: Message[]
  draft: Draft
  assignee?: string
  unread: number
  lastInbound?: number
  reason?: string
}
export type Outgoing = {
  id: string
  key: string
  phone: string
  text: string
  due: number
  kind: 'assistant' | 'staff' | 'notification'
  event?: string
  status:
    | 'pending'
    | 'sending'
    | 'sent'
    | 'delivered'
    | 'read'
    | 'failed'
    | 'unknown'
    | 'simulated'
    | 'skipped'
  attempts: number
  claimedAt?: number
  metaId?: string
  failure?: string
  appointmentId?: string
}
export type State = {
  version: 1
  settings: Settings
  tutors: Tutor[]
  pets: Pet[]
  services: Service[]
  professionals: Professional[]
  appointments: Appointment[]
  packages: BathPackage[]
  movements: Movement[]
  trips: Trip[]
  payments: Payment[]
  conversations: Conversation[]
  outbox: Outgoing[]
  blocks: Array<{
    id: string
    day: string
    start: number
    end: number
    notes: string
    professionalId?: string
  }>
  audit: Array<{ id: string; at: number; action: string; reference?: string; actor: string }>
  processed: string[]
  inboundIds: string[]
  templates?: PackageTemplate[]
  campaigns?: Campaign[]
  maintenanceDay?: string
  waitlist: Array<{ id: string; petId: string; serviceId: string; notes: string }>
}

export const active = (appointment: Appointment) =>
  !['Cancelado', 'Não compareceu', 'Finalizado'].includes(appointment.status)
export const mapsLink = (address: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)
export const fullAddress = (tutor: Tutor) =>
  [tutor.address, tutor.number, tutor.complement, tutor.district, tutor.city, tutor.postal]
    .filter(Boolean)
    .join(', ')
