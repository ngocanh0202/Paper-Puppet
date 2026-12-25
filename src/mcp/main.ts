import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { DEFAULT_URL } from '../client/request.ts'
import { createMcpServer } from './server.ts'

// stdout là kênh truyền của MCP: không in gì khác ra đó.
await createMcpServer(DEFAULT_URL).connect(new StdioServerTransport())
