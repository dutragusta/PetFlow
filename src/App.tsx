import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Link, Route, Routes, useLocation } from 'react-router-dom'
import {
  ArrowRight,
  Bell,
  Bot,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Ellipsis,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PawPrint,
  Plus,
  Scissors,
  Settings2,
  TrendingUp,
  Truck,
  UsersRound,
  Wallet,
  WifiOff,
  Zap,
} from 'lucide-react'
import { useData } from './data'
import { active, clock, dateLabel, money, today } from './model'
import { packageBalance, paid } from './engine'
import { Button, Empty, Modal } from './components/ui'
import { Agenda, AppointmentDetails, AppointmentRows, BookingForm } from './schedule'
import { Insights } from './insights'
import { Inbox } from './inbox'
import {
  Customers,
  Finance,
  More,
  Packages,
  Professionals,
  Services,
  Settings,
  Transport,
} from './operations'

export const navigation = [
  { path: '/', title: 'Início', icon: LayoutDashboard },
  { path: '/agenda', title: 'Agenda', icon: CalendarDays },
  { path: '/whatsapp', title: 'WhatsApp', icon: MessageCircle },
  { path: '/transporte', title: 'Leva e Traz', icon: Truck },
  { path: '/tutores', title: 'Tutores e pets', icon: PawPrint },
  { path: '/pacotes', title: 'Pacotes', icon: Package },
  { path: '/financeiro', title: 'Financeiro', icon: Wallet },
  { path: '/servicos', title: 'Serviços', icon: Scissors },
  { path: '/profissionais', title: 'Profissionais', icon: UsersRound },
  { path: '/indicadores', title: 'Indicadores e retorno', icon: TrendingUp },
  { path: '/configuracoes', title: 'Configurações', icon: Settings2 },
]
function Network() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const { demo } = useData()
  return online ? null : (
    <div className="network-banner" role="status">
      <WifiOff size={17} />{' '}
      {demo
        ? 'Sem conexão. As mudanças da demonstração ficam neste dispositivo.'
        : 'Sem conexão. Alterações precisam de acesso ao servidor.'}
    </div>
  )
}
export function App() {
  const { state, demo, logout } = useData()
  const [collapsed, setCollapsed] = useState(false)
  const [modal, setModal] = useState<'book' | 'alerts' | 'help' | null>(null)
  const location = useLocation()
  const unread = state.conversations.filter((c) => c.mode === 'waiting').length
  const activeTitle = navigation.find((item) => item.path === location.pathname)?.title ?? 'Mais'
  const book = () => setModal('book')
  return (
    <div className={`app-shell ${collapsed ? 'collapsed' : ''}`}>
      <aside className="sidebar">
        <Link className="brand" to="/" aria-label="PetFlow, início">
          <span className="brand-mark">
            <PawPrint size={23} />
          </span>
          <span className="brand-text">
            <strong>{state.settings.brand}</strong>
            <small>Banho e tosa</small>
          </span>
        </Link>
        <nav aria-label="Navegação principal">
          {[navigation.slice(0, 4), navigation.slice(4)].map((group, i) => (
            <div className="nav-group" key={i}>
              <span className="nav-label">{i ? 'GESTÃO' : 'OPERAÇÃO'}</span>
              {group.map(({ path, title, icon: Icon }) => (
                <NavLink end to={path} key={path} title={title}>
                  <Icon size={20} />
                  <span>{title}</span>
                  {path === '/whatsapp' && unread > 0 && <small>{unread}</small>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => setModal('help')} title="Ajuda">
            <CircleHelp size={20} />
            <span>Ajuda</span>
          </button>
          <button
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            <span>Recolher menu</span>
          </button>
          <div className="team">
            <span className="avatar aqua">PF</span>
            <div>
              <strong>Equipe PetFlow</strong>
              <small>{demo ? 'Demonstração' : 'Área da equipe'}</small>
            </div>
            {!demo && (
              <Button size="icon" variant="ghost" aria-label="Sair" onClick={logout}>
                <LogOut size={18} />
              </Button>
            )}
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="desktop-breadcrumb">
            <span>Operação</span>
            <ChevronRight size={15} />
            <strong>{activeTitle}</strong>
          </div>
          <Link className="mobile-brand" to="/">
            <span className="brand-mark">
              <PawPrint size={19} />
            </span>
            <strong>{state.settings.brand}</strong>
          </Link>
          <div className="topbar-actions">
            {demo && (
              <span className="demo-indicator">
                <i /> Modo demonstração
              </span>
            )}
            <Button
              size="icon"
              variant="ghost"
              aria-label="Notificações"
              className="bell-button"
              onClick={() => setModal('alerts')}
            >
              <Bell size={21} />
              {unread > 0 && <i />}
            </Button>
            <Link
              className="top-avatar avatar aqua"
              to="/configuracoes"
              aria-label="Configurações da equipe"
            >
              PF
            </Link>
          </div>
        </header>
        <Network />
        <main className="main" id="conteudo">
          <Routes>
            <Route path="/" element={<Home onBook={book} />} />
            <Route path="/agenda" element={<Agenda />} />
            <Route path="/whatsapp" element={<Inbox />} />
            <Route path="/transporte" element={<Transport />} />
            <Route path="/mais" element={<More items={navigation.slice(4)} />} />
            <Route path="/tutores" element={<Customers />} />
            <Route path="/pacotes" element={<Packages />} />
            <Route path="/financeiro" element={<Finance />} />
            <Route path="/servicos" element={<Services />} />
            <Route path="/profissionais" element={<Professionals />} />
            <Route path="/indicadores" element={<Insights />} />
            <Route path="/configuracoes" element={<Settings />} />
            <Route
              path="*"
              element={
                <Empty icon={CircleHelp} title="Página não encontrada">
                  <Link to="/">Voltar para o início</Link>
                </Empty>
              }
            />
          </Routes>
        </main>
      </div>
      <Button
        variant="primary"
        className="mobile-fab"
        size="icon"
        aria-label="Novo atendimento"
        onClick={book}
      >
        <Plus size={25} />
      </Button>
      <nav className="mobile-nav" aria-label="Navegação móvel">
        {[...navigation.slice(0, 4), { path: '/mais', title: 'Mais', icon: Ellipsis }].map(
          ({ path, title, icon: Icon }) => (
            <NavLink
              end
              to={path}
              key={path}
              className={
                path === '/mais' && navigation.slice(4).some((n) => n.path === location.pathname)
                  ? 'active'
                  : undefined
              }
            >
              <Icon size={22} />
              <span>{title}</span>
            </NavLink>
          ),
        )}
      </nav>
      {modal === 'book' && <BookingForm onClose={() => setModal(null)} />}
      {modal === 'alerts' && (
        <Modal title="Notificações" onClose={() => setModal(null)}>
          <div className="stack">
            <Link className="menu-row" onClick={() => setModal(null)} to="/whatsapp?fila=waiting">
              <MessageCircle size={21} /> <span>{unread} conversas aguardando a equipe</span>
              <ChevronRight size={18} />
            </Link>
            <Link className="menu-row" onClick={() => setModal(null)} to="/pacotes">
              <Package size={21} /> <span>Saldo e vencimento de pacotes</span>
              <ChevronRight size={18} />
            </Link>
            {state.outbox.filter((m) => ['failed', 'unknown'].includes(m.status)).length > 0 && (
              <p role="status">
                Há mensagens com falha ou envio incerto. Revise o histórico da fila.
              </p>
            )}
          </div>
        </Modal>
      )}
      {modal === 'help' && (
        <Modal title="Ajuda" onClose={() => setModal(null)}>
          <div className="stack">
            <p>
              Abra o WhatsApp para acompanhar as conversas e assumir atendimentos. Use a agenda para
              criar, alterar ou bloquear horários.
            </p>
            {demo && (
              <Link className="btn primary" onClick={() => setModal(null)} to="/whatsapp?simular=1">
                Abrir simulador
              </Link>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
function Stat({
  icon: Icon,
  tone,
  title,
  count,
  note,
  to,
}: {
  icon: typeof CalendarDays
  tone: string
  title: string
  count: number
  note: string
  to: string
}) {
  return (
    <Link to={to} className="stat-card surface">
      <span className={`stat-icon ${tone}`}>
        <Icon size={20} />
      </span>
      <div>
        <span className="stat-label">{title}</span>
        <strong>{count}</strong>
        <small>{note}</small>
      </div>
      <ChevronRight size={16} className="stat-arrow" />
    </Link>
  )
}
function Shortcut({
  icon: Icon,
  tone,
  children,
  to,
}: {
  icon: typeof CalendarDays
  tone: string
  children: ReactNode
  to: string
}) {
  return (
    <Link className="shortcut" to={to}>
      <span className={`stat-icon ${tone}`}>
        <Icon size={18} />
      </span>
      <span>{children}</span>
      <ChevronRight size={17} />
    </Link>
  )
}
function Home({ onBook }: { onBook: () => void }) {
  const { state, demo } = useData()
  const base = today()
  const list = state.appointments
    .filter((a) => a.day === base && a.status !== 'Cancelado')
    .sort((a, b) => a.start - b.start)
  const waiting = state.conversations.filter((c) => c.mode === 'waiting')
  const pendingTrips = state.trips.filter(
    (t) =>
      t.day === base &&
      state.appointments.some((a) => a.id === t.appointmentId && active(a)) &&
      t.delivery < 3,
  )
  const balance = list
    .filter((a) => a.status !== 'Não compareceu')
    .reduce((sum, a) => sum + Math.max(a.amount - paid(state, a.id), 0), 0)
  const ready = list.filter((a) => a.status === 'Pronto').length
  const automatic = list.filter((a) => a.source === 'WhatsApp').length
  const packages = state.packages.filter(
    (p) =>
      p.until >= base &&
      (packageBalance(state, p).available <= 1 ||
        Date.parse(p.until) - Date.parse(base) <= 7 * 86400000),
  ).length
  const [status, setStatus] = useState('Todos')
  const [detail, setDetail] = useState<string>()
  const [offset, setOffset] = useState(0)
  const filtered = status === 'Todos' ? list : list.filter((a) => a.status === status)
  const pageSize = 5
  const next = list.find((a) =>
    ['Agendado', 'Confirmado', 'Aguardando atendimento'].includes(a.status),
  )
  return (
    <>
      <div className="home-heading">
        <div>
          <div className="date-line">
            <CalendarDays size={16} />
            {dateLabel(base)}
          </div>
          <h1>Visão geral</h1>
          <p>Acompanhe os atendimentos e o que precisa da sua equipe hoje.</p>
        </div>
        <Button variant="primary" className="home-new" onClick={onBook}>
          <Plus size={21} /> Novo atendimento
        </Button>
      </div>
      <section className="assistant-band" aria-label="Estado da recepção virtual">
        <div className="assistant-icon">
          <Bot size={28} />
        </div>
        <div className="band-text">
          <div className="band-title">
            <strong>Recepção virtual</strong>
            <span>
              <i />
              {state.settings.auto ? 'Automação ativa' : 'Pausada'}
            </span>
          </div>
          <p>
            {waiting.length
              ? `${waiting.length} ${waiting.length === 1 ? 'conversa precisa' : 'conversas precisam'} da sua equipe.`
              : 'A caixa de entrada está em dia.'}
          </p>
        </div>
        <Link className="band-link" to={demo ? '/whatsapp?simular=1' : '/whatsapp'}>
          {demo ? 'Testar atendimento' : 'Abrir caixa de entrada'}
          <ArrowRight size={18} />
        </Link>
      </section>
      <div className="stats-grid">
        <Stat
          icon={CalendarDays}
          tone="mint"
          title="Atendimentos hoje"
          count={list.length}
          note={`${automatic} pelo WhatsApp`}
          to="/agenda"
        />
        <Stat
          icon={Clock3}
          tone="lavender"
          title="Em atendimento"
          count={list.filter((a) => a.status === 'Em atendimento').length}
          note={`${ready} ${ready === 1 ? 'pronto' : 'prontos'} hoje`}
          to="/agenda?status=Em%20atendimento"
        />
        <Stat
          icon={Truck}
          tone="sand"
          title="Leva e Traz"
          count={pendingTrips.length}
          note={`${pendingTrips.filter((t) => t.pickup < 5).length} aguardando busca`}
          to="/transporte"
        />
        <Stat
          icon={MessageCircle}
          tone="rose"
          title="Conversas na fila"
          count={waiting.length}
          note="Aguardando a equipe"
          to="/whatsapp?fila=waiting"
        />
      </div>
      <div className="home-grid">
        <section className="surface agenda-preview">
          <div className="section-head">
            <div>
              <h2>Agenda de hoje</h2>
              <p>{next ? `Próximo atendimento às ${clock(next.start)}` : 'Agenda do dia'}</p>
            </div>
            <Link className="text-link" to="/agenda">
              Ver agenda <ArrowRight size={17} />
            </Link>
          </div>
          <div className="agenda-toolbar">
            <label className="filter-select">
              <span className="sr-only">Filtrar status</span>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  setOffset(0)
                }}
              >
                {['Todos', 'Em atendimento', 'Pronto', 'Confirmado', 'Agendado', 'Finalizado'].map(
                  (s) => (
                    <option key={s} value={s}>
                      {s === 'Todos' ? 'Todos os status' : s}
                    </option>
                  ),
                )}
              </select>
              <ChevronDown size={15} />
            </label>
          </div>
          {filtered.length ? (
            <AppointmentRows
              appointments={filtered.slice(offset, offset + pageSize)}
              onOpen={(a) => setDetail(a.id)}
            />
          ) : (
            <Empty icon={CalendarDays} title="Nenhum atendimento neste filtro" />
          )}
          {!!filtered.length && (
            <div className="table-footer">
              <span>
                {offset + 1}–{Math.min(offset + pageSize, filtered.length)} de {filtered.length}{' '}
                atendimentos
              </span>
              <div>
                <Button
                  size="icon"
                  aria-label="Página anterior"
                  disabled={!offset}
                  onClick={() => setOffset(Math.max(0, offset - pageSize))}
                >
                  <ChevronLeft size={18} />
                </Button>
                <Button
                  size="icon"
                  aria-label="Próxima página"
                  disabled={offset + pageSize >= filtered.length}
                  onClick={() => setOffset(offset + pageSize)}
                >
                  <ChevronRight size={18} />
                </Button>
              </div>
            </div>
          )}
        </section>
        <div className="home-side">
          <section className="surface attention">
            <div className="section-head">
              <div className="side-title">
                <span className="side-icon">
                  <Zap size={18} />
                </span>
                <h2>Precisa de atenção</h2>
              </div>
            </div>
            {waiting.slice(0, 2).map((c) => {
              const name = state.tutors.find((t) => t.phone === c.phone)?.name ?? 'Novo contato'
              return (
                <Link to={`/whatsapp?contato=${c.phone}`} className="attention-chat" key={c.id}>
                  <span className="avatar sand">
                    {name
                      .split(' ')
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join('')}
                  </span>
                  <span>
                    <strong>{name}</strong>
                    <small>
                      {c.reason ?? c.messages.findLast((m) => m.side === 'client')?.text}
                    </small>
                  </span>
                  <i />
                </Link>
              )
            })}
            {!waiting.length && <p className="inline-empty">Nenhuma conversa aguardando.</p>}
            <Link className="attention-link" to="/whatsapp?fila=waiting">
              Abrir caixa de entrada <ArrowRight size={17} />
            </Link>
          </section>
          <section className="surface oversight">
            <div className="section-head">
              <h2>Na operação</h2>
            </div>
            <Shortcut icon={Wallet} tone="mint" to="/financeiro">
              <strong>Pagamentos pendentes</strong>
              <small>{money(balance)} na agenda de hoje</small>
            </Shortcut>
            <Shortcut icon={Package} tone="lavender" to="/pacotes">
              <strong>Alertas de pacotes</strong>
              <small>{packages} com saldo baixo ou a vencer</small>
            </Shortcut>
          </section>
        </div>
      </div>
      {detail && <AppointmentDetails id={detail} onClose={() => setDetail(undefined)} />}
    </>
  )
}
