import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  // sharp loads its native binary (@img/sharp-<platform>) dynamically, so file
  // tracing misses it. Ship it explicitly with the API functions that resize images.
  outputFileTracingIncludes: {
    '/api/**/*': ['./node_modules/@img/sharp-*/**/*'],
  },
};

export default withNextIntl(nextConfig);
