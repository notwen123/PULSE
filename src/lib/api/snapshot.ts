import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { isFresh } from "@/lib/freshness";

/**
 * Precomputed results ("snapshots") in Workers KV. A scheduled job builds them
 * after each US open; requests only read them. Readers always get the last
 * good snapshot with its build time, so nothing waits on a cold rebuild and
 * an upstream outage degrades to "older data, labelled", never to an error.
 */

interface Kv {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

export interface Snapshot<T> {
  data: T;
  builtAt: string;
  fresh: boolean;
}

const PREFIX = "snapshot:v1:";

function bindings(): { kv: Kv | null; waitUntil: (p: Promise<unknown>) => void } {
  try {
    const { env, ctx } = getCloudflareContext();
    return { kv: (env as unknown as { NEXT_INC_CACHE_KV?: Kv }).NEXT_INC_CACHE_KV ?? null, waitUntil: (p) => ctx.waitUntil(p) };
  } catch {
    // Local `next dev`/tests: no Workers context, so no snapshots; callers build live.
    return { kv: null, waitUntil: (p) => void p.catch(() => undefined) };
  }
}

export async function readSnapshot<T>(key: string): Promise<Snapshot<T> | null> {
  const { kv } = bindings();
  const raw = await kv?.get(PREFIX + key).catch(() => null);
  if (!raw) return null;
  const s = JSON.parse(raw) as { data: T; builtAt: string };
  return { ...s, fresh: isFresh(s.builtAt) };
}

/** Build now and store. Used by the scheduled refresh. Never stores an empty result. */
export async function rebuildSnapshot<T>(key: string, build: () => Promise<T | null>): Promise<Snapshot<T> | null> {
  const data = await build();
  if (data == null) return null;
  const s = { data, builtAt: new Date().toISOString() };
  await bindings().kv?.put(PREFIX + key, JSON.stringify(s));
  return { ...s, fresh: true };
}

/**
 * Serve the stored snapshot. If there is none, build it now (first run only).
 * If it missed its freshness target (the scheduled run failed), serve it
 * anyway and rebuild in the background so the next reader gets fresh data.
 */
export async function serveSnapshot<T>(key: string, build: () => Promise<T | null>): Promise<Snapshot<T> | null> {
  const s = await readSnapshot<T>(key);
  if (!s) return rebuildSnapshot(key, build);
  if (!s.fresh) bindings().waitUntil(rebuildSnapshot(key, build).catch((e) => console.warn(`[snapshot] ${key} rebuild failed`, e)));
  return s;
}
