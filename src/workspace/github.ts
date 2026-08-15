const TOKEN_KEY = "design-canvas:github-token";

export function getStoredToken(): string {
  return sessionStorage.getItem(TOKEN_KEY) ?? "";
}

export function storeToken(token: string) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export type TokenValidation = { ok: true; login: string } | { ok: false; error: string };

/**
 * Validated directly against api.github.com from the browser — no need to
 * round-trip through our own server just to check a token. The token itself
 * IS sent to our local dev server, but only later, for the actual git clone
 * (which must happen server-side).
 */
export async function validateToken(token: string): Promise<TokenValidation> {
  try {
    const res = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    });
    if (!res.ok) {
      if (res.status === 401) return { ok: false, error: "Invalid token." };
      return { ok: false, error: `GitHub API returned ${res.status}.` };
    }
    const data = await res.json();
    return { ok: true, login: data.login };
  } catch {
    return { ok: false, error: "Couldn't reach api.github.com — check your connection." };
  }
}
