export type PrResult =
  | { ok: true; stage: "local-commit"; branch: string; file: string; message: string }
  | { ok: true; stage: "pr-opened"; branch: string; url: string }
  | { ok: false; error: string };

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

export function exportPR(specId: string): Promise<PrResult> {
  return postJson("/api/export/pr", { specId });
}
