// Applies the app ↔ design-system link declared by workspace.json:
//   npm run link-app
// Sets the app's dependency on the design system to a `file:` link to
// designSystem.path and installs, so the canvas and the app read the same
// folder. Edits the app's package.json + lockfile.
import path from "node:path";
import { loadWorkspaceOrThrow } from "../vite-plugins/workspace/config.mjs";
import { linkApp } from "../vite-plugins/workspace/appLink.mjs";

const toolRoot = path.resolve(import.meta.dirname, "..");
const config = loadWorkspaceOrThrow(toolRoot);
if (!config) throw new Error("No workspace.json — nothing to link.");

const report = await linkApp(config);
console.log(report.ok ? "Linked." : "Link still has problems:");
console.log(`  canvas reads : ${report.canvasReads}`);
console.log(`  app resolves : ${report.appResolves}`);
for (const p of report.problems) console.log(`  ! ${p}`);
process.exit(report.ok ? 0 : 1);
