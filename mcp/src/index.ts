#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createNoCueMcpServer } from './server.js';

async function main(): Promise<void> {
  const server = createNoCueMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[nocue-audio-mcp] Fatal startup error:', err);
  process.exit(1);
});
