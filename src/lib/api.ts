// Talking to Cairn's own API. A 401 anywhere means the session ended: the app goes back to the sign-in screen.
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export const SIGNED_OUT = 'cairn-signed-out';

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers: opts.body === undefined ? undefined : { 'content-type': 'application/json' },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('Can\'t reach Cairn. Check your connection.', 0);
  }
  let data: any = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    if (res.status === 401 && path !== 'auth') window.dispatchEvent(new Event(SIGNED_OUT));
    throw new ApiError(data?.error ?? `Cairn answered ${res.status}.`, res.status);
  }
  return data as T;
}
