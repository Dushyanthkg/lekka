import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every screen in this app shows live, per-business data read with the
  // session cookie, so we use plain dynamic rendering rather than Cache Components.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
