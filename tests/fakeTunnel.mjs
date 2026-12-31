// Giả cloudflared và ngrok. Tham số đầu là chế độ, các tham số sau là của app.
import { appendFileSync, readFileSync } from 'node:fs'

const [mode, runs, ...args] = process.argv.slice(2)
appendFileSync(runs, `${JSON.stringify({ pid: process.pid, args, token: process.env.NGROK_AUTHTOKEN ?? null, config: args.includes('--config') ? readFileSync(args[args.indexOf('--config') + 1], 'utf8') : null })}\n`)
const stay = () => setInterval(() => {}, 1000)
if (mode === 'cloudflare' || mode === 'dies') {
  console.error('INF Requesting new quick Tunnel on trycloudflare.com... https://api.trycloudflare.com/tunnel')
  console.error('INF |  https://giay-cat-vui.trycloudflare.com  |')
  setTimeout(() => console.error('INF Registered tunnel connection connIndex=0'), 50)
  if (mode === 'dies') setTimeout(() => process.exit(1), 300)
  else stay()
} else if (mode === 'ngrok') {
  process.stdout.write('{"lvl":"info","msg":"starting web service"}\n{"lvl":"info","msg":"started tun')
  setTimeout(() => process.stdout.write('nel","url":"https://abc-1.ngrok-free.app"}\n'), 50)
  stay()
} else if (mode === 'no-token') {
  console.log('{"lvl":"eror","msg":"failed to auth","err":"authentication failed: Usage of ngrok requires a verified account and authtoken.\\nERR_NGROK_4018"}')
  process.exit(1)
} else if (mode === 'busy') {
  console.error('ERR Error unmarshaling QuickTunnel response: error code: 1015 status_code="429 Too Many Requests"')
  process.exit(1)
} else stay()
