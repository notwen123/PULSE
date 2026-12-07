import "server-only";
import { makeReceipt } from "@/lib/receipt";
import type { EvidenceReceipt } from "@/lib/types";
import { cmcGet } from "./cmc";

export const DEX_POOLS = "/v1/dex/token/pools";
/** ponytail: sums the 3 deepest pools on one chain as constant-product depth; concentrated-liquidity ranges can be deeper or thinner. */
const ROUTED_POOLS = 3;

// ponytail: CMC coin slug → DEX `platform` name for the chains tokenized stocks live on; add more as they appear.
const PLATFORM: Record<string, string> = { bnb: "bsc", ethereum: "ethereum", solana: "solana", arbitrum: "arbitrum", base: "base", polygon: "polygon" };

/** Live /v1/dex/token/pools item (captured 29 Nov 2026): strings for numbers, `exn` = venue, `v24` = 24h USD volume. */
interface CmcPool {
  v24?: string | number | null;
  liqUsd?: string | number | null;
  liquidity?: string | number | null;
  exn?: string;
  dexName?: string;
  addr?: string;
  pairAddress?: string;
}

export interface TokenDepth {
  /** USD liquidity of the deepest pools on the token's best chain, summed (what a router can reach). */
  liquidityUsd: number | null;
  pools: number;
  /** How many pools that sum covers. */
  poolsUsed: number;
  /** 24h USD volume of that deepest pool; 0 means its price hasn't been traded on for a day. */
  volume24hUsd: number | null;
  venue: string | null;
  platform: string | null;
  receipt: EvidenceReceipt | null;
}

const asNum = (v: unknown) => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/**
 * Exit depth for one token: CMC DEX pools on each of its deployments
 * (keyless /public-api when no key). One call per chain, cached 5 minutes.
 */
export async function tokenDepth(contracts: { platform: string; address: string }[]): Promise<TokenDepth> {
  const calls = contracts
    .filter((c) => PLATFORM[c.platform])
    .slice(0, 4)
    .map(async (c) => {
      const platform = PLATFORM[c.platform];
      const r = await cmcGet<CmcPool[] | { pools?: CmcPool[] }>(DEX_POOLS, { platform, address: c.address }, { revalidate: 300, keyless: true });
      const pools = Array.isArray(r.data) ? r.data : (r.data.pools ?? []);
      // Routers split an order across pools on the same chain, so depth = the deepest few pools together.
      const top = pools
        .map((p, i) => ({ p, i, liq: asNum(p.liqUsd ?? p.liquidity) }))
        .filter((x): x is { p: CmcPool; i: number; liq: number } => x.liq != null && x.liq > 0)
        .sort((a, b) => b.liq - a.liq)
        .slice(0, ROUTED_POOLS);
      return { platform, r, pools, top, liq: top.reduce((n, x) => n + x.liq, 0) };
    });

  const settled = (await Promise.allSettled(calls)).flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const best = settled.filter((s) => s.top.length).sort((a, b) => b.liq - a.liq)[0];
  const count = settled.reduce((n, s) => n + s.pools.length, 0);
  if (!best) return { liquidityUsd: null, pools: count, poolsUsed: 0, volume24hUsd: null, venue: null, platform: null, receipt: null };
  const deepest = best.top[0];
  return {
    liquidityUsd: best.liq,
    pools: count,
    poolsUsed: best.top.length,
    volume24hUsd: asNum(deepest.p.v24),
    venue: deepest.p.exn ?? deepest.p.dexName ?? null,
    platform: best.platform,
    receipt: makeReceipt(best.r.meta, {
      label: `Liquidity of the ${best.top.length} deepest DEX pools (USD)`,
      field: best.top.map((x) => `data[${x.i}].liqUsd`).join(" + "),
      value: best.liq,
    }),
  };
}
