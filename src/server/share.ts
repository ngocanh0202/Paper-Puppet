import { currentTake } from '../shared/takes.ts'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { pickedImage, type ImageAsset } from '../shared/schema.ts'
import { doctor } from './comfy/workflow.ts'
import { episodeMarkdown } from './episodeExport.ts'
import { EXPRESSIONS, SAMPLES } from './prompts.ts'
import { DEFAULT_CHANNEL, type Services } from './services.ts'
import type { Store } from './store.ts'

const TILE = { w: 260, h: 380 }
const LABEL = 28
interface Tile { label: string; asset?: ImageAsset }

/** Xuất hình thu nhỏ và số đo để đưa lên git, cho người không ngồi ở máy chạy ComfyUI xem được. */
export async function share(services: Omit<Services, 'start'>, outDir: string): Promise<string[]> {
  const { store, client, queue, styles, characters, episodes, script } = services
  await mkdir(outDir, { recursive: true })
  const channel = DEFAULT_CHANNEL.slug
  const [candidates, active, people] = await Promise.all([styles.list(channel), styles.active(channel), characters.list()])
  const sheets = {
    'styles.jpg': candidates.filter((s) => Object.keys(s.images).length).map((s) =>
      Object.entries(SAMPLES).map(([id, sample]): Tile => ({ label: `${s.name}: ${sample.name}`, asset: pickedImage(s, id) }))),
    'characters.jpg': people.filter((c) => c.baseId).map((c) => [
      { label: `${c.name}: gốc`, asset: c.options.find((o) => o.id === c.baseId) },
      ...Object.entries(EXPRESSIONS).filter(([id, { core }]) => core || c.expressions[id]).flatMap(([id, { name }]): Tile[] => {
        const take = c.expressions[id]?.[currentTake(c, id)]
        const mark = take?.status === 'approved' ? ' ✓' : take?.status === 'rejected' ? ' ✗' : ''
        return [{ label: `${name}${mark}`, asset: take?.closed }, { label: `${name}, mở`, asset: take?.open }]
      }),
    ]),
  }
  const written: string[] = []
  for (const [file, rows] of Object.entries(sheets)) {
    if (rows.length === 0) await rm(join(outDir, file), { force: true })
    else {
      await writeFile(join(outDir, file), await contactSheet(store, rows))
      written.push(file)
    }
  }
  for (const { slug } of await episodes.list()) {
    if (!(await script.get(slug))) continue
    await writeFile(join(outDir, `${slug}.md`), await episodeMarkdown(services, slug))
    written.push(`${slug}.md`)
  }
  const jobs = queue.list()
  const report = {
    madeAt: new Date().toISOString(),
    comfy: await doctor(client).catch((e: Error) => ({ error: e.message })),
    style: active && { name: active.name, version: active.version, palette: active.palette },
    characters: people.map((c) => ({
      name: c.name, description: c.description,
      expressions: Object.fromEntries(Object.entries(c.expressions).map(([id, takes]) => [id, takes.map(({ status, note }) => ({ status, note }))])),
    })),
    timings: Object.fromEntries([...new Set(jobs.map((j) => j.workflow))].map((w) => [w, timing(jobs.flatMap((j) => (j.workflow === w && j.ms ? [j.ms] : [])))])),
    failures: jobs.filter((j) => j.state === 'failed').map(({ workflow, error }) => ({ workflow, error })),
  }
  await writeFile(join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  return [...written, 'report.json']
}

function timing(ms: number[]) {
  const sorted = [...ms].sort((a, b) => a - b)
  return { count: ms.length, firstMs: ms[0] ?? null, medianMs: sorted[sorted.length >> 1] ?? null, maxMs: sorted.at(-1) ?? null }
}

const escapeXml = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

async function contactSheet(store: Store, rows: Tile[][]): Promise<Buffer> {
  const width = Math.max(...rows.map((r) => r.length)) * TILE.w
  const height = rows.length * (TILE.h + LABEL)
  const tiles = rows.flatMap((row, y) => row.map(async ({ label, asset }, x) => {
    const [left, top] = [x * TILE.w, y * (TILE.h + LABEL)]
    const text = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TILE.w}" height="${LABEL}"><text x="8" y="19" font-family="Segoe UI, sans-serif" font-size="14" fill="#222">${escapeXml(label)}</text></svg>`)
    const layers = [{ input: text, left, top }]
    if (asset) {
      const input = await sharp(store.mediaPath(asset.cutoutFile ?? asset.file)).resize(TILE.w, TILE.h, { fit: 'contain', background: '#0000' }).png().toBuffer()
      layers.push({ input, left, top: top + LABEL })
    }
    return layers
  }))
  const layers = (await Promise.all(tiles)).flat()
  return sharp({ create: { width, height, channels: 3, background: '#f5ecd6' } }).composite(layers).jpeg({ quality: 82 }).toBuffer()
}
