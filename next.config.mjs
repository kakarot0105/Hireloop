/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: [
      "@anthropic-ai/sdk",
      "@mendable/firecrawl-js",
      "pdf-parse",
      "mammoth",
      "openai",
      "resend",
    ],
  },
};

export default nextConfig;
