import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  // Optional non-SRV seedlist URI (mongodb://host1,host2,...). Preferred when set
  // because it avoids SRV DNS lookups entirely (helps flaky networks/Vercel).
  MONGODB_URI_STANDARD: z.string().optional(),
  MONGODB_DNS_SERVERS: z.string().optional(),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must contain at least 32 characters"),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
});

export function getEnv() {
  return envSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_URI_STANDARD: process.env.MONGODB_URI_STANDARD,
    MONGODB_DNS_SERVERS: process.env.MONGODB_DNS_SERVERS,
    AUTH_SECRET: process.env.AUTH_SECRET,
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    APP_BASE_URL: process.env.APP_BASE_URL,
  });
}
