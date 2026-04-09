/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: [
      "@anthropic-ai/sdk",
      "@mendable/firecrawl-js",
    ],
  },
};

export default nextConfig;
