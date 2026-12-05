import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const nextConfig = {
  agentRules: false,
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
