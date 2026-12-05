import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Client import uploads an Excel file (up to 4 MB) to a server action.
    serverActions: { bodySizeLimit: "5mb" },
    // Keep a page the browser has already opened for 30 seconds, so going back
    // to a tab you just visited is instant. Any save clears this at once, so
    // you always see your own changes straight away.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
