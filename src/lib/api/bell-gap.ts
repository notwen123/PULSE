import "server-only";
import { barsFromKline, median, type Bar } from "@/lib/ledger";
import { etDay, sessionCloseUtc } from "@/lib/session";
import type { Passport, ResponseMeta } from "@/lib/types";
import { cmcGet } from "./cmc";
import { KLINE } from "./ledger";
import { getDailyBars, getHourlyBars } from "./reference";

const DEX_PLATFORM: Record<string, string> = { solana: "solana", ethereum: "ethereum", bnb: "bsc", base: "base", arbitrum: "arbitrum" };

export interface BellGap {
  builtAt?: string;
  fresh?: boolean;
  symbol: string;
  token: { symbol: string; issuer: string | null };
  /** Chart window: from the Friday open to the Monday close. */
  from: string;
  to: string;
  closedAt: string;
  reopenAt: string;
  lastClose: number;
  reopen: number;
  token_path: Bar[];
  share_path: Bar[];
  /** Median weekend token price vs the reopen, bps (+ = weekend buyers overpaid). */
  medianPremiumBps: number;
  /** Friday's close vs the reopen, bps. */
  lastCloseErrorBps: number;
  evidence: ResponseMeta;
}

/**
 * The most recent completed weekend for one asset's largest DEX-traded token:
 * the token's hourly path (CMC DEX candles) against the share's (outside CMC).
 */
export async function getBellGap(p: Passport): Promise<BellGap | null> {
  const token = [...p.tokens]
    .filter((t) => t.price != null && t.contracts.some((c) => DEX_PLATFORM[c.platform]))
    .sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))[0];
  if (!token) return null;
  const c = token.contracts.find((x) => x.platform === "solana") ?? token.contracts.find((x) => DEX_PLATFORM[x.platform])!;
  const [k, daily, hourly] = await Promise.all([
    cmcGet<unknown>(KLINE, { platform: DEX_PLATFORM[c.platform], address: c.address, interval: "1h" }, { revalidate: 21_600, keyless: true }).catch(() => null),
    getDailyBars(p.profile.symbol, "1mo"),
    getHourlyBars(p.profile.symbol),
  ]);
  if (!k || daily.length < 2) return null;
  const bars = barsFromKline(k.data, 3_600_000);
  const now = Date.now();

  for (let i = daily.length - 1; i > 0; i--) {
    const prev = daily[i - 1];
    const next = daily[i];
    const closedAt = sessionCloseUtc(etDay(new Date(prev.at))).toISOString();
    if (Date.parse(next.at) - Date.parse(closedAt) < 30 * 3_600_000 || Date.parse(next.at) > now) continue;
    const inside = bars.filter((b) => b.at > closedAt && b.at < next.at).map((b) => b.close);
    if (inside.length < 6) continue;
    const from = prev.at;
    const to = sessionCloseUtc(etDay(new Date(next.at))).toISOString();
    return {
      symbol: p.profile.symbol,
      token: { symbol: token.symbol ?? `#${token.cryptoId}`, issuer: token.issuer?.name ?? null },
      from,
      to,
      closedAt,
      reopenAt: next.at,
      lastClose: prev.close,
      reopen: next.open,
      token_path: bars.filter((b) => b.at >= from && b.at <= to),
      share_path: hourly.filter((b) => b.at >= from && b.at <= to),
      medianPremiumBps: Math.round((median(inside)! / next.open - 1) * 10_000),
      lastCloseErrorBps: Math.round((prev.close / next.open - 1) * 10_000),
      evidence: k.meta,
    };
  }
  return null;
}
