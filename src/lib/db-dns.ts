import { promises as dnsPromises } from "node:dns";
import { Resolver as PromisesResolver } from "node:dns/promises";

type DnsMode = "standard_uri" | "os_srv" | "public_dns_fallback";

type ResolvedMongo = {
  uri: string;
  mode: DnsMode;
  resolvedAt: number;
};

type DnsCache = {
  resolved?: ResolvedMongo;
};

declare global {
  var __rcldMongoDnsCache: DnsCache | undefined;
}

const cache = globalThis.__rcldMongoDnsCache ?? {};
globalThis.__rcldMongoDnsCache = cache;

const SRV_TIMEOUT_MS = 3000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const PUBLIC_DNS = ["1.1.1.1", "8.8.8.8", "8.8.4.4"] as const;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}_TIMEOUT`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function isSrvFailure(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code ?? "").toUpperCase();
  const message = String((error as { message?: unknown })?.message ?? "").toUpperCase();
  return ["ETIMEOUT", "ESERVFAIL", "ECONNREFUSED", "ENOTFOUND", "ENODATA"].some(
    (token) => code.includes(token) || message.includes(token),
  );
}

function parseSrvUri(uri: string): { user: string; pass: string; host: string; db: string; query: string } {
  const match = uri.match(/^mongodb\+srv:\/\/([^@]+)@([^/?]+)(?:\/([^?]*))?(?:\?(.*))?$/);
  if (!match) throw new Error("Invalid mongodb+srv URI");
  const auth = match[1] ?? "";
  const sep = auth.indexOf(":");
  const user = sep >= 0 ? auth.slice(0, sep) : auth;
  const pass = sep >= 0 ? auth.slice(sep + 1) : "";
  return {
    user,
    pass,
    host: match[2] ?? "",
    db: match[3] ?? "",
    query: match[4] ?? "",
  };
}

function toSeedlistUri(
  uri: string,
  records: Array<{ name: string; port: number }>,
  txt: string[][],
): string {
  const parsed = parseSrvUri(uri);
  const hosts = records
    .map((r) => `${r.name}:${r.port || 27017}`)
    .filter(Boolean)
    .sort()
    .join(",");
  if (!hosts) throw new Error("SRV resolution returned no hosts");

  const params = new URLSearchParams(parsed.query);
  // Atlas SRV TXT carries authSource/replicaSet; preserve them.
  const txtJoined = txt.flat().join("&");
  if (txtJoined) {
    for (const part of txtJoined.split("&")) {
      const [k, v] = part.split("=");
      if (k && v && !params.has(k)) params.set(k, v);
    }
  }
  if (!params.has("tls")) params.set("tls", "true");
  if (!params.has("authSource")) params.set("authSource", "admin");
  const auth = parsed.pass
    ? `${encodeURIComponent(parsed.user)}:${encodeURIComponent(parsed.pass)}@`
    : `${encodeURIComponent(parsed.user)}@`;
  const db = parsed.db ? `/${parsed.db}` : "/";
  const qs = params.toString();
  return `mongodb://${auth}${hosts}${db}${qs ? `?${qs}` : ""}`;
}

async function resolveWithResolver(uri: string, usePublic: boolean): Promise<{ uri: string; mode: DnsMode }> {
  const parsed = parseSrvUri(uri);
  const srvName = `_mongodb._tcp.${parsed.host}`;
  if (usePublic) {
    const resolver = new PromisesResolver();
    resolver.setServers([...PUBLIC_DNS]);
    const records = await withTimeout(resolver.resolveSrv(srvName), SRV_TIMEOUT_MS, "SRV_LOOKUP");
    const txt = await withTimeout(resolver.resolveTxt(parsed.host), SRV_TIMEOUT_MS, "TXT_LOOKUP").catch(() => [] as string[][]);
    return { uri: toSeedlistUri(uri, records as Array<{ name: string; port: number }>, txt as string[][]), mode: "public_dns_fallback" };
  }

  const records = await withTimeout(dnsPromises.resolveSrv(srvName), SRV_TIMEOUT_MS, "SRV_LOOKUP");
  const txt = await withTimeout(dnsPromises.resolveTxt(parsed.host), SRV_TIMEOUT_MS, "TXT_LOOKUP").catch(() => [] as string[][]);
  return { uri: toSeedlistUri(uri, records as Array<{ name: string; port: number }>, txt as string[][]), mode: "os_srv" };
}

export async function resolveMongoUri(input: {
  uri: string;
  standardUri?: string;
  dnsServers?: string[];
}): Promise<ResolvedMongo> {
  const standard = input.standardUri?.trim();
  if (standard) {
    return { uri: standard, mode: "standard_uri", resolvedAt: Date.now() };
  }

  const uri = input.uri.trim();
  if (!uri.startsWith("mongodb+srv://")) {
    return { uri, mode: "standard_uri", resolvedAt: Date.now() };
  }

  const now = Date.now();
  if (cache.resolved && now - cache.resolved.resolvedAt < CACHE_TTL_MS) {
    return cache.resolved;
  }

  // Custom DNS servers explicitly configured (existing behavior) take precedence.
  if (input.dnsServers?.length) {
    const resolved: ResolvedMongo = { uri, mode: "os_srv", resolvedAt: now };
    cache.resolved = resolved;
    return resolved;
  }

  try {
    const result = await resolveWithResolver(uri, false);
    const resolved: ResolvedMongo = { ...result, resolvedAt: now };
    cache.resolved = resolved;
    return resolved;
  } catch (error) {
    if (!isSrvFailure(error)) throw error;
    // Fallback to public DNS resolvers for flaky local/ISP DNS.
    const result = await resolveWithResolver(uri, true);
    const resolved: ResolvedMongo = { ...result, resolvedAt: now };
    cache.resolved = resolved;
    return resolved;
  }
}

export function getLastMongoDnsMode(): DnsMode | null {
  return cache.resolved?.mode ?? null;
}

export function clearMongoDnsCache(): void {
  cache.resolved = undefined;
}
