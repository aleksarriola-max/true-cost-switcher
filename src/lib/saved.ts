import type { FormState } from "./price";
import type { Snapshot } from "./share";

// Saved switches live only in this browser (localStorage). Nothing is sent to a server.
export interface SavedSwitch {
  id: string;
  name: string;
  savedAt: string;
  form: FormState;
  snap: Snapshot;
}

const KEY = "tcs.saved.v1";
const MAX = 20;

export function loadSaved(): SavedSwitch[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((s) => s && typeof s.id === "string" && s.form && s.snap) : [];
  } catch {
    return [];
  }
}

function write(list: SavedSwitch[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    return true;
  } catch {
    return false;
  }
}

export function addSaved(list: SavedSwitch[], s: SavedSwitch): { list: SavedSwitch[]; ok: boolean } {
  const next = [s, ...list].slice(0, MAX);
  return { list: next, ok: write(next) };
}

export function removeSaved(list: SavedSwitch[], id: string): SavedSwitch[] {
  const next = list.filter((s) => s.id !== id);
  write(next);
  return next;
}
