import { withProject } from "../spec/project";
import { flushSaves } from "../spec/store";
import { warn } from "../state/notice";
import type { Spec } from "../spec/types";

/** The instructions that go to Claude for turning a sketch into a proper screen. */
function composePrompt(spec: Spec, file: string): string {
  return `Compose the sketch frame "${spec.name}" (${file}) into a proper screen.

It's a rough layout: every top-level child of the root has a draft \`sketch\` position (x, y, and sometimes width/height, in px) — where I placed it, not final layout. Rebuild it as real layout using only the design system's components and tokens:

- Read the design system's COMPOSITION.md and its visual-references/ first, for the page shell, spacing rhythm, list/card/header patterns and elevation rules.
- Infer rows, columns and groups from alignment and proximity. Use Stack (and the design system's other layout components) with spacing-token gaps; keep every component, its props and its text exactly as I placed them.
- No raw px values in style, and no \`sketch\` data in the result.
- Write it as a NEW frame in ./specs named "${spec.name} (composed)" with the same frame size, and leave the sketch untouched — I'll keep editing it.
- Tell me what you grouped together and any assumptions you made, so I can correct the sketch.`;
}

export type ComposeResult = "sent" | "error";

/**
 * Asks Claude to compose a sketch: saves any pending edit, then logs a request the session can watch for, and
 * copies the same instructions to the clipboard in case nothing is watching.
 */
export async function requestCompose(spec: Spec): Promise<ComposeResult> {
  // The session reads the frame from its file, so it must have the latest edits first.
  // If they can't be saved, don't send it off to compose an old version.
  if (!(await flushSaves())) {
    warn("Not composed: the latest edits couldn't be saved first");
    return "error";
  }
  try {
    const res = await fetch(withProject("/api/compose/request"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ specId: spec.id, name: spec.name }),
    });
    const body = (await res.json().catch(() => null)) as { ok: boolean; file?: string; error?: string } | null;
    if (!body?.ok) {
      warn(`Not composed: ${body?.error ?? `the server answered ${res.status}`}`);
      return "error";
    }
    try {
      await navigator.clipboard.writeText(composePrompt(spec, body.file ?? `specs/${spec.id}.json`));
    } catch {
      // clipboard blocked — the logged request still reaches a watching session
    }
    return "sent";
  } catch {
    warn("Not composed: the canvas server isn't responding");
    return "error";
  }
}
