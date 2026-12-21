import { promises as dnsPromises, setDefaultResultOrder, setServers } from "node:dns";
import mongoose from "mongoose";
import { getEnv } from "@/lib/env";
import { getLastMongoDnsMode, resolveMongoUri } from "@/lib/db-dns";

type MongooseCache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
declare global {
  var mongooseCache: MongooseCache | undefined;
  var __rcldMongoListenersAttached: boolean | undefined;
}

const cache = global.mongooseCache ?? { conn: null, promise: null };
global.mongooseCache = cache;

const isVercel = Boolean(process.env.VERCEL);

function attachConnectionListenersOnce() {
  if (global.__rcldMongoListenersAttached) return;
  global.__rcldMongoListenersAttached = true;
  mongoose.connection.on("disconnected", () => {
    cache.conn = null;
    cache.promise = null;
  });
  mongoose.connection.on("error", () => {
    cache.conn = null;
    cache.promise = null;
  });
}

function isTransientNetworkError(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code ?? "").toUpperCase();
  const message = String((error as { message?: unknown })?.message ?? "");
  const hay = `${code} ${message}`.toUpperCase();
  return [
    "ETIMEOUT",
    "ESERVFAIL",
    "ECONNREFUSED",
    "ECONNRESET",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "MONGOSERVERSELECTIONERROR",
    "SERVER SELECTION TIMED OUT",
    "QUERYTXT",
    "QUERYSRV",
  ].some((token) => hay.includes(token));
}

export type DbHealth = {
  ok: boolean;
  connectMs: number;
  pingMs: number;
  totalMs: number;
  readyState: number;
  region: string;
  dnsMode: "standard_uri" | "os_srv" | "public_dns_fallback" | "unknown";
  error?: string;
};

async function connectOnce(): Promise<typeof mongoose> {
  const env = getEnv();
  const dnsServers = env.MONGODB_DNS_SERVERS?.split(",").map((s) => s.trim()).filter(Boolean);

  if (process.env.NEXT_RUNTIME !== "edge") {
    try {
      setDefaultResultOrder("ipv4first");
    } catch {
      // ignore on older Node builds
    }
  }

  // Optional override for networks whose default DNS resolver refuses SRV queries.
  if (dnsServers?.length) {
    setServers(dnsServers);
    dnsPromises.setServers(dnsServers);
  }

  const resolved = await resolveMongoUri({
    uri: env.MONGODB_URI,
    standardUri: env.MONGODB_URI_STANDARD,
    dnsServers,
  });

  attachConnectionListenersOnce();

  return mongoose.connect(resolved.uri, {
    bufferCommands: false,
    family: 4,
    maxPoolSize: isVercel ? 10 : 15,
    minPoolSize: 0, // CRITICAL on Vercel: never stall cold starts opening idle pools
    serverSelectionTimeoutMS: 6000,
    connectTimeoutMS: 6000,
    socketTimeoutMS: 25000,
    heartbeatFrequencyMS: 10000,
    maxIdleTimeMS: isVercel ? 30000 : 60000,
    autoIndex: false, // Never block runtime/login requests with index builds
  });
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  // Self-heal stale/broken sockets (common between Vercel invocations).
  const readyState = mongoose.connection.readyState;
  if (cache.conn && readyState === 1) return cache.conn;
  if (readyState === 0 || readyState === 3) {
    cache.conn = null;
    cache.promise = null;
  }
  if (cache.conn && readyState !== 1) {
    cache.conn = null;
  }

  if (!cache.promise) {
    cache.promise = connectOnce();
  }

  try {
    cache.conn = await cache.promise;
    return cache.conn;
  } catch (error) {
    // Never poison future requests with a failed promise.
    cache.promise = null;
    cache.conn = null;
    // One clean retry for transient network/SRV selection hiccups.
    if (isTransientNetworkError(error)) {
      try {
        cache.promise = connectOnce();
        cache.conn = await cache.promise;
        return cache.conn;
      } catch (retryError) {
        cache.promise = null;
        cache.conn = null;
        throw retryError;
      }
    }
    throw error;
  }
}

export async function getDbHealth(): Promise<DbHealth> {
  const started = Date.now();
  let connectMs = 0;
  let pingMs = 0;
  try {
    const connectStart = Date.now();
    const conn = await connectToDatabase();
    connectMs = Date.now() - connectStart;
    const pingStart = Date.now();
    await conn.connection.db?.admin().ping();
    pingMs = Date.now() - pingStart;
    return {
      ok: true,
      connectMs,
      pingMs,
      totalMs: Date.now() - started,
      readyState: conn.connection.readyState,
      region: process.env.VERCEL_REGION || "local",
      dnsMode: getLastMongoDnsMode() ?? "unknown",
    };
  } catch (error) {
    return {
      ok: false,
      connectMs,
      pingMs,
      totalMs: Date.now() - started,
      readyState: mongoose.connection.readyState,
      region: process.env.VERCEL_REGION || "local",
      dnsMode: getLastMongoDnsMode() ?? "unknown",
      error: error instanceof Error ? error.name : "DB_ERROR",
    };
  }
}
