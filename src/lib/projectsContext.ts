import { createContext } from 'react'
import type { Project } from './projects'

/** The projects of the open data, or null where projects aren't available. */
export const ProjectsContext = createContext<Project[] | null>(null)
