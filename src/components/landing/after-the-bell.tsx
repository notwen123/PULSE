"use client";

import Link from "next/link";
import type { BellGap } from "@/lib/api/bell-gap";
import type { LedgerBasket } from "@/lib/api/ledger";
import { useJson } from "@/lib/use-json";
import { BellGapChart } from "./bell-gap";

const pct = (bps: number | null) => (bps == null ? "—" : `${(Math.abs(bps) / 100).toFixed(2)}%`);

/** The night band's live content, loaded in its own requests so the page itself stays light. */
export function AfterTheBell({ rwaId }: { rwaId: number }) {
  const g = useJson<BellGap>(`/api/bell-gap?rwa_id=${rwaId}`);
  const b = useJson<LedgerBasket>("/api/ledger");
  const h = b && b.live ? b.headline : null;

  return (
    <>
      {g === null ? <div className="h-[70vh] animate-pulse" aria-busy /> : g ? <BellGapChart g={g} /> : <div className="h-24" />}
      {h && h.weekendAbsErrorBps != null && b && (
        <div className="grid gap-12 border-t border-night-line pt-16 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-5">
            <h2 className="display text-4xl leading-[1.1] sm:text-5xl">
              Across {h.weekendWindows} weekends, the weekend price missed Monday&apos;s open by a median {pct(h.weekendAbsErrorBps)}.
            </h2>
            <p className="max-w-xl text-[17px] leading-relaxed text-night-muted">
              The Reopen Ledger grades every closed-market price for {h.tokens} tokens on the top-ranked stocks against where the share actually opened. The token
              beat Friday&apos;s close as a forecast in {h.beatCloseRate == null ? "—" : `${Math.round(h.beatCloseRate * 100)}%`} of weekends, so it carries real
              information. It just isn&apos;t the price until the bell says so.
            </p>
            <Link href="/ledger" className="self-start rounded-full border border-night-line px-5 py-2.5 text-sm font-medium hover:border-night-text">
              See every window
            </Link>
          </div>
          <div>
            <p className="text-sm text-night-muted">Median miss against the reopen, by issuer</p>
            <ol className="mt-3 divide-y divide-night-line border-y border-night-line">
              {b.byIssuer.slice(0, 6).map((i) => (
                <li key={i.issuer} className="flex items-baseline justify-between gap-4 py-3 text-[15px]">
                  <span>{i.issuer}</span>
                  <span className="tabular text-night-muted">
                    <span className="text-night-text">{pct(i.medianAbsErrorBps)}</span> over {i.windows} windows
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
