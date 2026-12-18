import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["imapflow", "mailparser"],
  experimental: { serverActions: { bodySizeLimit: "55mb" } },
};

export default nextConfig;
