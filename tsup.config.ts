import { defineConfig } from 'tsup';

/** One self-contained file, so `npx @sfwapi/mcp` installs nothing but the package itself. */
export default defineConfig({
  entry: { stdio: 'src/stdio.ts' },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  splitting: false,
  noExternal: [/.*/],
  banner: { js: '#!/usr/bin/env node' },
});
