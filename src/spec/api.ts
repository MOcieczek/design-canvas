import { withProject } from "./project";

export type DeleteSpecResult = { ok: true; file: string } | { ok: false; error: string };

export async function deleteSpec(specId: string): Promise<DeleteSpecResult> {
  const res = await fetch(withProject("/api/specs/delete"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ specId }),
  });
  return res.json();
}
