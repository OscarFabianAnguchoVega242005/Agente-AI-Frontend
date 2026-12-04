import { supabase, API_BASE_URL } from './supabase';
import type { AgentMode, ConnectorsResponse, ConversationTurn, TaskSummary } from '../types';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

/** Tiempo máximo de una petición: el servidor gratuito de Render tarda en despertar (~60 s) y sube adjuntos. */
const LONG_TIMEOUT_MS = 90_000;
const DEFAULT_TIMEOUT_MS = 45_000;

async function request<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
  /** false: un 401 no cierra la sesión (p. ej. enlace del equipo abierto sin haber iniciado sesión) */
  signOutOn401 = true
): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch (err) {
    if ((err as Error)?.name === 'TimeoutError') {
      throw new ApiError('El servidor tardó demasiado en responder. Reintenta en unos segundos.', 0);
    }
    throw new ApiError(
      'No se pudo contactar con el servidor. Si está en Render puede estar despertando; reintenta en unos segundos.',
      0
    );
  }

  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (res.status === 401) {
      if (!signOutOn401) throw new ApiError(body.error ?? 'Inicia sesión para continuar.', 401);
      // Sesión caducada o revocada: se cierra para volver a la pantalla de inicio de sesión
      void supabase.auth.signOut({ scope: 'local' });
      throw new ApiError('Tu sesión expiró. Inicia sesión de nuevo.', 401);
    }
    throw new ApiError(body.error ?? `El servidor respondió con error ${res.status}`, res.status);
  }
  return body as T;
}

/**
 * Las URLs de autorización las devuelve el servidor: se comprueba que sean de GitHub o de Google antes de
 * redirigir, para que un backend comprometido o mal configurado no mande al usuario a una página falsa.
 */
function assertOAuthUrl(url: string, provider: 'github' | 'google'): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ApiError('Dirección de autorización no válida.', 0);
  }
  const ok =
    parsed.protocol === 'https:' &&
    (provider === 'github'
      ? parsed.hostname === 'github.com' && parsed.pathname === '/login/oauth/authorize'
      : parsed.hostname === 'accounts.google.com' && parsed.pathname.startsWith('/o/oauth2/'));
  if (!ok) throw new ApiError('Dirección de autorización no válida.', 0);
  return url;
}

export type ShareVisibility = 'team' | 'public';

export interface ShareInfo {
  token: string;
  visibility: ShareVisibility;
  shared_at: string;
  turns: number;
}

export interface SharedConversation {
  token: string;
  visibility: ShareVisibility;
  owner_name: string | null;
  conversation_id: string;
  title: string;
  target_repo: string | null;
  shared_at: string;
  is_owner: boolean;
  turns: Array<{ prompt: string; response: string | null; status: string; mode: string; created_at: string; attachments: number }>;
}

export const api = {
  getConnectors: () => request<ConnectorsResponse>('/api/connectors'),

  connectGithub: (token: string) =>
    request<{ connected: true; username: string; avatar_url: string }>('/api/connectors/github', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  githubOAuthStart: () =>
    request<{ url: string; state: string }>('/api/connectors/github/oauth/start', { method: 'POST' }).then((r) => ({
      ...r,
      url: assertOAuthUrl(r.url, 'github'),
    })),

  githubOAuthExchange: (code: string, state: string) =>
    request<{ connected: true; username: string; avatar_url: string }>('/api/connectors/github/oauth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code, state }),
    }),

  gmailOAuthStart: () =>
    request<{ url: string; state: string }>('/api/connectors/gmail/oauth/start', { method: 'POST' }).then((r) => ({
      ...r,
      url: assertOAuthUrl(r.url, 'google'),
    })),

  gmailOAuthExchange: (code: string, state: string) =>
    request<{ connected: true; email: string; avatar_url: string | null; warning?: string }>(
      '/api/connectors/gmail/oauth/exchange',
      { method: 'POST', body: JSON.stringify({ code, state }) }
    ),

  disconnect: (provider: 'github' | 'gmail') =>
    request<{ disconnected: true }>(`/api/connectors/${provider}`, { method: 'DELETE' }),

  listTasks: () => request<{ tasks: TaskSummary[] }>('/api/tasks'),

  getConversation: (id: string) => request<{ turns: ConversationTurn[] }>(`/api/conversations/${id}`),

  renameConversation: (id: string, title: string) =>
    request<{ id: string; title: string }>(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),

  getShare: (id: string) => request<{ share: ShareInfo | null }>(`/api/conversations/${id}/share`),

  saveShare: (id: string, visibility: ShareVisibility) =>
    request<{ share: ShareInfo }>(`/api/conversations/${id}/share`, {
      method: 'PUT',
      body: JSON.stringify({ visibility }),
    }),

  revokeShare: (id: string) => request<{ revoked: true }>(`/api/conversations/${id}/share`, { method: 'DELETE' }),

  /** Conversación compartida: funciona sin sesión si es pública; si es del equipo, la sesión se envía si existe. */
  getShared: (token: string) => request<SharedConversation>(`/api/shared/${encodeURIComponent(token)}`, {}, DEFAULT_TIMEOUT_MS, false),

  cancelConversation: (id: string) =>
    request<{ cancelled: number }>(`/api/conversations/${id}/cancel`, { method: 'POST' }),

  deleteConversation: (id: string) =>
    request<{ deleted: true }>(`/api/conversations/${id}`, { method: 'DELETE' }),

  createTask: (payload: {
    prompt: string;
    mode: AgentMode;
    targetRepo?: string;
    conversationId?: string;
    attachments?: Array<{ name: string; mimeType: string; data: string }>;
  }) =>
    request<{ taskId: string; conversationId: string; status: string }>('/api/tasks', {
      method: 'POST',
      // Zona horaria del navegador: Atlas da las horas en hora local
      body: JSON.stringify({ ...payload, timeZone: browserTimeZone() }),
    }, LONG_TIMEOUT_MS),

  transcribe: (audio: string, mimeType: string) => transcribeAudio(audio, mimeType),
};

/** Dictado por voz cuando el navegador no tiene reconocimiento propio: Atlas transcribe el audio. */
export function transcribeAudio(audio: string, mimeType: string) {
  return request<{ text: string }>(
    '/api/transcribe',
    { method: 'POST', body: JSON.stringify({ audio, mimeType }) },
    LONG_TIMEOUT_MS
  );
}

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
