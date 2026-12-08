process.env.NEXT_TELEMETRY_DISABLED = '1';

/** @type {import('next').NextConfig} */
const config = {
  poweredByHeader: false,
  devIndicators: false,
  experimental: {
    extensionAlias: { '.js': ['.js', '.ts', '.tsx'] },
  },
};

export default config;
