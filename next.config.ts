import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer", "qrcode"],
  experimental: { serverActions: { bodySizeLimit: "55mb" } },
};

export default nextConfig;
