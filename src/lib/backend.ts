import type { SupabaseClient } from '@supabase/supabase-js'
import { LOCAL_USER_ID, localBackend } from './localBackend'
import { addLocalProject, getLocalProjectId, getStoredProjectId, listLocalProjects, storeProjectId } from './projects'
import type { Project } from './projects'
import { supabase } from './supabase'

const local = localBackend as unknown as SupabaseClient

// Where the app reads and writes: this device, or the owner's account after signing in.
export let backend: SupabaseClient = local
// Known from the session, so saving does not have to ask the server who is signed in.
export let currentUserId = LOCAL_USER_ID
// The open project. null is the main project.
export let currentProjectId: string | null = getLocalProjectId()
// False while the account's database has no projects yet: then everything is the main project.
let accountHasProjects = false

export const isAccount = () => backend !== local

export function selectBackend(accountUserId: string | null) {
  const useAccount = accountUserId !== null && supabase !== null
  // The same account again, as after a token refresh: the open project stays. Forgetting it here
  // showed Main as open while the pictures were still those of another project.
  if ((useAccount ? supabase! : local) === backend && (useAccount ? accountUserId : LOCAL_USER_ID) === currentUserId) return
  backend = useAccount ? supabase! : local
  currentUserId = useAccount ? accountUserId : LOCAL_USER_ID
  // The device database is chosen when the page opens, so the device project is fixed until then.
  currentProjectId = useAccount ? null : getLocalProjectId()
  accountHasProjects = false
}

/**
 * Lists the projects and settles which one is open. Returns null where projects aren't available:
 * an account whose database was not prepared for them.
 */
export async function loadProjects(): Promise<Project[] | null> {
  if (!isAccount()) return listLocalProjects()
  const { data, error } = await backend.from('projects').select('id, name').order('created_at', { ascending: true })
  if (error) {
    accountHasProjects = false
    currentProjectId = null
    return null
  }
  const projects = (data as Project[]) ?? []
  accountHasProjects = true
  const stored = getStoredProjectId(currentUserId)
  currentProjectId = projects.some((project) => project.id === stored) ? stored : null
  return projects
}

/** Only rows of the open project. Device projects are separate databases and need no filter. */
export function inProject<T extends { eq: (column: string, value: string) => T; is: (column: string, value: null) => T }>(query: T): T {
  if (!isAccount() || !accountHasProjects) return query
  return currentProjectId ? query.eq('project_id', currentProjectId) : query.is('project_id', null)
}

/** Only rows of the main project, whatever project is open: Visual keeps all its pictures there. */
export function inMainProject<T extends { is: (column: string, value: null) => T }>(query: T): T {
  if (!isAccount() || !accountHasProjects) return query
  return query.is('project_id', null)
}

/** Marks a new row as part of the open project. */
export function projectFields(): { project_id?: string } {
  return isAccount() && currentProjectId ? { project_id: currentProjectId } : {}
}

/** Keeps unsaved work of one project apart from another's. The main project keeps the old key. */
export function workKey() {
  return currentProjectId ? `${currentUserId}:${currentProjectId}` : currentUserId
}

export function openProject(id: string | null) {
  storeProjectId(isAccount() ? currentUserId : LOCAL_USER_ID, id)
  // A fresh start opens the right database and drops everything loaded from the old project.
  window.location.reload()
}

export async function createProject(name: string) {
  if (!isAccount()) {
    openProject(addLocalProject(name).id)
    return
  }
  const { data, error } = await backend.from('projects').insert({ user_id: currentUserId, name }).select('id').single()
  if (error) throw error
  openProject((data as { id: string }).id)
}
