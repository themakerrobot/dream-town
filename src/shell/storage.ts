/**
 * localStorage 래퍼 — 키는 `dreamtown:<key>`.
 * 브라우저가 저장을 막아도(시크릿 모드 등) 던지지 않고 조용히 무시한다.
 */
const NS = 'dreamtown';

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${NS}:${key}`);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(`${NS}:${key}`, JSON.stringify(value));
  } catch {
    /* 저장 실패는 게임 진행을 막지 않는다 */
  }
}

export function removeKey(key: string): void {
  try { localStorage.removeItem(`${NS}:${key}`); } catch { /* 무시 */ }
}

export interface Store {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
  remove(key: string): void;
}

export const store: Store = { get: readJSON, set: writeJSON, remove: removeKey };
