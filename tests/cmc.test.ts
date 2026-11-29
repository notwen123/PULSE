import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { cmcGet, CmcError } = await import("@/lib/api/cmc");
const { parseRwaIds } = await import("@/lib/api/http");

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

describe("cmcGet", () => {
  beforeEach(() => {
    process.env.CMC_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.CMC_API_KEY;
  });

  it("dates the receipt from the response Date header, not the cache read", async () => {
    const date = "Wed, 30 Sep 2026 19:14:39 GMT";
    vi.stubGlobal("fetch", vi.fn(async () => json({ data: { x: 1 }, status: { error_code: 0, credit_count: 1 } }, { headers: { date } })));
    const r = await cmcGet<{ x: number }>("/v1/test", {}, { revalidate: 60 });
    expect(r.meta.retrievedAt).toBe(new Date(date).toISOString());
    expect(r.meta.creditCount).toBe(1);
  });

  it("retries a status.error_code rate limit once, then throws rate_limited", async () => {
    const fetch = vi.fn(async () => json({ data: null, status: { error_code: 1008, error_message: "minute limit" } }));
    vi.stubGlobal("fetch", fetch);
    const err = await cmcGet("/v1/test", {}, { revalidate: 60 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CmcError);
    expect((err as InstanceType<typeof CmcError>).kind).toBe("rate_limited");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry an invalid key", async () => {
    const fetch = vi.fn(async () => json({ status: { error_code: 1001 } }, { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    const err = await cmcGet("/v1/test", {}, { revalidate: 60 }).catch((e: unknown) => e);
    expect((err as InstanceType<typeof CmcError>).kind).toBe("invalid_key");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("uses the keyless /public-api prefix only when allowed and no key is set", async () => {
    delete process.env.CMC_API_KEY;
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => json({ data: {}, status: { error_code: 0 } }));
    vi.stubGlobal("fetch", fetch);
    await cmcGet("/v3/fear-and-greed/latest", {}, { revalidate: 60, keyless: true });
    expect(String(fetch.mock.calls[0][0])).toContain("/public-api/v3/fear-and-greed/latest");
    await expect(cmcGet("/v5/real-world-assets/map", {}, { revalidate: 60 })).rejects.toMatchObject({ kind: "missing_key" });
  });
});

describe("parseRwaIds", () => {
  it("sorts and dedupes so permutations share one cache key", () => {
    expect(parseRwaIds("14,2,14,9")).toEqual([2, 9, 14]);
  });
  it("rejects junk and enforces the max", () => {
    expect(parseRwaIds("1,a")).toBeNull();
    expect(parseRwaIds("0")).toBeNull();
    expect(parseRwaIds("1,2,3", 2)).toBeNull();
  });
});

describe("preferKeyless", () => {
  it("uses /public-api and never sends the key, even when one is set", async () => {
    process.env.CMC_API_KEY = "test-key";
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => json({ data: [], status: { error_code: 0 } }));
    vi.stubGlobal("fetch", fetch);
    await cmcGet("/v1/k-line/candles", { interval: "1h" }, { revalidate: 60, preferKeyless: true });
    expect(String(fetch.mock.calls[0][0])).toContain("/public-api/v1/k-line/candles");
    expect((fetch.mock.calls[0][1]?.headers as Record<string, string>)["X-CMC_PRO_API_KEY"]).toBeUndefined();
    vi.unstubAllGlobals();
    delete process.env.CMC_API_KEY;
  });
});
