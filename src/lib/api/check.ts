import "server-only";
import { marketSession, type MarketSession } from "@/lib/session";
import type { EvidenceReceipt } from "@/lib/types";
import { access, doorFor, type Access, type Door, type Region } from "@/lib/doors";
import { CLOSED_BAND, OPEN_BAND, preTradeCheck, type CheckResult, type Side } from "@/lib/verdict";
import { calibratedBand } from "@/lib/ledger";
import { LEDGER_SNAPSHOT, type LedgerBasket } from "./ledger";
import { readSnapshot } from "./snapshot";
import { CmcError } from "./cmc";
import { tokenDepth } from "./dex";
import { getPassport } from "./rwa";

export interface PreTradeAnswer {
  rwaId: number;
  asset: string;
  /** Listed-share ticker used as the reference, when there was one. */
  shareSymbol: string | null;
  token: { cryptoId: number; symbol: string | null; issuer: string | null };
  side: Side;
  sizeUsd: number;
  session: MarketSession;
  verdict: CheckResult;
  /** Issuer door (mint/redeem, legal form), sourced and dated. Null when the issuer isn't in the registry. */
  door: (Omit<Door, "match"> & { access: Access | null }) | null;
  receipts: { tokenPrice: EvidenceReceipt | null; reference: EvidenceReceipt | null; depth: EvidenceReceipt | null };
  generatedAt: string;
}

/** AfterBell: one token, one size, right now. Token defaults to the deepest-priced representation. */
export async function checkTrade(opts: { rwaId: number; cryptoId?: number; side: Side; sizeUsd: number; region?: Region; now?: Date }): Promise<PreTradeAnswer> {
  const p = await getPassport(opts.rwaId, "usd");
  const priced = p.tokens.filter((t) => t.price != null);
  const token = opts.cryptoId
    ? p.tokens.find((t) => t.cryptoId === opts.cryptoId)
    : [...priced].sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))[0];
  if (!token) throw new CmcError("not_found", "crypto_id is not a tracked token of this RWA", "/v5/real-world-assets/quotes/latest");

  const session = marketSession(opts.now);
  // While the market is shut, calibrate the fair band from how far closed-market prices actually missed the next open.
  const kind = session.state === "weekend" || session.state === "holiday" ? "weekend" : "overnight";
  const [depth, ledger] = await Promise.all([
    tokenDepth(token.contracts).catch(() => null),
    session.open ? Promise.resolve(null) : readSnapshot<LedgerBasket>(LEDGER_SNAPSHOT).catch(() => null),
  ]);
  // The asset's own closures when there are enough of them, else the whole basket. Floor: the open-market band.
  const misses = (as: LedgerBasket["assets"]) => as.flatMap((a) => a.tokens.flatMap((t) => t.windows.filter((w) => w.kind === kind).map((w) => w.medianPremiumBps)));
  const own = ledger ? misses(ledger.data.assets.filter((a) => a.rwaId === opts.rwaId)) : [];
  const ownEnough = own.length >= 12;
  const calib = ledger ? calibratedBand(ownEnough ? own : misses(ledger.data.assets), OPEN_BAND, 0.8, ownEnough ? 12 : 20) : null;
  const verdict = preTradeCheck({
    token: { cryptoId: token.cryptoId, symbol: token.symbol, issuer: token.issuer?.name ?? null, price: token.price, liquidityUsd: depth?.liquidityUsd },
    // ponytail: sibling depth unknown (one DEX call per chain per token); a sibling switch assumes it can absorb the order.
    siblings: p.tokens.map((t) => ({ cryptoId: t.cryptoId, symbol: t.symbol, issuer: t.issuer?.name ?? null, price: t.price })),
    reference: p.reference?.regular != null ? { regular: p.reference.regular, extended: p.reference.extended } : null,
    session,
    side: opts.side,
    sizeUsd: opts.sizeUsd,
    volBand: calib ? calib.band - CLOSED_BAND : undefined,
  });
  if (calib) {
    const at = verdict.rows.findIndex((r) => r.label.startsWith("Premium vs share"));
    verdict.rows.splice(at + 1, 0, {
      label: "Closed-market band",
      value: `±${(calib.band * 100).toFixed(1)}%: covered ${Math.round(calib.covered * 100)}% of ${calib.windows} graded ${kind === "weekend" ? "weekend and holiday" : "overnight"} windows ${ownEnough ? `of ${p.profile.symbol} tokens` : "across the ledger basket"} (Reopen Ledger)`,
    });
  }
  if (depth?.liquidityUsd != null) {
    verdict.rows.push({
      label: "Deepest pools",
      value: `${depth.poolsUsed} on ${depth.platform ? depth.platform[0].toUpperCase() + depth.platform.slice(1) : "chain n/a"}, led by ${depth.venue ?? "a DEX"} ($${Math.round(depth.liquidityUsd).toLocaleString("en-US")} combined, ${depth.pools} pools seen)`,
    });
    if (depth.volume24hUsd != null) {
      verdict.rows.push({
        label: "Pool 24h volume",
        value: depth.volume24hUsd > 0 ? `$${Math.round(depth.volume24hUsd).toLocaleString("en-US")}` : "$0: no trades in 24h, the pool price may be stale",
      });
    }
  }

  const d = doorFor(token.issuer?.name);
  const door = d ? { ...d, match: undefined, access: opts.region ? access(d, opts.region) : null } : null;
  if (door) verdict.rows.push({ label: "Issuer door", value: `${door.issuer}: ${door.sec}, ${door.shareholderRights ? "shareholder rights" : "no shareholder rights"}` });

  return {
    rwaId: p.profile.rwaId,
    door,
    asset: `${p.profile.name} (${p.profile.symbol})`,
    shareSymbol: p.reference?.symbol ?? null,
    token: { cryptoId: token.cryptoId, symbol: token.symbol, issuer: token.issuer?.name ?? null },
    side: opts.side,
    sizeUsd: opts.sizeUsd,
    session,
    verdict,
    // The verdict compares against the extended-hours print while the market is closed; its receipt must match.
    receipts: {
      tokenPrice: token.priceReceipt,
      reference: (!session.open && p.reference?.extendedReceipt) || p.reference?.receipt || null,
      depth: depth?.receipt ?? null,
    },
    generatedAt: new Date().toISOString(),
  };
}
