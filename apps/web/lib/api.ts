import type { Dashboard, GameStatus, SessionUser, SyncStatus } from '@psn-backlog/shared';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body?.errors)
      ? body.errors.map((e: { message: string }) => e.message).join(' ')
      : (body?.message ?? 'Algo deu errado. Tente de novo.');
    throw new ApiError(Array.isArray(msg) ? msg.join(' ') : String(msg), res.status);
  }
  return body as T;
}

export const api = {
  linkAccount: (npsso: string) => request<SessionUser>('/auth/psn/link', { method: 'POST', body: JSON.stringify({ npsso }) }),
  loginPublic: (onlineId: string) => request<SessionUser>('/auth/psn/public', { method: 'POST', body: JSON.stringify({ onlineId }) }),
  me: () => request<SessionUser>('/auth/me'),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  deleteAccount: () => request<void>('/auth/account', { method: 'DELETE' }),
  dashboard: () => request<Dashboard>('/dashboard'),
  syncStatus: () => request<SyncStatus>('/sync/status'),
  /** Avança a sincronização (no modo sem worker) e devolve o progresso. */
  syncStep: () => request<SyncStatus>('/sync/step', { method: 'POST' }),
  sync: (force = false) => request<{ queued: boolean; reason?: string }>(`/sync${force ? '?force=true' : ''}`, { method: 'POST' }),
  setStatus: (titleId: string, status: GameStatus | null) =>
    request<{ status: GameStatus; manual: boolean }>(`/titles/${titleId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
};

export const STATUS: Record<GameStatus, { label: string; color: string }> = {
  ZERADO: { label: 'Zerado', color: 'var(--ok)' },
  PELA_METADE: { label: 'Pela metade', color: 'var(--mid)' },
  SEM_FINAL: { label: 'Jogado, sem final', color: 'var(--off)' },
  NUNCA_JOGADO: { label: 'Nunca jogado', color: 'var(--never)' },
};
