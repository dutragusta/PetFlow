import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apply, runDemoQueue } from './engine'
import { receive } from './assistant'
import { demoState } from './seed'
import { uid, type Command, type Role, type State } from './model'

const demo = import.meta.env.VITE_PETFLOW_MODE !== 'production'
const localKey = 'petflow.demo.v1'
const organization = import.meta.env.VITE_ORG_ID
const sbUrl = import.meta.env.VITE_SUPABASE_URL
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const productionConfig = !demo && sbUrl && publicKey && organization
const clientPromise = productionConfig
  ? import('@supabase/supabase-js').then(({ createClient }) => createClient(sbUrl, publicKey))
  : undefined

function loadDemo() {
  const raw = localStorage.getItem(localKey)
  if (raw) {
    try {
      const data = JSON.parse(raw) as State
      if (data.version === 1) return data
    } catch {
      /* A fresh demo is available for invalid local data. */
    }
  }
  return demoState()
}
function saveDemo(state: State) {
  localStorage.setItem(localKey, JSON.stringify(state))
}
async function demoChange(update: (state: State) => void) {
  const operation = () => {
    const state = loadDemo()
    update(state)
    saveDemo(state)
    return { state, role: 'admin' as const }
  }
  return navigator.locks ? navigator.locks.request(localKey, operation) : operation()
}
async function api<T>(token: string, method = 'GET', body?: unknown): Promise<T> {
  const apiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
  const response = await fetch(`${apiUrl}/api/workspace/${organization}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error ?? 'Não foi possível acessar o servidor.')
  return data
}
type Workspace = { state: State; role: Role }
type Data = Workspace & {
  demo: boolean
  send: (command: Command, success?: string) => Promise<boolean>
  simulate: (phone: string, text: string) => Promise<boolean>
  reset: () => Promise<boolean>
  notice: (text: string, error?: boolean) => void
  logout: () => void
}
const DataContext = createContext<Data | null>(null)
export function useData() {
  const data = useContext(DataContext)
  if (!data) throw new Error('PetFlow sem contexto de dados.')
  return data
}
export function DataProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [token, setToken] = useState<string | null>(demo ? '' : null)
  const [ready, setReady] = useState(demo)
  const [supabase, setSupabase] = useState<SupabaseClient>()
  const [loadError, setLoadError] = useState(false)
  const [toast, setToast] = useState<{ text: string; error: boolean; id: string }>()
  const notice = (text: string, error = false) => setToast({ text, error, id: uid() })
  const cacheKey = ['workspace', token]
  useEffect(() => {
    let active = true
    clientPromise
      ?.then((client) => {
        if (active) setSupabase(client)
      })
      .catch(() => {
        if (active) setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      setToken(session?.access_token ?? null)
      setReady(true)
    })
    return () => subscription.unsubscribe()
  }, [supabase])
  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(undefined), 4500)
    return () => clearTimeout(timeout)
  }, [toast])
  useEffect(() => {
    if (demo) {
      const listener = (e: StorageEvent) => {
        if (e.key === localKey) void qc.invalidateQueries({ queryKey: ['workspace'] })
      }
      window.addEventListener('storage', listener)
      const interval = window.setInterval(() => {
        const state = loadDemo()
        if (state.outbox.some((o) => o.status === 'pending' && o.due <= Date.now())) {
          void demoChange((next) => runDemoQueue(next, Date.now())).then((data) =>
            qc.setQueryData(['workspace', ''], data),
          )
        }
      }, 20000)
      return () => {
        window.removeEventListener('storage', listener)
        window.clearInterval(interval)
      }
    }
    if (!supabase || !token) return
    const client = supabase
    void client.realtime.setAuth(token)
    const channel = client
      .channel(`petflow-${organization}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'petflow_revisions',
          filter: `organization_id=eq.${organization}`,
        },
        () => void qc.invalidateQueries({ queryKey: ['workspace'] }),
      )
      .subscribe()
    return () => {
      void client.removeChannel(channel)
    }
  }, [qc, token, supabase])
  const query = useQuery({
    queryKey: cacheKey,
    enabled: demo || !!token,
    staleTime: 15000,
    refetchInterval: demo ? false : 30000,
    queryFn: async () =>
      demo ? { state: loadDemo(), role: 'admin' as const } : api<Workspace>(token!),
  })
  const mutation = useMutation({
    mutationFn: async (command: Command) => {
      const id = uid()
      if (!demo) return api<Workspace>(token!, 'POST', { id, command })
      return demoChange((state) =>
        apply(state, command, {
          id,
          now: Date.now(),
          simulate: true,
          role: 'admin',
          actor: 'Equipe de demonstração',
        }),
      )
    },
    onSuccess: (data) => qc.setQueryData(cacheKey, data),
  })
  if (!demo && (!productionConfig || loadError))
    return (
      <div className="center-screen">
        <div className="surface login">
          <h1>PetFlow</h1>
          <p>
            {loadError
              ? 'Não foi possível preparar a autenticação. Verifique a conexão e recarregue.'
              : 'Configure a URL, a chave pública do Supabase e o estabelecimento no frontend.'}
          </p>
        </div>
      </div>
    )
  if (!ready)
    return (
      <div className="center-screen" role="status">
        Preparando o PetFlow…
      </div>
    )
  if (!demo && !token && supabase) return <Login client={supabase} />
  if (query.isPending)
    return (
      <div className="center-screen" role="status">
        Carregando a operação…
      </div>
    )
  if (!query.data)
    return (
      <div className="center-screen">
        <div className="surface login">
          <h1>PetFlow</h1>
          <p>{query.error?.message}</p>
          <button className="btn primary" onClick={() => void query.refetch()}>
            Tentar novamente
          </button>
          <button className="btn" onClick={() => void supabase?.auth.signOut()}>
            Sair
          </button>
        </div>
      </div>
    )
  const data: Data = {
    ...query.data,
    demo,
    notice,
    send: async (command, success) => {
      try {
        await mutation.mutateAsync(command)
        if (success) notice(success)
        return true
      } catch (error) {
        notice(error instanceof Error ? error.message : 'Não foi possível concluir a ação.', true)
        return false
      }
    },
    simulate: async (phone, text) => {
      if (!demo) return false
      try {
        const at = Date.now()
        const data = await demoChange((state) =>
          receive(state, { id: uid(), phone, text, at }, true),
        )
        qc.setQueryData(cacheKey, data)
        return true
      } catch (error) {
        notice(error instanceof Error ? error.message : 'Falha no simulador.', true)
        return false
      }
    },
    reset: async () => {
      try {
        const state = demoState()
        saveDemo(state)
        qc.setQueryData(cacheKey, { state, role: 'admin' })
        notice('Os dados fictícios foram restaurados.')
        return true
      } catch {
        notice('Não foi possível restaurar os dados locais.', true)
        return false
      }
    },
    logout: () => {
      void supabase?.auth.signOut()
    },
  }
  return (
    <DataContext.Provider value={data}>
      {children}
      {toast && (
        <div
          className={`toast ${toast.error ? 'error' : ''}`}
          role={toast.error ? 'alert' : 'status'}
        >
          {toast.text}
        </div>
      )}
    </DataContext.Provider>
  )
}
function Login({ client }: { client: SupabaseClient }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  return (
    <div className="center-screen">
      <form
        className="surface login"
        onSubmit={async (event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          setPending(true)
          const result = await client.auth.signInWithPassword({
            email: String(form.get('email')),
            password: String(form.get('password')),
          })
          setError(result.error ? 'Não foi possível entrar. Verifique seus dados.' : '')
          setPending(false)
        }}
      >
        <img className="login-logo" src="./petflow.svg" alt="" />
        <h1>PetFlow</h1>
        <p>Acesse a operação do seu estabelecimento.</p>
        <label>
          E-mail
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Senha
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="btn primary" disabled={pending}>
          Entrar
        </button>
      </form>
    </div>
  )
}
