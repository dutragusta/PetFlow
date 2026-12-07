import {
  type State,
  type Appointment,
  type Conversation,
  type Status,
  localDay,
  today,
  tutorInput,
  petInput,
  settingsInput,
  instant,
} from './model'

export function emptyState(): State {
  return {
    version: 1,
    tutors: [],
    pets: [],
    appointments: [],
    packages: [],
    movements: [],
    trips: [],
    payments: [],
    conversations: [],
    outbox: [],
    blocks: [],
    audit: [],
    processed: [],
    inboundIds: [],
    waitlist: [],
    professionals: [],
    services: [],
    settings: settingsInput.parse({
      brand: 'PetFlow',
      assistant: 'Lia',
      greeting: 'Oi! Eu sou a Lia, assistente virtual do PetFlow.',
      tone: 'Cordial',
      start: 480,
      end: 1080,
      days: [1, 2, 3, 4, 5, 6],
      lead: 30,
      cancellation: 120,
      auto: true,
      afterHours: true,
      autoBooking: true,
      tripMinutes: 30,
      transportStart: 480,
      transportEnd: 1110,
      regions: [],
      notifications: true,
      reminders: true,
    }),
  }
}

export function demoState(now = Date.now()): State {
  const state = emptyState()
  const day = today(now)
  state.settings = {
    ...state.settings,
    regions: [
      { name: 'Santana', fee: 1800 },
      { name: 'Casa Verde', fee: 2200 },
      { name: 'Vila Maria', fee: 2500 },
    ],
    faq: 'Aceitamos Pix, dinheiro e cartões. Para orientações sobre cuidados especiais, fale com a equipe.',
  }
  state.professionals = [
    {
      id: 'bia',
      name: 'Beatriz Lima',
      start: 480,
      end: 1080,
      days: [1, 2, 3, 4, 5, 6],
      transport: false,
      active: true,
    },
    {
      id: 'rafa',
      name: 'Rafael Costa',
      start: 480,
      end: 1110,
      days: [1, 2, 3, 4, 5, 6],
      transport: true,
      active: true,
    },
  ]
  const catalog = [
    ['banho', 'Banho', 45, 5200, 6500, 8000, 2],
    ['combo', 'Banho e tosa', 75, 9500, 11500, 14500, 1],
    ['tosa', 'Tosa completa', 60, 7500, 9000, 12000, 1],
    ['higiene', 'Tosa higiênica', 30, 3500, 4500, 5500, 2],
    ['hidra', 'Hidratação', 30, 3200, 4200, 5500, 2],
    ['unhas', 'Corte de unhas', 15, 1800, 2100, 2500, 2],
  ] as const
  for (const [id, name, duration, small, medium, large, capacity] of catalog) {
    state.services.push({
      id,
      name,
      duration,
      capacity,
      prices: { Pequeno: small, Médio: medium, Grande: large },
      professionalIds: capacity === 1 ? ['bia'] : ['bia', 'rafa'],
      active: true,
      description: '',
    })
  }
  const names = [
    'Mariana Alves',
    'Lucas Martins',
    'Camila Rocha',
    'André Ribeiro',
    'Fernanda Melo',
    'Juliana Ramos',
    'Pedro Lima',
    'Isabela Costa',
    'Eduardo Reis',
    'Paula Duarte',
    'Sofia Andrade',
    'Daniel Nunes',
    'Laura Vaz',
    'Renata Freire',
    'Bruno Neves',
    'Ana Lopes',
    'Luiza Castro',
    'Hugo Santos',
    'Vera Borges',
    'Caio Souza',
  ]
  const animals = [
    ['Mel', 'Shih Tzu', 'Pequeno'],
    ['Thor', 'Golden Retriever', 'Grande'],
    ['Luna', 'Spitz Alemão', 'Pequeno'],
    ['Bob', 'Poodle', 'Pequeno'],
    ['Nina', 'Yorkshire', 'Pequeno'],
    ['Simba', 'Beagle', 'Médio'],
    ['Amora', 'Maltês', 'Pequeno'],
    ['Toby', 'SRD', 'Médio'],
    ['Pipoca', 'Shih Tzu', 'Pequeno'],
    ['Max', 'Labrador', 'Grande'],
    ['Cacau', 'Dachshund', 'Pequeno'],
    ['Pingo', 'Pinscher', 'Pequeno'],
    ['Lola', 'Buldogue Francês', 'Médio'],
    ['Flor', 'Lhasa Apso', 'Pequeno'],
    ['Nico', 'Schnauzer', 'Médio'],
    ['Zeca', 'Bichon Frisé', 'Pequeno'],
    ['Bela', 'Cocker Spaniel', 'Médio'],
    ['Billy', 'SRD', 'Médio'],
    ['Maya', 'Border Collie', 'Médio'],
    ['Ozzy', 'SRD', 'Grande'],
    ['Chico', 'Poodle', 'Pequeno'],
    ['Sol', 'SRD', 'Médio'],
    ['Bento', 'Yorkshire', 'Pequeno'],
    ['Jade', 'Maltês', 'Pequeno'],
    ['Duda', 'Pug', 'Pequeno'],
  ]
  state.tutors = names.map((name, i) => ({
    id: `t${i}`,
    ...tutorInput.parse({
      name,
      phone: `550090000${String(i + 1).padStart(4, '0')}`,
      address: 'Rua Fictícia das Patas',
      number: String(10 + i),
      district: ['Santana', 'Casa Verde', 'Vila Maria'][i % 3],
      city: 'São Paulo',
    }),
  }))
  state.pets = animals.map(([name, breed, size], i) => ({
    id: `p${i}`,
    ...petInput.parse({ name, breed, size, tutorId: `t${i < 20 ? i : [0, 4, 5, 8, 12][i - 20]}` }),
  }))
  const rows: [number, string, string, Status][] = [
    [480, 'combo', 'bia', 'Em atendimento'],
    [510, 'banho', 'rafa', 'Confirmado'],
    [570, 'combo', 'bia', 'Pronto'],
    [600, 'banho', 'rafa', 'Confirmado'],
    [660, 'banho', 'bia', 'Aguardando atendimento'],
    [690, 'banho', 'rafa', 'Finalizado'],
    [720, 'higiene', 'bia', 'Finalizado'],
    [765, 'banho', 'rafa', 'Agendado'],
    [780, 'combo', 'bia', 'Agendado'],
    [840, 'banho', 'rafa', 'Agendado'],
    [870, 'tosa', 'bia', 'Agendado'],
    [900, 'hidra', 'rafa', 'Agendado'],
    [945, 'banho', 'bia', 'Agendado'],
    [945, 'banho', 'rafa', 'Confirmado'],
    [1005, 'combo', 'bia', 'Agendado'],
  ]
  state.appointments = rows.map(([start, serviceId, professionalId, status], i): Appointment => {
    const service = state.services.find((v) => v.id === serviceId)!
    return {
      id: `a${i}`,
      petId: `p${i}`,
      serviceId,
      professionalId,
      day,
      start,
      end: start + service.duration,
      status,
      amount: service.prices[state.pets[i].size],
      transport: [0, 3].includes(i),
      package: false,
      notes: '',
      source: i % 3 === 0 ? 'WhatsApp' : 'Painel',
    }
  })
  state.trips = [0, 3].map((i, index) => ({
    id: `trip${i}`,
    appointmentId: `a${i}`,
    driverId: 'rafa',
    pickup: index ? 2 : 5,
    delivery: 0,
    pickupAt: index ? 555 : 450,
    deliveryAt: index ? 645 : 555,
    minutes: 30,
    day,
    address: `Rua Fictícia das Patas, ${10 + i}, Santana, São Paulo`,
    fee: 1800,
    order: index,
  }))
  state.packages = [0, 1, 8, 14].map((i, index) => ({
    id: `pkg${i}`,
    petId: `p${i}`,
    serviceId: 'banho',
    name: '4 banhos mensais',
    total: 4,
    price: 19000,
    created: localDay(day, -14),
    until: localDay(day, [25, 28, 4, -1][index]),
  }))
  state.payments = [
    {
      id: 'pay5',
      reference: 'a5',
      amount: state.appointments[5].amount,
      method: 'Pix',
      at: instant(day, 710),
    },
    {
      id: 'pay6',
      reference: 'a6',
      amount: state.appointments[6].amount,
      method: 'Débito',
      at: instant(day, 735),
    },
  ]
  const chats: Array<[number, Conversation['mode'], string, string?]> = [
    [
      0,
      'auto',
      'Oi! Tem horário para a Mel amanhã?',
      'Oi, Mariana! Posso verificar para a Mel. Qual serviço você prefere?',
    ],
    [
      1,
      'waiting',
      'Olá! Queria falar com alguém da equipe.',
      'Vou encaminhar sua conversa para a equipe.',
    ],
    [2, 'waiting', 'Consigo tirar uma dúvida sobre o pagamento?', 'A equipe pode ajudar com isso.'],
    [
      4,
      'auto',
      'Quantos banhos ainda tenho no pacote?',
      'Posso verificar. É para a Nina ou para a Sol?',
    ],
    [6, 'closed', 'Obrigada pelo atendimento!'],
  ]
  state.conversations = chats.map(([i, mode, client, reply], j) => ({
    id: `c${i}`,
    phone: state.tutors[i].phone,
    mode,
    draft: {},
    unread: mode === 'waiting' ? 1 : 0,
    lastInbound: now - (j + 1) * 900000,
    messages: [
      { id: `m${i}`, side: 'client', text: client, at: now - (j + 1) * 900000 },
      ...(reply
        ? [
            {
              id: `r${i}`,
              side: 'assistant' as const,
              text: reply,
              at: now - (j + 1) * 900000 + 1000,
              delivery: 'simulated',
            },
          ]
        : []),
    ],
  }))
  return state
}
