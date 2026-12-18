import type { ShipClassId } from '@black-tide/shared';
import type { UpgradeCategory } from '../engine/EventBus';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

export interface AuthUser {
  id: string;
  username: string;
}

export interface ServerCaptainProfile {
  userId: string;
  bankedGold: number;
  shipClass: ShipClassId;
  unlockedShips: ShipClassId[];
  hullTier: number;
  sailsTier: number;
  cannonsTier: number;
  infamy: number;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = (await res.json()) as T & { error?: string; message?: string };
  if (!res.ok) {
    throw new Error(data.error ?? data.message ?? `Request failed (${res.status})`);
  }
  return data;
}

export function registerCaptain(username: string, password: string): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/user/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function loginCaptain(username: string, password: string): Promise<AuthResponse> {
  return requestJson<AuthResponse>('/user/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchMyProfile(token: string): Promise<ServerCaptainProfile> {
  const res = await requestJson<{ profile: ServerCaptainProfile }>('/user/', { method: 'GET' }, token);
  return res.profile;
}

export async function apiBuyUpgrade(
  token: string,
  category: UpgradeCategory
): Promise<ServerCaptainProfile> {
  const res = await requestJson<{ profile: ServerCaptainProfile }>(
    '/user/profile/upgrade',
    { method: 'POST', body: JSON.stringify({ category }) },
    token
  );
  return res.profile;
}

export async function apiBuyOrSelectShip(
  token: string,
  shipClass: ShipClassId
): Promise<ServerCaptainProfile> {
  const res = await requestJson<{ profile: ServerCaptainProfile }>(
    '/user/profile/ship',
    { method: 'POST', body: JSON.stringify({ shipClass }) },
    token
  );
  return res.profile;
}

export async function fetchLeaderboard(): Promise<Array<{ username: string; infamy: number }>> {
  const res = await requestJson<{ top: Array<{ username: string; infamy: number }> }>('/leaderboard');
  return res.top;
}
