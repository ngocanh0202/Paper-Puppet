import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { createApp } from './app.ts'
import { createServices } from './services.ts'

const at = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const Config = z.object({ comfyUrl: z.url().default('http://127.0.0.1:8000') })
const configFile = at('config.local.json')
const { comfyUrl } = Config.parse(existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {})

const services = createServices({ dataDir: process.env.PAPER_PUPPET_DATA ?? at('data'), comfyUrl })
await services.start()
const url = await createApp(services).listen({ port: 4310, host: '127.0.0.1' })
console.log(`Paper Puppet đang chạy tại ${url}. ComfyUI: ${comfyUrl}`)
