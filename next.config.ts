import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    staleTimes: {
      // Pages show balances that change on every write, so dynamic pages are never reused from the client cache.
      dynamic: 0,
      static: 180,
    },
  },
};

export default nextConfig;
