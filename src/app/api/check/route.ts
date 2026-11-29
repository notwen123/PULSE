import { NextResponse, type NextRequest } from "next/server";
import { checkTrade } from "@/lib/api/check";
import { badRequest, jsonError, parseRwaIds } from "@/lib/api/http";
import { REGION_LABEL, type Region } from "@/lib/doors";

/**
 * GET /api/check?rwa_id=14&side=buy&size=1000[&crypto_id=37004][&region=SG]
 * AfterBell pre-trade check: verdict + the evidence rows and receipts behind it.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ids = parseRwaIds(sp.get("rwa_id"), 1);
  if (!ids) return badRequest("rwa_id must be a single positive integer");
  const side = sp.get("side") ?? "buy";
  if (side !== "buy" && side !== "sell") return badRequest("side must be buy or sell");
  const size = Number(sp.get("size") ?? 1000);
  if (!Number.isFinite(size) || size <= 0 || size > 10_000_000) return badRequest("size must be a USD amount between 0 and 10,000,000");
  const rawCrypto = sp.get("crypto_id");
  const cryptoId = rawCrypto ? Number(rawCrypto) : undefined;
  if (rawCrypto && !Number.isInteger(cryptoId)) return badRequest("crypto_id must be an integer");
  const region = sp.get("region")?.toUpperCase();
  if (region && !(region in REGION_LABEL)) return badRequest(`region must be one of ${Object.keys(REGION_LABEL).join(", ")}`);
  try {
    return NextResponse.json(await checkTrade({ rwaId: ids[0], cryptoId, side, sizeUsd: size, region: region as Region | undefined }));
  } catch (err) {
    return jsonError(err);
  }
}
