import type { SupabaseClient } from '@supabase/supabase-js'
import { LOCAL_USER_ID, localBackend } from './localBackend'
import { supabase } from './supabase'

const local = localBackend as unknown as SupabaseClient

// Where the app reads and writes: this device, or the owner's account after signing in.
export let backend: SupabaseClient = local
// Known from the session, so saving does not have to ask the server who is signed in.
export let currentUserId = LOCAL_USER_ID

export function selectBackend(accountUserId: string | null) {
  const useAccount = accountUserId !== null && supabase !== null
  backend = useAccount ? supabase! : local
  currentUserId = useAccount ? accountUserId : LOCAL_USER_ID
}
