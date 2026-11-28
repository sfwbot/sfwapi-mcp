import { defineConfig } from 'tsup';

// Declarations come from tsc (see the build script): the public types are plain interfaces in src/index.ts.
export default defineConfig({ entry: ['src/index.ts'], format: ['esm', 'cjs'], dts: false, sourcemap: true, clean: true, target: 'es2022', noExternal: ['@sfwapi/contracts'] });
