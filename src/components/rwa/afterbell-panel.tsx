"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { TruthReceipt } from "@/components/receipt/truth-receipt";
import type { PreTradeAnswer } from "@/lib/api/check";
import { formatMoney } from "@/lib/format";
import type { VerdictCode } from "@/lib/verdict";
import { DOORS_AS_OF, REGION_LABEL, type Access, type Region } from "@/lib/doors";
import { cn } from "@/lib/utils";
import { recordWait, saveRegion, useRegion, useWaits } from "@/lib/local";

const TONE: Record<VerdictCode, string> = {
  FAIR_NOW: "border-pulse/40 bg-pulse-soft text-pulse",
  WAIT_FOR_THE_BELL: "border-warn/40 bg-warn-soft text-warn",
  SWITCH_WRAPPER: "border-warn/40 bg-warn-soft text-warn",
  OFF_FAIR_NOW: "border-warn/40 bg-warn-soft text-warn",
  CANT_EXIT_AT_SIZE: "border-destructive/40 bg-destructive/10 text-destructive",
  NOT_WHAT_THE_NAME_SAYS: "border-destructive/40 bg-destructive/10 text-destructive",
  NO_PRICE: "bg-muted text-muted-foreground",
};

type Token = { cryptoId: number; symbol: string | null; issuer: string | null };

const ACCESS: Record<Access, [string, string]> = {
  open: ["You can use this door", "text-pulse"],
  professional: ["Professional / qualified investors only", "text-warn"],
  excluded: ["Not offered where you are", "text-destructive"],
  unknown: ["Issuer docs don't say for your region", "text-muted-foreground"],
};


/** "I want to buy or sell $X of token T now. Should I?" Calls /api/check. */
export function AfterBellPanel({ rwaId, tokens }: { rwaId: number; tokens: Token[] }) {
  const [cryptoId, setCryptoId] = useState<number | "">("");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [size, setSize] = useState("1000");
  const stored = useRegion();
  const waits = useWaits();
  const region: Region = stored in REGION_LABEL ? (stored as Region) : "OTHER";
  const [res, setRes] = useState<{ ok: true; a: PreTradeAnswer } | { ok: false; error: string } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const amount = Number(size);
    if (!(amount > 0)) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      const q = new URLSearchParams({ rwa_id: String(rwaId), side, size: String(amount), region, ...(cryptoId ? { crypto_id: String(cryptoId) } : {}) });
      fetch(`/api/check?${q}`, { signal: ctrl.signal })
        .then(async (r) => {
          const b = await r.json();
          setRes(r.ok ? { ok: true, a: b } : { ok: false, error: b?.error?.title ?? "Check failed" });
        })
        .catch((e: Error) => e.name !== "AbortError" && setRes({ ok: false, error: "Couldn’t reach PULSE." }))
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [rwaId, cryptoId, side, size, region]);

  const a = res?.ok ? res.a : null;
  return (
    <div className="surface flex flex-col gap-5 p-5 sm:p-7">
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="eyebrow">Token</span>
          <select value={cryptoId} onChange={(e) => setCryptoId(e.target.value ? Number(e.target.value) : "")} className="h-9 rounded-lg border bg-background px-2">
            <option value="">Deepest priced token</option>
            {tokens.map((t) => (
              <option key={t.cryptoId} value={t.cryptoId}>
                {t.symbol ?? t.cryptoId}
                {t.issuer ? ` · ${t.issuer}` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <span className="eyebrow">Side</span>
          <div className="flex h-9 overflow-hidden rounded-lg border">
            {(["buy", "sell"] as const).map((s) => (
              <button key={s} type="button" onClick={() => setSide(s)} className={cn("px-3 capitalize", side === s ? "bg-foreground text-background" : "hover:bg-muted")}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="eyebrow">Size (USD)</span>
          <input inputMode="decimal" value={size} onChange={(e) => setSize(e.target.value.replace(/[^\d.]/g, ""))} className="h-9 w-32 rounded-lg border bg-background px-2 font-mono" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="eyebrow">You are in</span>
          <select
            value={region}
            onChange={(e) => saveRegion(e.target.value)}
            className="h-9 rounded-lg border bg-background px-2"
          >
            {(Object.keys(REGION_LABEL) as Region[]).map((r) => (
              <option key={r} value={r}>
                {REGION_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        {loading && <Loader2 className="mb-2 size-4 animate-spin text-muted-foreground" aria-label="Checking" />}
      </div>

      {res && !res.ok && <p className="text-sm text-destructive">{res.error}</p>}
      {a && (
        <div className="flex flex-col gap-4" aria-live="polite">
          <div className={cn("flex flex-col gap-1 rounded-xl border px-4 py-3", TONE[a.verdict.code])}>
            <span className="text-lg font-semibold tracking-tight">{a.verdict.label}</span>
            <span className="text-sm">{a.verdict.reason}</span>
            {a.verdict.code === "WAIT_FOR_THE_BELL" && a.side === "buy" && a.shareSymbol && a.receipts.tokenPrice?.value != null && (
              waits.some((w) => w.rwaId === a.rwaId && w.reopenAt === a.session.nextOpen) ? (
                <span className="mt-1 text-xs">Tracking this wait. Pulse grades it at the reopen.</span>
              ) : (
                <button
                  type="button"
                  className="mt-1 self-start text-xs font-medium underline underline-offset-4"
                  onClick={() =>
                    recordWait({
                      rwaId: a.rwaId,
                      token: a.token.symbol ?? String(a.token.cryptoId),
                      shareSymbol: a.shareSymbol!,
                      price: Number(a.receipts.tokenPrice!.value),
                      unit: a.verdict.unit,
                      sizeUsd: a.sizeUsd,
                      reopenAt: a.session.nextOpen,
                      at: a.generatedAt,
                    })
                  }
                >
                  I&apos;ll wait: grade it at the reopen
                </button>
              )
            )}
          </div>
          <dl className="grid grid-cols-[10rem_1fr] gap-y-2 text-sm">
            {a.verdict.rows.map((r) => (
              <div key={r.label} className="contents">
                <dt className="text-muted-foreground">{r.label}</dt>
                <dd className="font-mono text-[12.5px] break-words">{r.value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
            {a.receipts.tokenPrice && <TruthReceipt receipt={a.receipts.tokenPrice} display={formatMoney(Number(a.receipts.tokenPrice.value))}><span>Token price receipt</span></TruthReceipt>}
            {a.receipts.reference && <TruthReceipt receipt={a.receipts.reference} display={formatMoney(Number(a.receipts.reference.value))}><span>Share price receipt</span></TruthReceipt>}
            {a.receipts.depth && <TruthReceipt receipt={a.receipts.depth} display={formatMoney(Number(a.receipts.depth.value))}><span>Pool depth receipt</span></TruthReceipt>}
          </div>
          {a.door ? (
            <div className="flex flex-col gap-2 rounded-xl border p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">The door · {a.door.issuer}</span>
                <span className="rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase">SEC: {a.door.sec}</span>
                {a.door.access && <span className={cn("text-xs font-medium", ACCESS[a.door.access][1])}>{ACCESS[a.door.access][0]}</span>}
              </div>
              <dl className="grid grid-cols-[9rem_1fr] gap-y-1.5 text-[13px]">
                <dt className="text-muted-foreground">You hold</dt>
                <dd>{a.door.holds}</dd>
                <dt className="text-muted-foreground">Redeem into</dt>
                <dd>{a.door.redeemInto}</dd>
                <dt className="text-muted-foreground">Minimum</dt>
                <dd>{a.door.minimumUsd != null ? formatMoney(a.door.minimumUsd) : "Not stated"}</dd>
                <dt className="text-muted-foreground">Door hours</dt>
                <dd>{a.door.hours ?? "Not stated in issuer docs"}</dd>
                <dt className="text-muted-foreground">Dividends</dt>
                <dd>{a.door.dividends}</dd>
              </dl>
              <p className="text-xs text-muted-foreground">
                From the issuer&apos;s own documents, checked {DOORS_AS_OF}:{" "}
                {a.door.sources.map((s, i) => (
                  <a key={s} href={s} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                    [{i + 1}]
                  </a>
                ))}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">This issuer isn&apos;t in the door registry yet, so who can mint or redeem is unknown.</p>
          )}
          <p className="text-xs text-muted-foreground">A price check on CMC data, not investment advice. AfterBell never places trades.</p>
        </div>
      )}
    </div>
  );
}
