import type { Metadata } from "next";
import Link from "next/link";
import { getLedgerBasket } from "@/lib/api/ledger";
import { formatUtcTime } from "@/lib/format";
import { ErrorState } from "@/components/state/error-state";
import { describeCmcError } from "@/lib/api/cmc";

export const metadata: Metadata = { title: "Reopen Ledger" };

const fmtBps = (b: number | null) => (b == null ? "—" : `${b > 0 ? "+" : ""}${b} bps`);
const fmtPct = (r: number | null) => (r == null ? "—" : `${Math.round(r * 100)}%`);

export default async function LedgerPage() {
  const result = await getLedgerBasket().catch((e: unknown) => e as Error);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-12 px-4 py-12 sm:px-6 lg:px-10">
      <header className="flex flex-col gap-4 border-b pb-10">
        <p className="eyebrow">AfterBell · Reopen Ledger</p>
        <h1 className="display text-4xl leading-[1.05] sm:text-5xl">Only the reopen can grade a closed-market price.</h1>
        <p className="max-w-2xl text-muted-foreground">
          When the US market is shut, token venues agreeing with each other proves nothing. The Reopen Ledger takes every token price CMC recorded while the
          market was closed (last last ~90 days, from /v2/cryptocurrency/ohlcv/historical or, when the plan lacks it, CMC&apos;s keyless DEX candles /v1/k-line/candles) and grades it against where the share actually reopened
          (daily opens, outside CMC).
        </p>
      </header>

      {result instanceof Error ? (
        <ErrorState {...describeCmcError(result)} />
      ) : !result.live ? (
        <p className="surface p-6 text-sm text-muted-foreground">The Reopen Ledger needs live CMC history. Set CMC_API_KEY on the server.</p>
      ) : (
        <>
          <section className="surface flex flex-col gap-4 p-7 sm:p-10">
            <p className="eyebrow">Headline · {result.headline.weekendWindows} weekend windows · {result.headline.tokens} tokens</p>
            <p className="display text-3xl leading-tight sm:text-4xl">
              Off-hours buyers paid a median <span className="text-pulse">{fmtBps(result.headline.weekendPremiumBps)}</span> versus the Monday reopen. The
              typical weekend miss was {fmtBps(result.headline.weekendAbsErrorBps).replace("+", "")}, and token prices beat Friday&apos;s close as a forecast in{" "}
              {fmtPct(result.headline.beatCloseRate)} of weekends.
            </p>
            <p className="text-xs text-muted-foreground">Measured {formatUtcTime(result.generatedAt)}. Basket: the top-ranked stock RWAs on CMC. Each token&apos;s history call is in its evidence row below.</p>
          </section>

          <section className="flex flex-col gap-4">
            <p className="eyebrow">Issuer honesty · median weekend-and-overnight miss vs the reopen (lower is better)</p>
            <div className="overflow-hidden rounded-2xl border bg-paper">
              {result.byIssuer.map((i) => (
                <div key={i.issuer} className="flex items-center justify-between border-b px-5 py-3 text-sm last:border-b-0">
                  <span className="font-medium">{i.issuer}</span>
                  <span className="font-mono text-muted-foreground tabular">
                    {fmtBps(i.medianAbsErrorBps).replace("+", "")} · {i.windows} windows
                  </span>
                </div>
              ))}
            </div>
          </section>

          {result.assets.map((a) => (
            <section key={a.rwaId} className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-4">
                <Link href={`/passport/${a.rwaId}`} className="text-lg font-semibold hover:underline">
                  {a.name} ({a.symbol})
                </Link>
                <span className="text-xs text-muted-foreground">{a.sessions} share sessions</span>
              </div>
              <div className="overflow-x-auto rounded-2xl border bg-paper">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-4 py-2 font-medium">Token</th>
                      <th className="px-4 py-2 font-medium">Windows</th>
                      <th className="px-4 py-2 font-medium">Median premium vs reopen</th>
                      <th className="px-4 py-2 font-medium">Median miss</th>
                      <th className="px-4 py-2 font-medium">Beat last close</th>
                      <th className="px-4 py-2 font-medium">Evidence</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-[12.5px] tabular">
                    {a.tokens.map((t) => (
                      <tr key={t.cryptoId} className="border-b last:border-b-0">
                        <td className="px-4 py-2.5 font-sans">
                          {t.symbol ?? t.cryptoId} <span className="text-muted-foreground">· {t.issuer ?? "issuer n/a"}</span>
                          {t.stats.unit !== 1 && <span className="ml-1 text-warn">(1 token = {t.stats.unit} shares)</span>}
                        </td>
                        <td className="px-4 py-2.5">{t.stats.windows}</td>
                        <td className="px-4 py-2.5">{fmtBps(t.stats.medianPremiumBps)}</td>
                        <td className="px-4 py-2.5">{fmtBps(t.stats.medianAbsErrorBps).replace("+", "")}</td>
                        <td className="px-4 py-2.5">{fmtPct(t.stats.beatCloseRate)}</td>
                        <td className="px-4 py-2.5">
                          <a
                            className="underline underline-offset-4"
                            href={`/api/evidence?${new URLSearchParams({ endpoint: t.evidence.endpoint, params: new URLSearchParams(t.evidence.params).toString(), hash: t.evidence.responseHash })}`}
                          >
                            {t.evidence.responseHash.slice(0, 8)}
                          </a>
                        </td>
                      </tr>
                    ))}
                    {!a.tokens.length && (
                      <tr>
                        <td colSpan={6} className="px-4 py-3 font-sans text-muted-foreground">No gradable closed windows returned for this asset.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
