import Link from "next/link";
import { getLedgerBasket } from "@/lib/api/ledger";

/** "Weekend Tax": the three tokens furthest from the Monday reopen last weekend. Server component. */
export async function WeekendTax() {
  const basket = await getLedgerBasket().catch(() => null);
  if (!basket?.live) return <p className="surface p-6 text-sm text-muted-foreground">The Weekend Tax needs live CMC history (CMC_API_KEY).</p>;

  const latest = basket.assets
    .flatMap((a) => a.tokens.map((t) => ({ a, t, w: t.windows.filter((w) => w.kind === "weekend").at(-1) })))
    .filter((x) => x.w);
  const week = latest.map((x) => x.w!.reopenAt).sort().at(-1);
  const top = latest
    .filter((x) => x.w!.reopenAt === week)
    .sort((x, y) => Math.abs(y.w!.medianPremiumBps) - Math.abs(x.w!.medianPremiumBps))
    .slice(0, 3);
  if (!top.length) return <p className="surface p-6 text-sm text-muted-foreground">No graded weekend yet.</p>;

  return (
    <div className="surface flex flex-col gap-4 p-6 sm:p-8">
      <p className="text-lg font-semibold">Weekend Tax · reopen {week?.slice(0, 10)}</p>
      <ol className="flex flex-col gap-2">
        {top.map(({ a, t, w }) => (
          <li key={t.cryptoId} className="flex items-baseline justify-between gap-4 border-b pb-2 text-sm last:border-b-0">
            <Link href={`/passport/${a.rwaId}`} className="font-medium hover:underline">
              {t.symbol} <span className="text-muted-foreground">· {t.issuer ?? a.symbol}</span>
            </Link>
            <span className={`font-mono tabular ${w!.medianPremiumBps > 0 ? "text-down" : "text-up"}`}>
              {w!.medianPremiumBps > 0 ? "+" : ""}
              {w!.medianPremiumBps} bps vs reopen
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Median weekend token price (CMC) vs the Monday open of the share (outside CMC). Positive = weekend buyers overpaid. <Link href="/ledger" className="underline">Full ledger</Link>
      </p>
    </div>
  );
}
