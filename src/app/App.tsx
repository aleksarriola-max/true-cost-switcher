import { useEffect, useState } from "react";
import { isStale, loadCurated, type LoadStatus } from "../lib/data";

const DISCLAIMER = "Educational tool. Not investment advice. Tax figures are estimates, not tax advice. Talk to a tax professional.";

export function App() {
  const [status, setStatus] = useState<LoadStatus | null>(null);
  useEffect(() => {
    void loadCurated().then(setStatus);
  }, []);

  return (
    <div className="mx-auto max-w-3xl p-6 font-sans text-slate-900">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">True-Cost Switcher</h1>
        <p className="text-slate-600">What it costs to switch, and whether the lower holding cost repays it.</p>
      </header>

      <main>
        <h2 className="mb-2 text-lg font-medium">Data layer</h2>
        {status === null && <p>Loading…</p>}
        {status?.kind === "unavailable" && <p className="text-amber-700">Data unavailable: {status.reason}</p>}
        {status && status.kind !== "unavailable" && (
          <>
            {status.kind === "snapshot" && (
              <p className="mb-2 text-amber-700">Showing a saved snapshot from {status.snapshotAt}, not live data.</p>
            )}
            <ul className="divide-y divide-slate-200 rounded border border-slate-200">
              {status.records.map((r) => (
                <li key={`${r.record_type}:${r.key}`} className="flex items-baseline justify-between gap-4 p-3 text-sm">
                  <span>
                    <span className="font-medium">{r.key}</span>
                    <span className="ml-2 text-slate-500">{r.record_type}</span>
                  </span>
                  <span className="text-right text-slate-600">
                    <a className="underline" href={r.source_url} target="_blank" rel="noreferrer">source</a>
                    {" · reviewed "}{r.last_reviewed}
                    {isStale(r.last_reviewed) && <span className="ml-2 rounded bg-amber-100 px-1 text-amber-800">stale</span>}
                    <span className="ml-2 rounded bg-slate-100 px-1">{r.confidence}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>

      <footer className="mt-8 border-t border-slate-200 pt-3 text-xs text-slate-500">{DISCLAIMER}</footer>
    </div>
  );
}
