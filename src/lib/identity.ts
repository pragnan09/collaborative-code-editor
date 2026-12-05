export interface UserProfile {
  name: string;
  color: string;
}

export const CURSOR_COLORS = [
  '#38bdf8',
  '#a78bfa',
  '#f472b6',
  '#34d399',
  '#fbbf24',
  '#fb7185',
  '#22d3ee',
  '#f97316',
];

const ADJECTIVES = ['swift', 'bright', 'clever', 'nimble', 'cosmic', 'lucid', 'quiet', 'bold'];
const NOUNS = ['falcon', 'otter', 'lynx', 'spark', 'cedar', 'beacon', 'prism', 'comet'];
const PROFILE_STORAGE_KEY = 'synccode.profile.v1';
const SIGNALING_STORAGE_KEY = 'synccode.signaling.v1';

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function generateRoomId(): string {
  const num = Math.floor(100 + Math.random() * 900);
  return `${pickRandom(ADJECTIVES)}-${pickRandom(NOUNS)}-${num}`;
}

export function sanitizeRoomId(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || generateRoomId();
}

export function setRoomInUrl(roomId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API errors on restricted origins such as file://
  }
}

export function getInitialRoomId(): string {
  if (typeof window === 'undefined') return 'demo-room';
  const fromUrl = new URLSearchParams(window.location.search).get('room');
  if (fromUrl?.trim()) return sanitizeRoomId(fromUrl);
  const created = generateRoomId();
  setRoomInUrl(created);
  return created;
}

export function buildInviteUrl(roomId: string): string {
  if (typeof window === 'undefined') return `?room=${encodeURIComponent(roomId)}`;
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomId);
  return url.toString();
}

export function loadUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      if (parsed.name && parsed.color) {
        return { name: parsed.name, color: parsed.color };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const adj = pickRandom(ADJECTIVES);
  const noun = pickRandom(NOUNS);
  const num = Math.floor(10 + Math.random() * 89);
  const profile: UserProfile = {
    name: `${adj[0].toUpperCase()}${adj.slice(1)} ${noun[0].toUpperCase()}${noun.slice(1)} ${num}`,
    color: pickRandom(CURSOR_COLORS),
  };
  saveUserProfile(profile);
  return profile;
}

export function saveUserProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage write errors
  }
}

export function getDefaultSignalingUrl(): string {
  const envUrl = import.meta.env.VITE_SIGNALING_URL as string | undefined;
  if (envUrl?.trim()) return envUrl.trim();
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    return `${protocol}//${host}:4444`;
  }
  return 'ws://localhost:4444';
}

export function loadSignalingUrl(): string {
  try {
    const stored = localStorage.getItem(SIGNALING_STORAGE_KEY);
    if (stored?.trim()) return stored.trim();
  } catch {
    // Ignore storage read errors
  }
  return getDefaultSignalingUrl();
}

export function saveSignalingUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (!trimmed) localStorage.removeItem(SIGNALING_STORAGE_KEY);
    else localStorage.setItem(SIGNALING_STORAGE_KEY, trimmed);
  } catch {
    // Ignore storage write errors
  }
}

