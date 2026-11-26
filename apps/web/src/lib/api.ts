// Typed fetch wrapper. The API URL comes from NEXT_PUBLIC_API_URL. Errors use the shared shape
// {"error": {"code", "message"}} (docs/specs/00-overview.md).

export class ApiFailure extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiFailure";
  }
}

type Config = { baseUrl: string; getToken: () => Promise<string | null> };

let config: Config = {
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
  getToken: async () => null,
};

export function configureApi(next: Config): void {
  config = next;
}

export function apiBaseUrl(): string {
  return config.baseUrl;
}

type Options = { method?: string; body?: unknown; signal?: AbortSignal };

export async function apiFetch<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = await config.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(config.baseUrl + path, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiFailure(0, "network", "Cannot reach the server. Check your internet connection.");
  }

  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
    if (err?.code) throw new ApiFailure(res.status, err.code, err.message ?? "Something went wrong.");
    const code = res.status === 404 ? "not_found" : res.status >= 500 ? "server_error" : "request_failed";
    throw new ApiFailure(res.status, code, "Something went wrong on the server. Please try again.");
  }
  return json as T;
}
