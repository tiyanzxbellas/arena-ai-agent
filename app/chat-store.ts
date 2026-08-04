'use client';

import { useCallback, useSyncExternalStore } from 'react';

export interface FileItem {
  path: string;
  content: string;
}

export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  preview?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: Attachment[];
  e2bResult?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  files: FileItem[];
  createdAt: number;
  updatedAt: number;
}

const STORAGE_KEY = 'arena-agent-chats-v1';

/** Fresh project files given to every brand-new chat so each room starts clean. */
export const DEFAULT_FILES: FileItem[] = [
  { path: 'README.md', content: '# My Project\n\nBuilt with Arena AI Agent' },
];

/** Turn the first user message into a short sidebar title (like arena.ai/agent). */
export function makeTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New chat';
  return clean.length > 38 ? `${clean.slice(0, 38).trimEnd()}…` : clean;
}

function newId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createSession(title = 'New chat'): ChatSession {
  const now = Date.now();
  return {
    id: newId(),
    title,
    messages: [],
    files: DEFAULT_FILES.map((f) => ({ ...f })),
    createdAt: now,
    updatedAt: now,
  };
}

/** Defensive: never crash on malformed/corrupt stored data. */
function normalizeSession(raw: unknown): ChatSession {
  const r = (raw ?? {}) as Partial<ChatSession> & { messages?: unknown; files?: unknown };
  return {
    id: typeof r.id === 'string' && r.id ? r.id : newId(),
    title: typeof r.title === 'string' && r.title ? r.title : 'New chat',
    messages: Array.isArray(r.messages) ? (r.messages as ChatMessage[]) : [],
    files:
      Array.isArray(r.files) && (r.files as FileItem[]).length
        ? (r.files as FileItem[])
        : DEFAULT_FILES.map((f) => ({ ...f })),
    createdAt: Number(r.createdAt) || Date.now(),
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}

/* -------------------------------------------------------------------------- */
/*  External store (module singleton) — read via useSyncExternalStore so the  */
/*  initial load from localStorage stays SSR-safe (no setState-in-effect, no   */
/*  hydration mismatch) and writes are debounced.                              */
/* -------------------------------------------------------------------------- */

interface StoreState {
  sessions: ChatSession[];
  activeId: string;
}

const SERVER_STATE: StoreState = { sessions: [], activeId: '' };

let state: StoreState = SERVER_STATE;
let initialized = false;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function readSessions(): ChatSession[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as unknown[])
      .map(normalizeSession)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function writeSessions(sessions: ChatSession[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Storage may be unavailable or over quota — the in-memory session still works.
  }
}

function loadInitialState(): StoreState {
  const loaded = readSessions();
  if (loaded.length) return { sessions: loaded, activeId: loaded[0].id };
  const fresh = createSession();
  return { sessions: [fresh], activeId: fresh.id };
}

function ensureInitialized(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  state = loadInitialState();
  window.addEventListener('beforeunload', flushPersist);
  document.addEventListener('visibilitychange', flushPersist);
}

function subscribe(listener: () => void): () => void {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): StoreState {
  ensureInitialized();
  return state;
}

function getServerSnapshot(): StoreState {
  return SERVER_STATE;
}

function emit(): void {
  for (const l of listeners) l();
}

/** Debounced persistence so fast edits (e.g. typing in the editor) don't
 *  re-serialize the whole history on every keystroke. */
function schedulePersist(sessions: ChatSession[]): void {
  if (typeof window === 'undefined') return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeSessions(sessions);
  }, 350);
}

/** Flush any pending debounced save immediately (page hide / unload). */
function flushPersist(): void {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  writeSessions(state.sessions);
}

function commit(next: StoreState): void {
  state = next;
  schedulePersist(next.sessions);
  emit();
}

export interface UseChatSessions {
  sessions: ChatSession[];
  activeId: string;
  activeSession: ChatSession | null;
  updateSession: (id: string, updater: (s: ChatSession) => ChatSession) => void;
  updateActive: (updater: (s: ChatSession) => ChatSession) => void;
  createNew: () => string;
  switchTo: (id: string) => void;
  remove: (id: string) => void;
}

export function useChatSessions(): UseChatSessions {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { sessions, activeId } = current;
  const activeSession = sessions.find((s) => s.id === activeId) ?? sessions[0] ?? null;

  /** Update one specific chat — safe to use inside async flows after a chat switch. */
  const updateSession = useCallback((id: string, updater: (s: ChatSession) => ChatSession) => {
    commit({
      ...state,
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...updater(s), updatedAt: Date.now() } : s,
      ),
    });
  }, []);

  /** Update the currently active chat. */
  const updateActive = useCallback((updater: (s: ChatSession) => ChatSession) => {
    commit({
      ...state,
      sessions: state.sessions.map((s) =>
        s.id === state.activeId ? { ...updater(s), updatedAt: Date.now() } : s,
      ),
    });
  }, []);

  /** Start a fresh, isolated chat room and make it active. */
  const createNew = useCallback((): string => {
    const fresh = createSession();
    commit({ sessions: [fresh, ...state.sessions], activeId: fresh.id });
    return fresh.id;
  }, []);

  /** Switch to an existing chat room (bumps it to the top of the list). */
  const switchTo = useCallback((id: string) => {
    commit({
      activeId: id,
      sessions: state.sessions.map((s) => (s.id === id ? { ...s, updatedAt: Date.now() } : s)),
    });
  }, []);

  /** Delete a chat room. If it was the last one, spin up a fresh empty room. */
  const remove = useCallback((id: string) => {
    const next = state.sessions.filter((s) => s.id !== id);
    if (next.length === 0) {
      const fresh = createSession();
      commit({ sessions: [fresh], activeId: fresh.id });
      return;
    }
    commit({ sessions: next, activeId: id === state.activeId ? next[0].id : state.activeId });
  }, []);

  return { sessions, activeId, activeSession, updateSession, updateActive, createNew, switchTo, remove };
}
