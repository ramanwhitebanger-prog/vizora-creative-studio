export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export async function safeParseJson<T = any>(res: Response): Promise<SafeJsonResult<T>> {
  const status = res.status;
  let text = '';
  try {
    text = await res.text();
  } catch {
    return {
      ok: false,
      status,
      data: null,
      error: 'Unable to read server response.',
    };
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return {
      ok: res.ok,
      status,
      data: null,
      error: res.ok ? undefined : `Server returned an empty response (HTTP ${status}).`,
    };
  }

  if (trimmed.startsWith('<') || trimmed.toLowerCase().startsWith('<!doctype')) {
    return {
      ok: false,
      status,
      data: null,
      error:
        'Backend API returned an HTML page instead of JSON. Ensure the full-stack Express server is running.',
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return {
      ok: res.ok,
      status,
      data: parsed,
      error: res.ok ? undefined : (parsed as any)?.error || `Request failed (HTTP ${status}).`,
    };
  } catch {
    return {
      ok: false,
      status,
      data: null,
      error: `Invalid JSON response from server (HTTP ${status}).`,
    };
  }
}

export async function safeFetchJson<T = any>(
  url: string,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  try {
    const res = await fetch(url, init);
    return await safeParseJson<T>(res);
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.message || 'Network request failed.',
    };
  }
}
