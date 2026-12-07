import "server-only";
import { gradeWindows, median, summarize, type Bar, type GradedWindow, type LedgerStats } from "@/lib/ledger";
import type { ResponseMeta } from "@/lib/types";
import { barsFromKline } from "@/lib/ledger";
import { CmcError, cmcGet, hasCmcKey } from "./cmc";
import { getDailyBars } from "./reference";
import { unstable_cache } from "next/cache";
import { serveSnapshot } from "./snapshot";
import { getPassport, listRwas, tokensFor } from "./rwa";
import type { TokenRepresentation } from "@/lib/types";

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
  const r = await cmcGet<unknown>(KLINE, { platform: DEX_PLATFORM[c.platform], address: c.address, interval: "4h" }, { revalidate: 0, keyless: true });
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
    { revalidate: 0 }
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

type Mode = "ohlcv" | "kline";

/** One probe per request: does this key's plan include OHLCV history? If not, every token uses DEX candles. */
async function historyMode(probe: TokenRepresentation | undefined): Promise<Mode> {
  if (!probe || !hasCmcKey()) return "kline";
  try {
    await tokenHistory(probe.cryptoId);
    return "ohlcv";
  } catch (e) {
    if (e instanceof CmcError && (e.kind === "forbidden" || e.kind === "missing_key")) return "kline";
    throw e;
  }
}

async function history(t: TokenRepresentation, mode: Mode) {
  if (mode === "ohlcv") return tokenHistory(t.cryptoId);
  const k = await klineHistory(t.contracts);
  if (!k) throw new CmcError("not_found", "No DEX deployment to read candles from", KLINE);
  return k;
}

async function gradeAsset(rwaId: number, symbol: string, name: string, tokens: TokenRepresentation[], maxTokens: number, mode: Mode): Promise<AssetLedger> {
  const sessions = (await getDailyBars(symbol, "6mo", 0)).filter((b) => Date.parse(b.at) > Date.now() - (DAYS + 5) * 86_400_000);
  const top = tokens.filter((t) => t.price != null).sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0)).slice(0, maxTokens);
  const graded = await Promise.allSettled(
    top.map(async (t) => {
      const h = await history(t, mode);
      const { windows, unit } = gradeWindows(h.bars, sessions);
      return { cryptoId: t.cryptoId, symbol: t.symbol, issuer: t.issuer?.name ?? null, stats: summarize(windows, unit), windows, evidence: h.meta } satisfies TokenLedger;
    })
  );
  return {
    rwaId,
    symbol,
    name,
    tokens: graded.flatMap((g) => (g.status === "fulfilled" && g.value.stats.windows > 0 ? [g.value] : [])),
    sessions: sessions.length,
  };
}

/**
 * Reopen Ledger for one asset's most valuable priced tokens, cached a day.
 * History calls skip the per-fetch data cache: on Workers' free plan every
 * cache read/write is a subrequest too (50 per invocation), so the graded
 * result is the only thing cached.
 */
export const getAssetLedger = unstable_cache(buildAssetLedger, ["asset-ledger-v1"], { revalidate: 86_400 });

async function buildAssetLedger(rwaId: number, maxTokens = 4): Promise<AssetLedger> {
  const p = await getPassport(rwaId, "usd");
  const mode = await historyMode(p.tokens.find((t) => t.price != null));
  return gradeAsset(p.profile.rwaId, p.profile.symbol, p.profile.name, p.tokens, maxTokens, mode);
}

export interface LedgerBasket {
  /** When the served snapshot was built, and whether it met its freshness target (set when served). */
  builtAt?: string;
  fresh?: boolean;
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

/**
 * The headline basket: top-ranked stock RWAs, plus Tesla (the hero check's asset, so its
 * own history can calibrate its band). About 25 upstream calls
 * (Workers allow 50 per invocation) and ~80 CMC credits, so it is built by the
 * scheduled refresh after each US open and served as a snapshot.
 */
export const LEDGER_SNAPSHOT = "ledger-basket";
const ALWAYS_GRADED = [14];
export async function getLedgerBasket(): Promise<LedgerBasket & { builtAt: string; fresh: boolean }> {
  const s = await serveSnapshot(LEDGER_SNAPSHOT, () => buildLedgerBasket());
  if (!s) throw new CmcError("unavailable", "Ledger snapshot unavailable", KLINE);
  return { ...s.data, builtAt: s.builtAt, fresh: s.fresh };
}

export async function buildLedgerBasket(size = 6): Promise<LedgerBasket> {
  const empty = { tokens: 0, weekendWindows: 0, weekendPremiumBps: null, weekendAbsErrorBps: null, beatCloseRate: null };
  if (!hasCmcKey()) return { live: false, assets: [], headline: empty, byIssuer: [], generatedAt: new Date().toISOString() };
  const list = await listRwas({ currency: "usd", assetType: "stock", limit: size });
  const ids = [...new Set([...list.rows.map((r) => r.rwaId), ...ALWAYS_GRADED])];
  const byId = await tokensFor(ids);
  const mode = await historyMode([...byId.values()].flatMap((a) => a.tokens).find((t) => t.price != null));
  const assets = (
    await Promise.allSettled(
      ids.flatMap((id) => {
        const a = byId.get(id);
        return a ? [gradeAsset(id, a.symbol, a.name, a.tokens, 2, mode)] : [];
      })
    )
  ).flatMap((a) => (a.status === "fulfilled" && a.value.tokens.length ? [a.value] : []));
  // A rate-limited, half-built basket must not be cached for six hours: fail so the next visit retries.
  if (assets.length < Math.ceil(ids.length / 2)) throw new CmcError("unavailable", `Only ${assets.length} of ${ids.length} assets graded`, KLINE);

  const tokens = assets.flatMap((a) => a.tokens);
  const weekend = tokens.flatMap((t) => t.windows).filter((w) => w.kind === "weekend");
  const issuers = new Map<string, number[]>();
  for (const t of tokens) {
    const k = t.issuer ?? "Unknown issuer";
    issuers.set(k, [...(issuers.get(k) ?? []), ...t.windows.filter((w) => w.kind === "weekend").map((w) => Math.abs(w.medianPremiumBps))]);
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
