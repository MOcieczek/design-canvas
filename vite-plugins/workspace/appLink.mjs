// The app ↔ design-system link, derived from workspace.json.
//
// Canvas and app must render the SAME design system. The canvas reads
// designSystem.path directly; the app gets it through an npm `file:`
// dependency on that same folder (a symlink in the app's node_modules), so a
// local edit is visible in both at once and the two can't drift onto
// different versions. workspace.json is the source of truth; this module
// derives what the app's package.json should say, reports whether the app
// actually matches, and can apply it (linkApp) on request.
import { readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const run = promisify(execFile);

/** What the app's package.json dependency on the design system must be. A
 * path relative to the app (not absolute) so it isn't machine-specific. */
export function expectedDependencySpec(config) {
  const rel = path.relative(config.app.path, config.designSystem.path).split(path.sep).join("/");
  return `file:${rel}`;
}

function readAppPackageJson(config) {
  const p = path.join(config.app.path, "package.json");
  if (!existsSync(p)) return { path: p, json: null };
  return { path: p, json: JSON.parse(readFileSync(p, "utf-8")) };
}

async function gitVersion(dir) {
  try {
    const opts = { cwd: dir };
    const { stdout: commit } = await run("git", ["rev-parse", "--short", "HEAD"], opts);
    const { stdout: status } = await run("git", ["status", "--porcelain"], opts);
    return { commit: commit.trim(), dirty: status.trim().length > 0 };
  } catch {
    return null;
  }
}

function realpathOrNull(p) {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
}

/**
 * Read-only. Does the app resolve the design system from the SAME folder the
 * canvas reads? `ok` is true only if the app's installed copy is a link to
 * designSystem.path AND its package.json declares the expected dependency
 * (so an `npm install` won't quietly swap it for something else).
 */
export async function describeAppLink(config) {
  if (!config.app) return { configured: false, ok: false, problems: ["workspace.json has no app."] };

  const pkg = config.designSystem.package;
  const expected = expectedDependencySpec(config);
  const { json } = readAppPackageJson(config);
  const declared = json?.dependencies?.[pkg] ?? json?.devDependencies?.[pkg] ?? null;

  const designSystemPath = realpathOrNull(config.designSystem.path);
  const appResolvedPath = realpathOrNull(path.join(config.app.path, "node_modules", pkg));

  const problems = [];
  if (!json) problems.push(`${config.app.path} has no package.json.`);
  if (declared !== expected) {
    problems.push(`app package.json declares ${pkg} as ${declared ? `"${declared}"` : "nothing"}, expected "${expected}".`);
  }
  if (!appResolvedPath) {
    problems.push(`${pkg} is not installed in the app (no node_modules/${pkg}).`);
  } else if (appResolvedPath !== designSystemPath) {
    problems.push(
      `app resolves ${pkg} from ${appResolvedPath}, but the canvas reads ${designSystemPath}.`,
    );
  }

  return {
    configured: true,
    ok: problems.length === 0,
    package: pkg,
    expected,
    declared,
    canvasReads: designSystemPath,
    appResolves: appResolvedPath,
    version: await gitVersion(config.designSystem.path),
    problems,
  };
}

/**
 * Applies the link: sets the app's dependency to the derived `file:` spec and
 * installs, so node_modules/<package> becomes a symlink to designSystem.path.
 * Edits the app's package.json (+ lockfile via npm) — run on request, never
 * implicitly at boot.
 */
export async function linkApp(config) {
  if (!config.app) throw new Error("workspace.json has no app to link.");
  const pkg = config.designSystem.package;
  const { path: pkgPath, json } = readAppPackageJson(config);
  if (!json) throw new Error(`${pkgPath} does not exist.`);

  const expected = expectedDependencySpec(config);
  const section = json.devDependencies?.[pkg] !== undefined ? "devDependencies" : "dependencies";
  json[section] = { ...(json[section] ?? {}), [pkg]: expected };
  writeFileSync(pkgPath, JSON.stringify(json, null, 2) + "\n");

  await run("npm", ["install"], { cwd: config.app.path, maxBuffer: 1024 * 1024 * 64 });
  return describeAppLink(config);
}
