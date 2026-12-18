import type { SupabaseClient } from '@supabase/supabase-js'
import { localBackend } from './localBackend'
import { supabase } from './supabase'

const local = localBackend as unknown as SupabaseClient

// Where the app reads and writes: this device, or the owner's account after signing in.
export let backend: SupabaseClient = local

export function selectBackend(useAccount: boolean) {
  backend = useAccount && supabase ? supabase : local
}
