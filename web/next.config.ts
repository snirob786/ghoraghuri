import path from 'node:path';
import type { NextConfig } from 'next';

// The money and summary code lives in ../src and is shared with the phone app as it is (design §11).
const repoRoot = path.join(__dirname, '..');

const config: NextConfig = {
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
};

export default config;
