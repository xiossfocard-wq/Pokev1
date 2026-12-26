/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Photos des annonces, hébergées par Vinted.
    remotePatterns: [
      { protocol: "https", hostname: "images1.vinted.net" },
      { protocol: "https", hostname: "images.vinted.net" },
    ],
  },
};

module.exports = nextConfig;
