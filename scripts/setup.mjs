// Gets a freshly cloned canvas ready to run: `npm run setup`.
// Folders that already exist are left as they are; nothing is pulled or overwritten.
// Safe to run again: each step skips what is already done.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadWorkspaceOrThrow } from "../vite-plugins/workspace/config.mjs";

const root = path.resolve(import.meta.dirname, "..");
const home = process.env.HOME;
const GITHUB = "https://github.com/MOcieczek";
const problems = [];

const run = (command, args, cwd = root) => {
  console.log(`\n> ${command} ${args.join(" ")}  (in ${cwd})`);
  execFileSync(command, args, { cwd, stdio: "inherit" });
};

/** Runs one named step. On failure, says which step broke and what to run by hand, then stops. */
function step(name, fixHint, fn) {
  console.log(`\n== ${name}`);
  try {
    fn();
  } catch (err) {
    console.error(`\nSetup stopped at: ${name}`);
    if (err?.message) console.error(`Error: ${err.message.split("\n")[0]}`);
    console.error(`Next: ${typeof fixHint === "function" ? fixHint() : fixHint}`);
    console.error("Then run `npm run setup` again; it skips the steps that are already done.");
    process.exit(1);
  }
}

function clone(repo, dir, { branch, required = false, what }) {
  if (existsSync(dir)) return console.log(`${dir} is already there, leaving it as it is.`);
  try {
    run("git", ["clone", ...(branch ? ["--branch", branch] : []), `${GITHUB}/${repo}.git`, dir]);
  } catch (err) {
    if (required) throw err;
    problems.push(`Could not clone ${repo}, so ${what} will be empty.`);
  }
}

/** The exact pnpm version the design system pins in package.json "packageManager" (e.g. "pnpm@9.15.9"). */
function pinnedPnpm(dir) {
  const file = path.join(dir, "package.json");
  const pm = JSON.parse(readFileSync(file, "utf-8")).packageManager;
  const match = typeof pm === "string" && pm.match(/^pnpm@([^+]+)/);
  if (!match) throw new Error(`${file} has no "packageManager": "pnpm@<version>" field.`);
  return match[1];
}

let designSystem;
step("Read workspace.json", "check that workspace.json exists and names designSystem.path.", () => {
  designSystem = loadWorkspaceOrThrow(root)?.designSystem.path;
  if (!designSystem) throw new Error("workspace.json is missing: it says where the design system is.");
});

step(
  "Clone the repos the canvas reads",
  () => `make sure git is signed in to GitHub (the repos are private), then: git clone ${GITHUB}/Skeptic-DS.git ${designSystem}`,
  () => {
    clone("Skeptic-DS", designSystem, { required: true });
    clone("canvas-screens", path.join(home, "canvas-screens"), { what: "the Skeptic DS and Compose test projects" });
    clone("brand-canvas", path.join(home, "brand-canvas"), { branch: "designer-canvas-app", what: "the Brand app and Agency workspace projects" });
  },
);

step("Create projects.json", `cp projects.example.json projects.json  (in ${root})`, () => {
  const projects = path.join(root, "projects.json");
  if (existsSync(projects)) return console.log("projects.json is already there, leaving it as it is.");
  copyFileSync(path.join(root, "projects.example.json"), projects);
  console.log("Copied projects.example.json to projects.json.");
});

// The canvas's own packages come before the design system's, so a design-system failure
// still leaves a canvas that can start (rather than "vite: command not found").
step("Install the canvas's packages", `npm ci --include=dev  (in ${root})`, () => {
  if (existsSync(path.join(root, "node_modules", ".bin", "vite"))) return console.log("Canvas packages are already installed.");
  run("npm", ["ci", "--include=dev"]);
});

// pnpm comes through npx at the version the design system pins, so neither corepack nor a
// global pnpm is needed. Its postinstall builds the design system's tokens too.
let pnpm = "<version>";
step(
  "Install the design system's packages",
  () => `cd ${designSystem} && npx --yes pnpm@${pnpm} install --frozen-lockfile`,
  () => {
    pnpm = pinnedPnpm(designSystem);
    run("npx", ["--yes", `pnpm@${pnpm}`, "install", "--frozen-lockfile"], designSystem);
  },
);

console.log(problems.length ? `\nReady, with gaps:\n- ${problems.join("\n- ")}` : "\nReady.");
console.log("Start the canvas with: npm run dev");
