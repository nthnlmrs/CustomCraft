/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@customcraft/shared"],
  eslint: {
    // Linting dijalankan secara terpusat di root monorepo melalui `npm run lint`
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
