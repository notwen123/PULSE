import { NextResponse, type NextRequest } from "next/server";
import { cmcGet } from "@/lib/api/cmc";
import { badRequest, jsonError } from "@/lib/api/http";
import { ENDPOINTS_USED } from "@/lib/endpoints";
import { canonicalJson, responseHash } from "@/lib/receipt";
import { findEvidence } from "@/lib/api/snapshot";

const KEYLESS = new Set(["/v3/fear-and-greed/latest", "/v1/altcoin-season-index/latest", "/v1/dex/token/pools", "/v1/k-line/candles"]);
const ALLOWED = new Set<string>(ENDPOINTS_USED.map((e) => e.path));
const NO_PARAMS = new Set(["/v3/fear-and-greed/latest", "/v1/altcoin-season-index/latest", "/v1/global-metrics/quotes/latest"]);

/**
 * GET /api/evidence?endpoint=/v5/real-world-assets/quotes/latest&params=rwa_id%3D14%26convert%3DUSD&hash=…
 *
 * Returns the exact CMC envelope behind a receipt so anyone can recompute its
 * fingerprint: sha256(canonicalJson(response)), keys sorted recursively.
 * Served from the same Next data-cache entry the page used. Once that entry
 * refreshes, CMC's newer response has a new hash, and `matches` says so.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const endpoint = sp.get("endpoint") ?? "";
  const rawParams = sp.get("params") ?? "";
  if (!ALLOWED.has(endpoint)) return badRequest("endpoint must be one PULSE uses (see /developers)");
  if (rawParams.length > 512) return badRequest("params too long");
  if (!rawParams && !NO_PARAMS.has(endpoint)) return badRequest("params is required for this endpoint: the URL-encoded query string of the original call");
  const params = Object.fromEntries(new URLSearchParams(rawParams));
  const expected = sp.get("hash");
  // The exact response a receipt was cut from, kept by hash when it was served.
  const stored = expected ? await findEvidence(expected) : null;
  if (stored) {
    return NextResponse.json({
      endpoint,
      params,
      servedFrom: "evidence store (the response this receipt was cut from)",
      responseHash: responseHash(stored),
      matches: responseHash(stored) === expected,
      howToVerify: "sha256 of the canonical JSON of `response` (object keys sorted recursively, undefined dropped). Byte length below.",
      canonicalBytes: Buffer.byteLength(canonicalJson(stored)),
      response: stored,
    });
  }
  try {
    // A long revalidate makes this read the existing cache entry rather than force a refetch.
    const r = await cmcGet<unknown>(endpoint, params, { revalidate: 86_400, keyless: KEYLESS.has(endpoint) });
    return NextResponse.json({
      endpoint,
      params,
      retrievedAt: r.meta.retrievedAt,
      responseHash: r.meta.responseHash,
      matches: expected ? expected === r.meta.responseHash : null,
      howToVerify: "sha256 of the canonical JSON of `response` (object keys sorted recursively, undefined dropped). Byte length below.",
      canonicalBytes: Buffer.byteLength(canonicalJson(r.body)),
      response: r.body,
    });
  } catch (err) {
    return jsonError(err);
  }
}
