import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { getBellGap } from "@/lib/api/bell-gap";
import { checkTrade, type PreTradeAnswer } from "@/lib/api/check";
import { getLedgerBasket } from "@/lib/api/ledger";
import { getPassport, searchRwa } from "@/lib/api/rwa";
import { formatMoney } from "@/lib/format";
import type { Passport } from "@/lib/types";
import { RwaSearch } from "@/components/rwa/rwa-search";
import { SessionClock } from "@/components/session-clock";
import { VerdictTicket } from "@/components/landing/verdict-ticket";
import { BellGapChart } from "@/components/landing/bell-gap";
import { ReceiptDocument } from "@/components/receipt/truth-receipt";
import { WeekendTax } from "@/components/pulse/weekend-tax";

// Live data on every visit: building it on a machine without CMC access would bake in an empty page.
export const dynamic = "force-dynamic";

/** The asset the landing follows end to end. Real CMC data, never a mockup. */
async function loadFeatured(): Promise<{ p: Passport; check: PreTradeAnswer | null } | null> {
  try {
    const { results } = await searchRwa("TSLA");
    const hit = results.find((r) => r.symbol === "TSLA") ?? results[0];
    if (!hit) return null;
    const [p, check] = await Promise.all([getPassport(hit.rwaId, "usd"), checkTrade({ rwaId: hit.rwaId, side: "buy", sizeUsd: 1000 }).catch(() => null)]);
    return { p, check };
  } catch {
    return null;
  }
}

async function BellGapSection({ p }: { p: Passport }) {
  const g = await getBellGap(p).catch(() => null);
  if (!g) return null;
  return <BellGapChart g={g} />;
}

async function LedgerFinding() {
  const b = await getLedgerBasket().catch(() => null);
  const h = b?.headline;
  if (!b?.live || !h || h.weekendPremiumBps == null) return null;
  const pct = (bps: number | null) => (bps == null ? "—" : `${(bps / 100).toFixed(2)}%`);
  return (
    <div className="grid gap-12 border-t border-night-line pt-16 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <h2 className="display text-4xl leading-[1.1] sm:text-5xl">
          Across {h.weekendWindows} weekends, the weekend price missed Monday&apos;s open by {pct(h.weekendAbsErrorBps)}.
        </h2>
        <p className="max-w-xl text-[17px] leading-relaxed text-night-muted">
          The Reopen Ledger grades every closed-market price for {h.tokens} tokens on the top-ranked stocks against where the share actually opened. Weekend
          buyers paid a median {h.weekendPremiumBps > 0 ? "+" : ""}
          {pct(h.weekendPremiumBps)} versus the open, and the token beat Friday&apos;s close as a forecast in {h.beatCloseRate == null ? "—" : `${Math.round(h.beatCloseRate * 100)}%`} of
          weekends.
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
  );
}

const CHECKS = [
  ["The session", "Is the US market open? When it isn't, nothing live can confirm a token's price, so the check widens its band and says so."],
  ["The share", "The listed share's live price, or its last after-hours print. A token is measured against it, not against other tokens."],
  ["The exit", "The deepest DEX pool for that exact token, and how far your order size would move it. Pools that haven't traded in a day are flagged."],
  ["The door", "What you legally hold, how the issuer lets holders in and out, the minimum, and whether it's open where you live. From the issuer's own documents."],
] as const;

export default async function Landing() {
  const featured = await loadFeatured();
  const check = featured?.check ?? null;
  const priceReceipt = featured?.p.aggregate?.receipts.averageTokenizedPrice;

  return (
    <>
      {/* Hero: the answer, live */}
      <section className="mx-auto grid max-w-7xl items-center gap-14 px-4 pt-14 pb-24 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-20 lg:px-10 lg:pt-20">
        <div className="flex min-w-0 flex-col gap-7">
          <SessionClock className="self-start rounded-full border bg-paper px-3 py-1" />
          <h1 className="display text-[2.75rem] leading-[1.04] sm:text-6xl lg:text-[4.25rem]">Know if a tokenized stock&apos;s price is real before you trade.</h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
            Tokenized stocks trade around the clock. The shares behind them don&apos;t. PULSE checks a token against its share, the market session, its pools and its
            issuer&apos;s terms, and shows you the receipt for every number.
          </p>
          <RwaSearch />
          <p className="text-sm text-muted-foreground">
            Building an agent?{" "}
            <Link href="/developers" className="font-medium text-action hover:underline">
              Use the API and MCP server
            </Link>
          </p>
        </div>
        <div className="min-w-0">
          {check ? (
            <VerdictTicket a={check} />
          ) : (
            <p className="rounded-[var(--radius-panel)] border bg-paper p-6 text-sm text-muted-foreground">The live check couldn&apos;t load from CMC right now. Search for any token on the left.</p>
          )}
        </div>
      </section>

      {/* After the bell */}
      <section className="night relative isolate overflow-clip">
        <div className="relative h-[68vh] min-h-[460px]">
          <Image src="/photos/nyse-night.jpg" alt="The New York Stock Exchange at night, its columns lit, the street empty" fill priority={false} sizes="100vw" className="object-cover object-[50%_35%]" />
          <div className="absolute inset-0 bg-gradient-to-b from-night/30 via-night/55 to-night" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-7xl px-4 pb-14 sm:px-6 lg:px-10">
            <h2 className="display max-w-3xl text-5xl leading-[1.05] sm:text-6xl lg:text-7xl">The bell stops at 4 PM. The tokens don&apos;t.</h2>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-night-muted">
              The US stock market is closed for about 135 of the 168 hours in a week. Here is last weekend for Tesla, hour by hour. Scroll to watch it unfold.
            </p>
          </div>
        </div>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          {featured && (
            <Suspense fallback={<div className="h-[60vh]" />}>
              <BellGapSection p={featured.p} />
            </Suspense>
          )}
          <div className="pb-24">
            <Suspense fallback={null}>
              <LedgerFinding />
            </Suspense>
          </div>
        </div>
      </section>

      {/* What gets checked */}
      <section className="mx-auto grid max-w-7xl gap-12 px-4 py-28 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)] lg:px-10">
        <div className="flex flex-col gap-4">
          <h2 className="display text-4xl leading-[1.1] sm:text-5xl">Four checks, one answer.</h2>
          <p className="max-w-md text-[17px] leading-relaxed text-muted-foreground">
            Pick a token, buy or sell, and an amount. AfterBell returns one verdict, from &ldquo;Fair now&rdquo; to &ldquo;Can&apos;t exit at this size&rdquo;, with the evidence
            underneath.
          </p>
        </div>
        <dl className="divide-y border-y">
          {CHECKS.map(([t, d]) => (
            <div key={t} className="grid gap-2 py-6 sm:grid-cols-[10rem_1fr] sm:gap-8">
              <dt className="text-[17px] font-semibold">{t}</dt>
              <dd className="text-[15px] leading-relaxed text-muted-foreground">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Receipts */}
      {featured?.p.aggregate && priceReceipt && (
        <section className="border-y bg-paper">
          <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 py-28 sm:px-6 lg:grid-cols-2 lg:px-10">
            <div className="flex flex-col gap-5">
              <h2 className="display text-4xl leading-[1.1] sm:text-5xl">Every number comes with a receipt you can check.</h2>
              <p className="max-w-lg text-[17px] leading-relaxed text-muted-foreground">
                Tap any figure to see the exact CoinMarketCap call and field it came from, when CMC updated it, when PULSE fetched it, what it cost, and a SHA-256
                fingerprint of the response. PULSE serves that exact response too, so you can recompute the hash yourself.
              </p>
              <pre className="overflow-x-auto rounded-[var(--radius-chip)] border bg-background p-4 font-mono text-[12.5px] leading-relaxed">
                {`curl -s "${process.env.SITE_URL ?? "https://pulse.zen-web.workers.dev"}/api/evidence?endpoint=…&hash=…" \\\n  | jq .matches   # true when the hash is reproduced`}
              </pre>
            </div>
            <div className="overflow-hidden rounded-[var(--radius-panel)] border">
              <ReceiptDocument receipt={priceReceipt} display={formatMoney(featured.p.aggregate.averageTokenizedPrice, featured.p.currency)} animate={false} />
            </div>
          </div>
        </section>
      )}

      {/* Weekly rhythm */}
      <section className="mx-auto grid max-w-7xl gap-12 px-4 py-28 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)] lg:px-10">
        <div className="flex flex-col gap-4">
          <h2 className="display text-4xl leading-[1.1] sm:text-5xl">Your week, graded at the reopen.</h2>
          <p className="max-w-md text-[17px] leading-relaxed text-muted-foreground">
            Pulse shows what last weekend cost token buyers, lets you call Monday&apos;s open, and counts what waiting saved you. It rewards checking, never trading.
          </p>
          <Link href="/pulse" className="mt-2 self-start rounded-full bg-action px-5 py-2.5 text-sm font-medium text-action-foreground">
            Open Pulse
          </Link>
        </div>
        <Suspense fallback={<div className="h-48 animate-pulse rounded-[var(--radius-panel)] border bg-paper" />}>
          <WeekendTax />
        </Suspense>
      </section>

      {/* For agents */}
      <section className="night">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-2 lg:px-10">
          <div className="flex flex-col gap-4">
            <h2 className="display text-4xl leading-[1.1] sm:text-5xl">Agents trade at 3 AM. Give them the check.</h2>
            <p className="max-w-lg text-[17px] leading-relaxed text-night-muted">
              The same verdict, evidence and receipts as JSON, and as an MCP server with four tools: pre-trade check, market session, issuer door and reopen grade.
              The CMC key stays on the server.
            </p>
            <Link href="/developers" className="self-start rounded-full border border-night-line px-5 py-2.5 text-sm font-medium hover:border-night-text">
              Read the developer guide
            </Link>
          </div>
          <pre className="overflow-x-auto rounded-[var(--radius-panel)] border border-night-line bg-night-raised p-5 font-mono text-[12.5px] leading-relaxed text-night-text">
            {check
              ? JSON.stringify(
                  { verdict: check.verdict.code, reason: check.verdict.reason, token: check.token.symbol, premium: check.verdict.premium, session: check.session.state, receipts: 3 },
                  null,
                  2
                )
              : `claude mcp add pulse -- node mcp/server.mjs`}
          </pre>
        </div>
      </section>
    </>
  );
}
