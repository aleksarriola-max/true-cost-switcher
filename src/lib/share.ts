import type { FormState } from "./price";

// Inputs live in the URL fragment (the part after #), which browsers do not send to servers.
export interface Snapshot {
  at: string;
  verdict: string;
  C: string | null;
  S: string | null;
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
