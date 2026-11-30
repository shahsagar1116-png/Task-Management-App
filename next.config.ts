import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Client import uploads an Excel file (up to 4 MB) to a server action.
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;
