import type { NextConfig } from 'next';

const api = process.env.API_URL ?? 'http://localhost:3001';

const config: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@psn-backlog/shared'],
  // O front fala com a API pela mesma origem: o cookie de sessão fica first-party.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
};

export default config;
