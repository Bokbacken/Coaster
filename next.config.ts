import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "rpi-bridge01",
    "rpi-bridge01.local",
    "192.168.1.106",
    ...(process.env.COASTER_DEV_ORIGINS ?? "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean),
  ],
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
