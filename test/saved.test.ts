import { beforeEach, describe, expect, it } from "vitest";
import { addSaved, loadSaved, removeSaved, type SavedSwitch } from "../src/lib/saved";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

const mk = (id: string): SavedSwitch => ({ id, name: id, savedAt: "2026-12-09T20:00:00Z", form: { x: "BTC", y: "IBIT" } as any, snap: { at: "2026-12-09T20:00:00Z", verdict: "PAYS_BACK", C: "1.00", S: "2.00" } });

describe("saved switches", () => {
  it("round-trips, newest first, and deletes", () => {
    let list = addSaved([], mk("a")).list;
    list = addSaved(list, mk("b")).list;
    expect(loadSaved().map((s) => s.id)).toEqual(["b", "a"]);
    list = removeSaved(list, "b");
    expect(loadSaved().map((s) => s.id)).toEqual(["a"]);
  });
  it("keeps at most 20", () => {
    let list: SavedSwitch[] = [];
    for (let i = 0; i < 25; i++) list = addSaved(list, mk(String(i))).list;
    expect(loadSaved()).toHaveLength(20);
  });
  it("ignores corrupt storage and survives a missing localStorage", () => {
    store.set("tcs.saved.v1", "{not json");
    expect(loadSaved()).toEqual([]);
    delete (globalThis as any).localStorage;
    expect(loadSaved()).toEqual([]);
    expect(addSaved([], mk("x")).ok).toBe(false);
  });
});
