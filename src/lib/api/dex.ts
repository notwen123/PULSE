import "server-only";
import { makeReceipt } from "@/lib/receipt";
import type { EvidenceReceipt } from "@/lib/types";
import { cmcGet } from "./cmc";

export const DEX_POOLS = "/v1/dex/token/pools";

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
  /** Deepest pool's USD liquidity across every chain the token is on. */
  liquidityUsd: number | null;
  pools: number;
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
      const r = await cmcGet<CmcPool[] | { pools?: CmcPool[] }>(DEX_POOLS, { platform, address: c.address }, { revalidate: 300, preferKeyless: true });
      const pools = Array.isArray(r.data) ? r.data : (r.data.pools ?? []);
      const best = pools
        .map((p, i) => ({ p, i, liq: asNum(p.liqUsd ?? p.liquidity) }))
        .filter((x) => x.liq != null)
        .sort((a, b) => b.liq! - a.liq!)[0];
      return { platform, r, pools, best };
    });

  const settled = (await Promise.allSettled(calls)).flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const top = settled.filter((s) => s.best).sort((a, b) => b.best!.liq! - a.best!.liq!)[0];
  const count = settled.reduce((n, s) => n + s.pools.length, 0);
  if (!top?.best) return { liquidityUsd: null, pools: count, volume24hUsd: null, venue: null, platform: null, receipt: null };
  return {
    liquidityUsd: top.best.liq,
    pools: count,
    volume24hUsd: asNum(top.best.p.v24),
    venue: top.best.p.exn ?? top.best.p.dexName ?? null,
    platform: top.platform,
    receipt: makeReceipt(top.r.meta, {
      label: "Deepest DEX pool liquidity (USD)",
      field: `data[${top.best.i}].liqUsd`,
      value: top.best.liq,
    }),
  };
}
