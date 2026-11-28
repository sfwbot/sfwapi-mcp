import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { SfwApi } from '@sfwapi/sdk';
import { localBackend } from './local-backend.js';
import { buildServer } from './tools.js';

function main(): void {
  const apiKey = process.env['SFWAPI_API_KEY']?.trim();
  if (!apiKey) {
    process.stderr.write('sfwapi-mcp: set SFWAPI_API_KEY to your API key. Get a free key at https://sfwapi.dev/console\n');
    process.exit(1);
  }
  const baseUrl = process.env['SFWAPI_BASE_URL']?.trim();
  const api = new SfwApi({ apiKey, ...(baseUrl ? { baseUrl } : {}) });
  serveStdio(() => buildServer(localBackend(api)));
}

main();
