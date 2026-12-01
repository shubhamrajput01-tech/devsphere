/** @type {import('next').NextConfig} */
const rawApiUrl = process.env.PYTHON_API_URL || "http://127.0.0.1:8001";
const pythonApiUrl = /^https?:\/\//.test(rawApiUrl) ? rawApiUrl : `http://${rawApiUrl}`;

const nextConfig = {
  reactStrictMode: true,
  eslint: { ignoreDuringBuilds: true },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/api/:path*",
          destination: `${pythonApiUrl}/api/:path*`,
        },
      ],
    };
  },
};

export default nextConfig;
