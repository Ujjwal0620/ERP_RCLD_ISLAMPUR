import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compress: true,
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ["mongoose", "sharp"],
  experimental: {
    // Import only the Lucide icons a page actually uses instead of walking the
    // whole barrel file during compilation.
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;