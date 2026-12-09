import { useEffect, useMemo, useState } from "react";
import { loadCurated, loadQuote, type LoadStatus } from "../lib/data";
import { neededQuotes, price, type Ctx, type FormState, type Quote } from "../lib/price";
import { decodeShare, encodeShare } from "../lib/share";
import { Form } from "./Form";
import { Receipt } from "./Receipt";

const DISCLAIMER = "Educational tool. Not investment advice. Tax figures are estimates, not tax advice. Talk to a tax professional.";

const DEFAULT_FORM: FormState = {
  x: "BTC", y: "IBIT", xVenue: "coinbase", yVenue: "coinbase", amount: "10000", holdingYears: "5",
  commissionUsd: "0", spreadX: "", spreadY: "", useConversion: false,
  tax: { enabled: false, account: "taxable", basis: "", term: "long", longTermRate: "15", shortTermRate: "", niit: false, stateRate: "", lossUsable: "yes", deferralGrowth: "" },
};

export function App() {
  const [status, setStatus] = useState<LoadStatus | null>(null);
  const [form, setForm] = useState<FormState>(() => decodeShare(location.hash)?.form ?? DEFAULT_FORM);
  const [snap] = useState(() => decodeShare(location.hash)?.snap ?? null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [now, setNow] = useState(() => new Date().toISOString());
  const [copied, setCopied] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");

  useEffect(() => { void loadCurated().then(setStatus); }, []);
  const records = status?.kind === "live" ? status.records : [];
  const ctx: Ctx = useMemo(() => ({ curated: records, quotes, now }), [records, quotes, now]);

  // Fetch only the order books the chosen pair needs. The amount never leaves the browser.
  const needKey = status?.kind === "live" ? JSON.stringify(neededQuotes(form, { curated: records, quotes: [], now })) : "[]";
  useEffect(() => {
    if (status?.kind !== "live") return;
    let live = true;
    const need = JSON.parse(needKey) as { venue: Quote["venue"]; pair: string }[];
    void Promise.all(need.map((n) => loadQuote(n.venue, n.pair))).then((qs) => {
      if (!live) return;
      setQuotes(qs.filter((q): q is Quote => q !== null));
      setNow(new Date().toISOString());
      setLoadedKey(needKey);
    });
    return () => { live = false; };
  }, [needKey, status]);

  const priced = useMemo(() => {
    if (status?.kind !== "live" || !records.find((r) => r.key === form.x) || !records.find((r) => r.key === form.y)) return null;
    try { return price(form, ctx); } catch { return null; }
  }, [status, records, form, ctx]);

  const share = async () => {
    const s = priced?.verdict ? { at: now, verdict: priced.verdict.class ?? "INCOMPLETE", C: priced.verdict.C, S: priced.verdict.S } : null;
    const url = `${location.origin}${location.pathname}#${encodeShare(form, s)}`;
    history.replaceState(null, "", url);
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the URL is in the address bar */ }
  };

  const tax = records.find((r) => r.record_type === "tax_rule");

  return (
    <div className="mx-auto max-w-3xl p-4 font-sans text-slate-900 sm:p-6">
      <a href="#main" className="sr-only focus:not-sr-only focus:underline">Skip to the calculator</a>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">True-Cost Switcher</h1>
        <p className="text-slate-600">What it costs to switch, and whether the lower holding cost repays it.</p>
      </header>

      <main id="main" className="space-y-6">
        {status === null && <p>Loading…</p>}
        {status?.kind === "unavailable" && <p className="rounded bg-amber-50 p-3 text-amber-800">Data unavailable: {status.reason} No numbers are shown without a source.</p>}
        {status?.kind === "live" && (
          <>
            <Form form={form} setForm={setForm} curated={records} now={now} />
            {priced?.errors.length ? <p className="text-sm text-rose-700">{priced.errors.join(" ")}</p> : null}
            {priced?.verdict && loadedKey !== needKey && <p role="status" className="text-sm text-slate-600">Loading live prices…</p>}
            {priced?.verdict && loadedKey === needKey && <Receipt v={priced.verdict} unpriced={priced.built.input.context?.unpriced ?? []} taxRate={priced.built.taxRate} />}
            {snap && (
              <p className="text-xs text-slate-500">Shared result: calculated {snap.at.slice(0, 19).replace("T", " ")} ({snap.verdict}); the receipt above was recalculated now at {now.slice(0, 19).replace("T", " ")}.</p>
            )}
            <button type="button" className="rounded border border-slate-400 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600" onClick={share}>
              {copied ? "Link copied" : "Copy share link"}
            </button>
            {tax && (
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer">Tax rules used (reviewed {tax.last_reviewed})</summary>
                <pre className="mt-1 overflow-x-auto">{JSON.stringify(tax.data, null, 2)}</pre>
                <a className="underline" href={tax.source_url} target="_blank" rel="noreferrer">source</a>
              </details>
            )}
          </>
        )}
      </main>

      <footer className="mt-8 border-t border-slate-200 pt-3 text-xs text-slate-600">{DISCLAIMER}</footer>
    </div>
  );
}
