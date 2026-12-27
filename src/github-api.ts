import "dotenv/config";

const BASE_URL =
  process.env.GITHUB_API_BASE_URL ?? "https://api.github.com";

const MAX_WAIT = 15_000; // 15 seconds

export async function githubRequest<T>(
  endpoint: string
): Promise<T> {
  // "." and ".." in a path could lead to a different GitHub endpoint
  if (/\/\.{1,2}(\/|$)/.test(endpoint.split("?")[0]!)) {
    throw new Error("Owner, repository and path cannot be . or ..");
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json"
  };

  const token = process.env.GITHUB_TOKEN;

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(MAX_WAIT)
  });

  if (!response.ok) {
    const errorBody = await response.text();

    throw new Error(
      `GitHub API error ${response.status}: ${errorBody}`
    );
  }

  return response.json() as Promise<T>;
}
