import { promises as dnsPromises, setServers } from "node:dns";
import mongoose from "mongoose";
import { getEnv } from "@/lib/env";

type MongooseCache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
declare global { var mongooseCache: MongooseCache | undefined; }

const cache = global.mongooseCache ?? { conn: null, promise: null };
global.mongooseCache = cache;

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;

  if (!cache.promise) {
    const env = getEnv();
    const dnsServers = env.MONGODB_DNS_SERVERS
      ?.split(",")
      .map((server) => server.trim())
      .filter(Boolean);

    // Optional override for networks whose default DNS resolver refuses SRV queries.
    // Leave unset to use the hosting platform's normal DNS configuration.
    if (dnsServers?.length) {
      setServers(dnsServers);
      dnsPromises.setServers(dnsServers);
    }

    cache.promise = mongoose.connect(env.MONGODB_URI, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 10,
      minPoolSize: 0,
      maxIdleTimeMS: 30_000,
    });
  }

  try {
    cache.conn = await cache.promise;
    return cache.conn;
  } catch (error) {
    cache.promise = null;
    throw error;
  }
}
