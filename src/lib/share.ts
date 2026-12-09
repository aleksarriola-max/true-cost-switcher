import type { FormState } from "./price";

// Inputs live in the URL fragment (the part after #), which browsers do not send to servers.
export interface Snapshot {
  at: string;
  verdict: string;
  C: string | null;
  S: string | null;
  /** Compact receipt: line id and its value (null when unknown or not applicable). Optional so older saves still load. */
  lines?: { id: string; v: string | null }[];
}

export const compactLines = (lines: { id: string; state: string; value?: string }[]): { id: string; v: string | null }[] =>
  lines.map((l) => ({ id: l.id, v: l.state === "value" || l.state === "zero" ? (l.value ?? null) : null }));

export function diffLines(then: { id: string; v: string | null }[] | undefined, now: { id: string; v: string | null }[]): { id: string; before: string | null; after: string | null }[] {
  if (!then) return [];
  const prev = new Map(then.map((l) => [l.id, l.v]));
  return now.filter((l) => prev.has(l.id) && prev.get(l.id) !== l.v).map((l) => ({ id: l.id, before: prev.get(l.id) ?? null, after: l.v }));
}

const toB64 = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64 = (s: string): string => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodeShare(form: FormState, snap: Snapshot | null): string {
  return toB64(JSON.stringify({ v: 1, f: form, s: snap }));
}

export function decodeShare(fragment: string): { form: FormState; snap: Snapshot | null } | null {
  try {
    const raw = fragment.replace(/^#/, "");
    if (!raw) return null;
    const o = JSON.parse(fromB64(raw));
    if (o?.v !== 1 || typeof o.f?.x !== "string" || typeof o.f?.y !== "string") return null;
    return { form: o.f as FormState, snap: (o.s as Snapshot | null) ?? null };
  } catch {
    return null;
  }
}
