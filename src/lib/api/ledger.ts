import "server-only";
import { gradeWindows, median, summarize, type Bar, type GradedWindow, type LedgerStats } from "@/lib/ledger";
import type { ResponseMeta } from "@/lib/types";
import { barsFromKline } from "@/lib/ledger";
import { CmcError, cmcGet, hasCmcKey } from "./cmc";
import { getDailyBars } from "./reference";
import { getPassport, listRwas } from "./rwa";

export const OHLCV = "/v2/cryptocurrency/ohlcv/historical";
export const KLINE = "/v1/k-line/candles";
const DEX_PLATFORM: Record<string, string> = { solana: "solana", ethereum: "ethereum", bnb: "bsc", base: "base", arbitrum: "arbitrum" };

/**
 * Fallback when the key's plan doesn't include OHLCV history: CMC's keyless DEX
 * candles for one of the token's deployments (4h, ~83 days in 500 candles).
 */
async function klineHistory(contracts: { platform: string; address: string }[]): Promise<{ bars: Bar[]; meta: ResponseMeta } | null> {
  const order = ["solana", "ethereum", "bnb", "base", "arbitrum"];
  const c = [...contracts].filter((x) => DEX_PLATFORM[x.platform]).sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform))[0];
  if (!c) return null;
  const r = await cmcGet<unknown>(KLINE, { platform: DEX_PLATFORM[c.platform], address: c.address, interval: "4h" }, { revalidate: 21_600, keyless: true });
  return { bars: barsFromKline(r.data, 4 * 3_600_000), meta: r.meta };
}
const DAYS = 90;

interface CmcOhlcvQuote {
  time_open?: string;
  time_close?: string;
  quote?: Record<string, { close?: number | null; timestamp?: string }>;
}
type CmcOhlcvData = { quotes?: CmcOhlcvQuote[] } | Record<string, { quotes?: CmcOhlcvQuote[] } | { quotes?: CmcOhlcvQuote[] }[]>;

/** Token close every 6h for the last 90 days (~360 points). Cached 6h. */
async function tokenHistory(cryptoId: number): Promise<{ bars: Bar[]; meta: ResponseMeta }> {
  const end = new Date();
  end.setUTCMinutes(0, 0, 0);
  const start = new Date(end.getTime() - DAYS * 86_400_000);
  const r = await cmcGet<CmcOhlcvData>(
    OHLCV,
    { id: String(cryptoId), time_period: "hourly", interval: "6h", time_start: start.toISOString(), time_end: end.toISOString(), convert: "USD" },
    { revalidate: 21_600 }
  );
  const d = r.data as Record<string, unknown>;
  const node = (Array.isArray(d.quotes) ? d : (d[String(cryptoId)] ?? Object.values(d)[0])) as { quotes?: CmcOhlcvQuote[] } | { quotes?: CmcOhlcvQuote[] }[];
  const quotes = (Array.isArray(node) ? node[0]?.quotes : node?.quotes) ?? [];
  const bars = quotes.flatMap((q) => {
    const c = q.quote?.USD?.close;
    const at = q.time_close ?? q.quote?.USD?.timestamp;
    return typeof c === "number" && Number.isFinite(c) && at ? [{ at: new Date(at).toISOString(), close: c }] : [];
  });
  return { bars, meta: r.meta };
}

export interface TokenLedger {
  cryptoId: number;
  symbol: string | null;
  issuer: string | null;
  stats: LedgerStats;
  /** Every graded closed window, oldest first. */
  windows: GradedWindow[];
  evidence: ResponseMeta;
}

export interface AssetLedger {
  rwaId: number;
  symbol: string;
  name: string;
  tokens: TokenLedger[];
  /** Number of daily share bars used as the reopen reference (outside CMC). */
  sessions: number;
}

/** Reopen Ledger for one asset's most valuable priced tokens. */
export async function getAssetLedger(rwaId: number, maxTokens = 4): Promise<AssetLedger> {
  const p = await getPassport(rwaId, "usd");
  const sessions = (await getDailyBars(p.profile.symbol, "6mo")).filter((b) => Date.parse(b.at) > Date.now() - (DAYS + 5) * 86_400_000);
  const top = p.tokens.filter((t) => t.price != null).sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0)).slice(0, maxTokens);
  const graded = await Promise.allSettled(
    top.map(async (t) => {
      const h = await tokenHistory(t.cryptoId).catch(async (e: unknown) => {
        if (e instanceof CmcError && (e.kind === "forbidden" || e.kind === "missing_key")) {
          const k = await klineHistory(t.contracts);
          if (k) return k;
        }
        throw e;
      });
      const { windows, unit } = gradeWindows(h.bars, sessions);
      return {
        cryptoId: t.cryptoId,
        symbol: t.symbol,
        issuer: t.issuer?.name ?? null,
        stats: summarize(windows, unit),
        windows,
        evidence: h.meta,
      } satisfies TokenLedger;
    })
  );
  return {
    rwaId: p.profile.rwaId,
    symbol: p.profile.symbol,
    name: p.profile.name,
    tokens: graded.flatMap((g) => (g.status === "fulfilled" && g.value.stats.windows > 0 ? [g.value] : [])),
    sessions: sessions.length,
  };
}

export interface LedgerBasket {
  live: boolean;
  assets: AssetLedger[];
  headline: {
    tokens: number;
    weekendWindows: number;
    /** Median, across weekend windows, of what off-hours buyers paid over the reopen (bps). */
    weekendPremiumBps: number | null;
    /** Median absolute miss vs the reopen on weekends (bps). */
    weekendAbsErrorBps: number | null;
    /** Share of weekend windows where the token predicted the reopen better than Friday's close. */
    beatCloseRate: number | null;
  };
  byIssuer: { issuer: string; windows: number; medianAbsErrorBps: number | null }[];
  generatedAt: string;
}

/** The headline basket: top-ranked stock RWAs. */
export async function getLedgerBasket(size = 6): Promise<LedgerBasket> {
  const empty = { tokens: 0, weekendWindows: 0, weekendPremiumBps: null, weekendAbsErrorBps: null, beatCloseRate: null };
  if (!hasCmcKey()) return { live: false, assets: [], headline: empty, byIssuer: [], generatedAt: new Date().toISOString() };
  const list = await listRwas({ currency: "usd", assetType: "stock", limit: size });
  const assets = (await Promise.allSettled(list.rows.map((r) => getAssetLedger(r.rwaId)))).flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));

  const tokens = assets.flatMap((a) => a.tokens);
  const weekend = tokens.flatMap((t) => t.windows).filter((w) => w.kind === "weekend");
  const issuers = new Map<string, number[]>();
  for (const t of tokens) {
    const k = t.issuer ?? "Unknown issuer";
    issuers.set(k, [...(issuers.get(k) ?? []), ...t.windows.map((w) => Math.abs(w.medianPremiumBps))]);
  }
  return {
    live: true,
    assets,
    headline: {
      tokens: tokens.length,
      weekendWindows: weekend.length,
      weekendPremiumBps: median(weekend.map((w) => w.medianPremiumBps)),
      weekendAbsErrorBps: median(weekend.map((w) => Math.abs(w.medianPremiumBps))),
      beatCloseRate: weekend.length ? weekend.filter((w) => w.tokenBeatClose).length / weekend.length : null,
    },
    byIssuer: [...issuers].map(([issuer, xs]) => ({ issuer, windows: xs.length, medianAbsErrorBps: median(xs) })).sort((a, b) => (a.medianAbsErrorBps ?? 1e9) - (b.medianAbsErrorBps ?? 1e9)),
    generatedAt: new Date().toISOString(),
  };
}
