// A project is a separate set of photos, items and categories. The main project is the data
// that existed before projects: it has no id, so nothing about it changes.
export interface Project {
  id: string
  name: string
}

export const MAIN_PROJECT_NAME = 'Main'
export const LOCAL_OWNER = 'local'
const LOCAL_LIST_KEY = 'outfeeder:projects'
const activeKey = (owner: string) => `outfeeder:project:${owner}`

function readLocalList(): Project[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(LOCAL_LIST_KEY) ?? '[]')
    return Array.isArray(list)
      ? list.filter((entry): entry is Project => typeof entry?.id === 'string' && typeof entry?.name === 'string')
      : []
  } catch {
    return []
  }
}

export function listLocalProjects() {
  return readLocalList()
}

export function addLocalProject(name: string): Project {
  const project = { id: crypto.randomUUID(), name }
  localStorage.setItem(LOCAL_LIST_KEY, JSON.stringify([...readLocalList(), project]))
  return project
}

/**
 * Everything is one project now: the main one is always open. The other projects and their rows
 * are kept, only no longer opened, and a project chosen earlier on a device is ignored.
 */
export function getStoredProjectId(owner: string): string | null {
  void owner
  return null
}

export function storeProjectId(owner: string, id: string | null) {
  if (id) localStorage.setItem(activeKey(owner), id)
  else localStorage.removeItem(activeKey(owner))
}

/** The device project that is open now. An unknown id falls back to the main project. */
export function getLocalProjectId() {
  const id = getStoredProjectId(LOCAL_OWNER)
  return id && readLocalList().some((project) => project.id === id) ? id : null
}

/** Each device project has its own database. The main one keeps the original name. */
export function localDatabaseName(projectId: string | null) {
  return projectId ? `outfeeder-project-${projectId}` : 'outfeeder'
}
