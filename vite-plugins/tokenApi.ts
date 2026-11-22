import type { Plugin } from "vite";
import { promises as fs } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJsonBody, sendJson } from "./httpUtil.ts";
import { readWorkspace } from "./workspace/config.mjs";
import { loadRenderConfig } from "./workspace/generate.mjs";

const run = promisify(execFile);

/**
 * Colour tokens, read from the design system's own token source (the DTCG JSON
 * its render-config points at under `theme.tokenSource`) and written back to it.
 *
 * A semantic colour (primary, fg-muted, border…) is an alias to a scale colour
 * (`{color.gray.900}`), and that alias lives only in the source JSON — the built
 * CSS carries the resolved hex. So "swap a token" means re-pointing the alias in
 * the source file and running the design system's own token build, after which
 * its CSS changes and every component updates.
 */

type TokenSource = {
  dir: string;
  build?: string;
  prefix?: string;
  primitives: string[];
  /** Other token scales a component's style can point at (radius, typography…): kind -> token files. */
  scales?: Record<string, string[]>;
  semantic: { light?: string; dark?: string };
};

type Leaf = { path: string[]; type: string | null; value: unknown };

function kebab(part: string) {
  return part.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/** Every token (an object with `$value`) in a DTCG file, with the path to it. */
function flatten(node: any, trail: string[] = [], inheritedType: string | null = null, out: Leaf[] = []): Leaf[] {
  if (!node || typeof node !== "object") return out;
  const type = typeof node.$type === "string" ? node.$type : inheritedType;
  if ("$value" in node) {
    out.push({ path: trail, type, value: node.$value });
    return out;
  }
  for (const [key, child] of Object.entries(node)) if (!key.startsWith("$")) flatten(child, [...trail, key], type, out);
  return out;
}

/** The design system's token source, or null if its render-config declares none. */
function tokenSource(toolRoot: string): { ds: string; source: TokenSource } | null {
  const { config } = readWorkspace(toolRoot);
  if (!config) return null;
  const source = loadRenderConfig(config)?.theme?.tokenSource as TokenSource | undefined;
  return source ? { ds: config.designSystem.path, source } : null;
}

async function readJson(file: string): Promise<any> {
  return JSON.parse(await fs.readFile(file, "utf-8"));
}

async function readLeaves(base: string, files: string[]): Promise<Leaf[]> {
  const out: Leaf[] = [];
  for (const f of files) out.push(...flatten(await readJson(path.join(base, f))));
  return out;
}

/**
 * Replaces the `$value` of the token at `trail` in the file's text, leaving
 * every other byte as it was (the files keep small groups on one line, which a
 * re-serialise would explode). Walks the keys in order from the start.
 */
function replaceValue(text: string, trail: string[], next: string): string | null {
  let from = 0;
  for (const key of trail) {
    const at = text.slice(from).search(new RegExp(`"${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s*:\\s*\\{`));
    if (at < 0) return null;
    from += at;
    from += text.slice(from).indexOf("{") + 1;
  }
  const rest = text.slice(from);
  const m = /^[^{}]*?"\$value"\s*:\s*"([^"]*)"/.exec(rest);
  if (!m) return null;
  const start = from + m.index + m[0].length - m[1].length - 2;
  return text.slice(0, start) + JSON.stringify(next) + text.slice(start + m[1].length + 2);
}

export function tokenApiPlugin(toolRoot: string): Plugin {
  return {
    name: "design-canvas-token-api",
    configureServer(server) {
      // The colour tokens: the scale (primitives) and the semantic layer with its aliases.
      server.middlewares.use("/api/tokens/colors", async (_req, res) => {
        try {
          const found = tokenSource(toolRoot);
          if (!found) return sendJson(res, 200, { ok: true, editable: false, primitives: [], semantic: [] });
          const { ds, source } = found;
          const base = path.join(ds, source.dir);
          const prefix = source.prefix ? `${source.prefix}-` : "";
          const cssVar = (trail: string[]) => `--${prefix}${trail.map(kebab).join("-")}`;

          const primitives = (await readLeaves(base, source.primitives))
            .filter((l) => l.type === "color")
            .map((l) => ({ path: l.path.join("."), cssVar: cssVar(l.path) }));

          const semantic = new Map<string, { path: string; cssVar: string; alias: Record<string, string> }>();
          for (const mode of ["light", "dark"] as const) {
            const file = source.semantic[mode];
            if (!file) continue;
            for (const l of await readLeaves(base, [file])) {
              if (l.type !== "color") continue;
              const key = l.path.join(".");
              const entry = semantic.get(key) ?? { path: key, cssVar: cssVar(l.path), alias: {} };
              entry.alias[mode] = String(l.value);
              semantic.set(key, entry);
            }
          }
          sendJson(res, 200, { ok: true, editable: true, primitives, semantic: [...semantic.values()] });
        } catch (err: any) {
          sendJson(res, 500, { ok: false, error: err?.message ?? String(err) });
        }
      });

      // A non-colour scale (radius, typography…): the tokens a style can be set to.
      server.middlewares.use("/api/tokens/scale", async (req, res) => {
        try {
          const found = tokenSource(toolRoot);
          const kind = new URL(req.url ?? "/", "http://canvas.local").searchParams.get("kind") ?? "";
          const files = found?.source.scales?.[kind];
          if (!found || !files) return sendJson(res, 200, { ok: true, tokens: [] });
          const prefix = found.source.prefix ? `${found.source.prefix}-` : "";
          const base = path.join(found.ds, found.source.dir);
          const tokens = (await readLeaves(base, files)).map((l) => ({ path: l.path.join("."), cssVar: `--${prefix}${l.path.map(kebab).join("-")}` }));
          sendJson(res, 200, { ok: true, tokens });
        } catch (err: any) {
          sendJson(res, 500, { ok: false, error: err?.message ?? String(err) });
        }
      });

      // Re-point one semantic colour at another scale colour, then rebuild the design system's CSS.
      server.middlewares.use("/api/tokens/set", async (req, res) => {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "POST only" });
        let restore: { file: string; text: string } | null = null;
        try {
          const { token, to, theme } = await readJsonBody(req);
          if (typeof token !== "string" || typeof to !== "string") throw new Error("Needs a token path and the colour to point it at");
          const mode: "light" | "dark" = theme === "dark" ? "dark" : "light";
          const found = tokenSource(toolRoot);
          if (!found) throw new Error("This design system declares no token source");
          const { ds, source } = found;
          const base = path.join(ds, source.dir);
          const rel = source.semantic[mode];
          if (!rel) throw new Error(`No ${mode} semantic colour file declared`);

          // Only a real scale colour can be pointed at, and only a real semantic token changed.
          const scale = new Set((await readLeaves(base, source.primitives)).filter((l) => l.type === "color").map((l) => l.path.join(".")));
          if (!scale.has(to)) throw new Error(`"${to}" isn't a colour in the scale`);
          const file = path.join(base, rel);
          const text = await fs.readFile(file, "utf-8");
          const trail = token.split(".");
          if (!flatten(JSON.parse(text)).some((l) => l.path.join(".") === token)) throw new Error(`"${token}" isn't a semantic colour`);

          const edited = replaceValue(text, trail, `{${to}}`);
          const check = edited ? flatten(JSON.parse(edited)).find((l) => l.path.join(".") === token) : null;
          if (!edited || check?.value !== `{${to}}`) throw new Error("Couldn't edit the token file safely");

          restore = { file, text };
          await fs.writeFile(file, edited, "utf-8");
          if (source.build) {
            const [cmd, ...args] = source.build.split(/\s+/);
            await run(cmd, args, { cwd: base, timeout: 60_000 });
          }
          sendJson(res, 200, { ok: true });
        } catch (err: any) {
          if (restore) await fs.writeFile(restore.file, restore.text, "utf-8").catch(() => {});
          sendJson(res, 400, { ok: false, error: err?.message ?? String(err) });
        }
      });
    },
  };
}
