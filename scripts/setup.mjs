// Gets a freshly cloned canvas ready to run: `npm run setup`.
// Folders that already exist are left as they are; nothing is pulled or overwritten.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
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

function clone(repo, dir, { branch, required = false, what }) {
  if (existsSync(dir)) return console.log(`${dir} is already there, leaving it as it is.`);
  try {
    run("git", ["clone", ...(branch ? ["--branch", branch] : []), `${GITHUB}/${repo}.git`, dir]);
  } catch (err) {
    if (required) throw err;
    problems.push(`Could not clone ${repo}, so ${what} will be empty.`);
  }
}

const designSystem = loadWorkspaceOrThrow(root)?.designSystem.path;
if (!designSystem) throw new Error("workspace.json is missing: it says where the design system is.");

clone("Skeptic-DS", designSystem, { required: true });
clone("canvas-screens", path.join(home, "canvas-screens"), { what: "the Skeptic DS and Compose test projects" });
clone("brand-canvas", path.join(home, "brand-canvas"), { branch: "designer-canvas-app", what: "the Brand app and Agency workspace projects" });

// Builds the design system's tokens too (its postinstall).
run("corepack", ["pnpm", "install", "--frozen-lockfile"], designSystem);
if (existsSync(path.join(root, "node_modules"))) console.log("\nCanvas dependencies are already installed.");
else run("npm", ["ci"]);

const projects = path.join(root, "projects.json");
if (!existsSync(projects)) copyFileSync(path.join(root, "projects.example.json"), projects);

console.log(problems.length ? `\nReady, with gaps:\n- ${problems.join("\n- ")}` : "\nReady.");
console.log("Start the canvas with: npm run dev");
