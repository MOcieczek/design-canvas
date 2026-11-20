import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { exportApiPlugin } from './vite-plugins/exportApi.ts'
import { tokenApiPlugin } from './vite-plugins/tokenApi.ts'
import { workspacePlugin } from './vite-plugins/workspace/plugin.ts'
import { computeAliases, regenerate, activeDesignSystemRoot } from './vite-plugins/workspace/generate.mjs'

// The tool root. Passed explicitly to every plugin and to every function that
// reads workspace.json — nothing downstream falls back to process.cwd(), so
// where the dev server was launched from can't change which workspace is read.
const root = import.meta.dirname

// Keep src/ds/generated.ts + src/ds/sources.css in sync with the active
// render-config on every config evaluation (cold start, and the restarts
// the workspace plugin triggers when a render-config appears/changes).
// regenerate() can throw now (e.g. a declared entryPoint that doesn't
// resolve) — that's fine from the async watcher path (caught there, shown
// via currentStatus/GuidedSetup), but this call is synchronous config-eval,
// before the server exists to show anything. Don't let a bad render-config
// take the whole dev server down; log it and let the boot continue with
// whatever generated.js already exists on disk.
try {
  regenerate(root)
} catch (err) {
  console.error('[design-canvas] regenerate() failed at boot:', err instanceof Error ? err.message : err)
}

// A local-folder design system can live anywhere on disk — not necessarily
// under this project root, which is Vite's default serving/allow boundary.
// Without explicitly widening fs.allow, Vite 403s any /@fs/ request for a
// file outside it, so the design system's real source would fail to load
// even though resolve.alias correctly points at it.
const workspaceRoot = searchForWorkspaceRoot(root)
const dsRoot = activeDesignSystemRoot(root)
const fsAllow = [workspaceRoot]
if (dsRoot && !dsRoot.startsWith(workspaceRoot)) fsAllow.push(dsRoot)

// https://vite.dev/config/
export default defineConfig({
  // Vite's pre-bundled dependency cache records the absolute paths of whatever
  // design system was active when it was built. Keyed by that path, so
  // pointing the tool at a different design system starts a clean cache
  // instead of re-bundling the previous one's files (which may be gone).
  cacheDir: path.join(root, 'node_modules', '.vite', createHash('sha1').update(dsRoot ?? '').digest('hex').slice(0, 10)),
  plugins: [react(), tailwindcss(), exportApiPlugin(root), tokenApiPlugin(root), workspacePlugin(root)],
  resolve: {
    alias: {
      // Whatever the active render-config declares (e.g. "@/lib/utils") —
      // computed fresh on every config eval, never a fixed path to one
      // specific repo. Listed BEFORE '@': Vite's alias matching takes the
      // first match, and '@' is a prefix of every "@/..." alias a
      // render-config might declare — if '@' came first it would shadow
      // all of them.
      ...computeAliases(root),
      '@': path.resolve(root, './src'),
    },
    // A design system's own `npm install` can pull in its own react/
    // react-dom (declared as peer deps, but nothing stops a real copy
    // ending up in its node_modules) — dedupe forces every resolution of
    // these back to this app's single copy, so the browser never ends up
    // with two React instances (which breaks hooks). This used to be done
    // via resolve.alias (react -> absolute path into this app's own
    // node_modules) instead, but that broke /api/export/pr's SSR module
    // loading — see the comment on computeAliases() in generate.mjs for
    // why dedupe is the correct tool for this, not alias.
    dedupe: ['react', 'react-dom'],
  },
  server: {
    // Respect an externally-assigned port (e.g. the Claude Code preview
    // harness picking a free one when 5173 is taken by another session) —
    // the Vite CLI doesn't read PORT on its own, only `--port`/this option.
    port: Number(process.env.PORT) || 5173,
    fs: { allow: fsAllow },
  },
})
