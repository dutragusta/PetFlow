import type { SupabaseClient } from '@supabase/supabase-js'
import { emptyState } from '../src/seed'
import { RuleError } from '../src/engine'
import type { Role, State } from '../src/model'

export type Store = ReturnType<typeof makeStore>
export function makeStore(client: SupabaseClient) {
  const workspace = async (org: string) => {
    const query = () =>
      client
        .from('petflow_workspaces')
        .select('revision,snapshot')
        .eq('organization_id', org)
        .maybeSingle()
    const { data, error } = await query()
    if (error) throw error
    if (data) return { state: data.snapshot as State, revision: data.revision as number }
    const result = await client
      .from('petflow_workspaces')
      .upsert(
        { organization_id: org, snapshot: emptyState() },
        { onConflict: 'organization_id', ignoreDuplicates: true },
      )
    if (result.error) throw result.error
    const created = await query()
    if (!created.data || created.error)
      throw new Error('Não foi possível preparar o estabelecimento.')
    return { state: created.data.snapshot as State, revision: created.data.revision as number }
  }
  return {
    client,
    workspace,
    async access(org: string, token: string) {
      const identity = await client.auth.getUser(token)
      if (identity.error || !identity.data.user) return null
      const user = identity.data.user.id
      const { data, error } = await client
        .from('petflow_members')
        .select('role')
        .eq('organization_id', org)
        .eq('user_id', user)
        .maybeSingle()
      if (error) throw error
      return data ? { role: data.role as Role, user } : null
    },
    async update<T>(org: string, change: (state: State) => T) {
      for (let i = 0; i < 8; i++) {
        const { state, revision } = await workspace(org)
        const value = change(state)
        if (value === undefined) return { state, value }
        const result = await client.rpc('petflow_commit', {
          p_org: org,
          p_expected: revision,
          p_snapshot: state,
        })
        if (result.error) throw result.error
        if (result.data) return { state, value }
      }
      throw new RuleError('A equipe está atualizando estes dados. Tente novamente em instantes.')
    },
  }
}
