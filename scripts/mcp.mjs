// Điểm vào cho opencode, codex, strata... Chạy được từ thư mục bất kỳ: node <đường dẫn>/scripts/mcp.mjs
import { register } from 'tsx/esm/api'

register()
await import('../src/mcp/main.ts')
