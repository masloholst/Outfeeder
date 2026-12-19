import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

const repositoryName = process.env.GITHUB_REPOSITORY?.split('/').pop()
const base = process.env.GITHUB_ACTIONS === 'true' && repositoryName
  ? `/${repositoryName}/`
  : '/'

// Writes sw.js with the list of every built file, so the whole app is available offline.
function offlineSupport(): Plugin {
  let outDir = ''
  return {
    name: 'offline-support',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir) },
    closeBundle() {
      const paths = readdirSync(outDir, { recursive: true, encoding: 'utf8' })
        .map((name) => join(outDir, name))
        .filter((path) => statSync(path).isFile() && !path.endsWith('sw.js'))
        .sort()
      const source = readFileSync('src/service-worker.js', 'utf8')
      const hash = createHash('sha256').update(source)
      for (const path of paths) hash.update(path.slice(outDir.length)).update(readFileSync(path))
      const files = paths
        .map((path) => relative(outDir, path).replaceAll('\\', '/'))
        .map((path) => path === 'index.html' ? './' : path)
      writeFileSync(join(outDir, 'sw.js'), source
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files)))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), offlineSupport()],
})
