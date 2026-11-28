import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { AnalyzeOptions, SfwApi } from '@sfwapi/sdk';
import { ToolError, type AnalyzeToolOptions, type Backend } from './tools.js';

/** Above the API's largest accepted upload; stops a wrong path from reading a huge file into memory. */
const MAX_FILE_BYTES = 64 * 1024 * 1024;

const sdkOptions = (o: AnalyzeToolOptions): AnalyzeOptions => ({
  ...(o.maxFrames !== undefined ? { maxFrames: o.maxFrames } : {}),
  ...(o.includeFrames ? { includeFrames: true } : {}),
  ...(o.policy ? { policy: o.policy } : {}),
});

export function localBackend(api: SfwApi): Backend {
  return {
    analyzeUrl: (url, o) => api.analyzeUrl(url, sdkOptions(o)),
    async analyzeFile(path, o) {
      const full = resolve(path);
      const info = await stat(full).catch(() => null);
      if (!info?.isFile()) throw new ToolError('invalid_request', 'No file at that path');
      if (info.size > MAX_FILE_BYTES) throw new ToolError('media_too_large', 'The file is larger than 64 MB');
      return api.analyzeFile(await readFile(full), sdkOptions(o));
    },
    me: () => api.me(),
    usage: () => api.usage(),
  };
}
