export type ParsedRepo = {
  owner: string;
  repo: string;
  slug: string;
  cloneUrl: string;
};

/**
 * Normalizes a GitHub repo reference to owner/repo. Repo root only — any
 * extra path (branch, subfolder, /tree/...) is rejected with a clear error
 * rather than silently ignored.
 *
 * Accepts: "https://github.com/owner/repo", "...repo.git",
 * "git@github.com:owner/repo.git", "owner/repo".
 */
export function parseRepoUrl(input: string): ParsedRepo {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a GitHub repo URL.");

  let owner: string | undefined;
  let repo: string | undefined;

  const sshMatch = trimmed.match(/^git@github\.com:([^/]+)\/([^/]+?)(\.git)?$/);
  if (sshMatch) {
    [, owner, repo] = sshMatch;
  } else {
    let s = trimmed.replace(/^https?:\/\//, "").replace(/^github\.com\//, "");
    if (!trimmed.includes("github.com") && !trimmed.match(/^[\w.-]+\/[\w.-]+$/)) {
      throw new Error(`Not a github.com URL or "owner/repo": "${trimmed}"`);
    }
    const parts = s.replace(/\.git$/, "").split("/").filter(Boolean);
    if (parts.length < 2) {
      throw new Error(`Couldn't parse an owner/repo out of "${trimmed}".`);
    }
    [owner, repo] = parts as [string, string, ...string[]];
    if (parts.length > 2) {
      throw new Error(
        `Only repo root URLs are supported — remove the "/${parts.slice(2).join("/")}" (branch/subfolder/tree path).`,
      );
    }
  }

  if (!owner || !repo) throw new Error(`Couldn't parse an owner/repo out of "${trimmed}".`);

  const slug = `${owner}-${repo}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");
  return { owner, repo, slug, cloneUrl: `https://github.com/${owner}/${repo}.git` };
}
