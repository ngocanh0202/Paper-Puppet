import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, open, statfs } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { Transform, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import sharp from 'sharp'
import yauzl, { type Entry, type ZipFile } from 'yauzl'
import { ArtError, cleanArt } from '../../shared/paper/art.ts'
import { GESTURE_PREFIX, readGesture, type OwnGesture } from '../../shared/paper/gesture.ts'
import { ownArt, ownBack, type Owns } from '../../shared/paper/own.ts'
import { TURN_PREFIX, readTurn, type OwnTurn } from '../../shared/paper/turn.ts'
import type { Character, LibraryItem, StyleSet } from '../../shared/schema.ts'
import { InvalidError } from '../errors.ts'
import { FORMAT, MANIFEST, ManifestSchema, filesIn, isMedia, schemaOf, type Manifest } from './format.ts'

const GB = 1024 ** 3
const MAX_TOTAL = 20 * GB
const MAX_JSON = 64 * 1024 ** 2
/** Mọi tài liệu nằm trong bộ nhớ cùng lúc, nên có trần cho cả gói. */
const MAX_ALL_JSON = 256 * 1024 ** 2
const MAX_PIXELS = 64_000_000
const BROKEN = 'File này không phải gói tập phim, hoặc đã hỏng. Tải hoặc xuất lại từ máy gửi rồi thử lại'
const bad = (why: string) => new InvalidError(`Gói tập phim không dùng được: ${why}. Tải hoặc xuất lại từ máy gửi`)

/** Gói đã kiểm tra xong: tài liệu nằm trong bộ nhớ, hình và tiếng nằm ở thư mục tạm. */
export interface Opened {
  manifest: Manifest
  docs: Map<string, any>
  /** Bản tạm của một file hình, tiếng trong gói. */
  file(path: string): string
  sha(path: string): string
  bytes: number
}

const openZip = (file: string) => new Promise<ZipFile>((ok, no) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, zip) => (e ? no(e) : ok(zip!))))
const streamOf = (zip: ZipFile, entry: Entry) => new Promise<Readable>((ok, no) => zip.openReadStream(entry, (e, s) => (e ? no(e) : ok(s!))))
const entriesOf = (zip: ZipFile) => new Promise<Map<string, Entry>>((ok, no) => {
  const found = new Map<string, Entry>()
  zip.on('error', no)
  zip.on('end', () => ok(found))
  zip.on('entry', (entry: Entry) => {
    if (found.has(entry.fileName)) return no(bad('có hai file trùng tên'))
    found.set(entry.fileName, entry)
    zip.readEntry()
  })
  zip.readEntry()
})
async function textOf(zip: ZipFile, entry: Entry, limit: number): Promise<Buffer> {
  if (entry.uncompressedSize > limit) throw bad('có tài liệu lớn bất thường')
  const parts: Buffer[] = []
  for await (const chunk of await streamOf(zip, entry)) parts.push(chunk as Buffer)
  return Buffer.concat(parts)
}
const parse = (data: Buffer): unknown => { try { return JSON.parse(data.toString('utf8')) } catch { throw bad('có tài liệu không đọc được') } }

export async function checkSpace(dir: string, needed: number): Promise<void> {
  const { bavail, bsize } = await statfs(dir)
  if (bavail * bsize < needed) throw new InvalidError(`Không đủ chỗ trống trên đĩa: cần thêm khoảng ${Math.ceil(needed / 1024 ** 2)} MB ở ổ chứa ${dir}. Dọn bớt rồi thử lại`)
}

/** Mở gói vào thư mục `dir` và kiểm tra hết mọi thứ. Chưa đụng gì tới kho. */
export async function openPackage(file: string, dir: string, { maxBytes = MAX_TOTAL, maxJson = MAX_ALL_JSON } = {}): Promise<Opened> {
  const zip = await openZip(file).catch(() => { throw new InvalidError(BROKEN) })
  try {
    return await unpack(zip, dir, maxBytes, maxJson)
  } catch (e) {
    if (e instanceof InvalidError || ['ENOSPC', 'EACCES', 'EPERM'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
    throw new InvalidError(BROKEN, { cause: e })
  } finally {
    zip.close()
  }
}

async function unpack(zip: ZipFile, dir: string, maxBytes: number, maxJson: number): Promise<Opened> {
  const entries = await entriesOf(zip)
  const head = entries.get(MANIFEST)
  if (!head) throw new InvalidError(BROKEN)
  const raw = parse(await textOf(zip, head, MAX_JSON)) as { format?: unknown } | null
  if (typeof raw?.format === 'number' && raw.format > FORMAT) throw new InvalidError('Gói này làm từ bản Paper Puppet mới hơn. Cập nhật app ở phần Cài đặt rồi nhận lại')
  const read = ManifestSchema.safeParse(raw)
  if (!read.success) throw bad('phần mô tả gói bị hỏng')
  const manifest = read.data
  const listed = new Map(manifest.files.map((f) => [f.path, f]))
  if (listed.size !== manifest.files.length || entries.size !== listed.size + 1) throw bad('danh sách file không khớp')
  for (const { path, size } of listed.values()) {
    if (!schemaOf(path) && !isMedia(path)) throw bad(`có file lạ "${path}"`)
    if (path.startsWith('episodes/') && !path.startsWith(`episodes/${manifest.slug}/`)) throw bad('có file của tập khác')
    const entry = entries.get(`data/${path}`)
    if (!entry) throw bad(`thiếu file "${path}"`)
    if (entry.uncompressedSize !== size) throw bad(`file "${path}" sai cỡ`)
  }
  const bytes = manifest.files.reduce((sum, f) => sum + f.size, 0)
  if (bytes > maxBytes) throw new InvalidError(`Gói này lớn quá mức app nhận được (${Math.round(maxBytes / GB)} GB). Bảo máy gửi bỏ phần video đã xuất rồi gửi lại`)
  if (manifest.files.reduce((sum, f) => sum + (schemaOf(f.path) ? f.size : 0), 0) > maxJson) throw bad('có tài liệu lớn bất thường')
  await mkdir(dir, { recursive: true })
  await checkSpace(dir, bytes)

  // Đặt tên tạm theo số, nên tên trong gói không bao giờ thành đường dẫn trên máy này.
  const placed = new Map([...listed.keys()].filter((p) => !schemaOf(p)).map((p, i) => [p, join(dir, `${i}${extname(p)}`)]))
  const docs = new Map<string, any>()
  for (const { path, sha256 } of listed.values()) {
    const entry = entries.get(`data/${path}`)!
    const schema = schemaOf(path)
    if (schema) {
      const data = await textOf(zip, entry, MAX_JSON)
      if (createHash('sha256').update(data).digest('hex') !== sha256) throw bad(`file "${path}" bị hỏng`)
      const doc = schema.safeParse(parse(data))
      if (!doc.success) throw bad(`tài liệu "${path}" không đúng mẫu`)
      docs.set(path, doc.data)
      continue
    }
    const hash = createHash('sha256')
    await pipeline(await streamOf(zip, entry), new Transform({ transform(chunk, _, done) { hash.update(chunk); done(null, chunk) } }), createWriteStream(placed.get(path)!))
    if (hash.digest('hex') !== sha256) throw bad(`file "${path}" bị hỏng`)
    await checkMedia(path, placed.get(path)!)
  }
  checkDocs(manifest, docs)
  for (const path of filesIn([...docs.values()])) if (!placed.has(path)) throw bad(`thiếu file "${path}"`)
  return { manifest, docs, bytes, file: (p) => placed.get(p)!, sha: (p) => listed.get(p)!.sha256 }
}

async function checkMedia(path: string, file: string): Promise<void> {
  const kind = extname(path)
  if (kind === '.png') {
    const info = await sharp(file, { limitInputPixels: MAX_PIXELS }).metadata().catch(() => undefined)
    if (info?.format !== 'png' || info.width * info.height > MAX_PIXELS) throw bad(`hình "${path}" không mở được`)
    return
  }
  const start = Buffer.alloc(12)
  const handle = await open(file)
  try { await handle.read(start, 0, 12, 0) } finally { await handle.close() }
  const at = (from: number, to: number) => start.toString('latin1', from, to)
  const right = kind === '.wav' ? at(0, 4) === 'RIFF' : kind === '.ogg' ? at(0, 4) === 'OggS' : kind === '.mp3' ? at(0, 3) === 'ID3' || (start[0] === 0xff && (start[1]! & 0xe0) === 0xe0) : at(4, 8) === 'ftyp'
  if (!right) throw bad(`file "${path}" không đúng loại`)
}

const ID = /^[a-zA-Z0-9][\w-]*$/
/** Tên trong tài liệu phải đúng với chỗ của nó, vì về sau app ghép đường dẫn từ những tên này. */
function checkDocs(manifest: Manifest, docs: Map<string, any>): void {
  if (docs.get(`episodes/${manifest.slug}/episode.json`)?.slug !== manifest.slug) throw bad('thiếu phần tập phim')
  const ids = (list: { id: string }[]) => { if (list.some((x) => !ID.test(x.id)) || new Set(list.map((x) => x.id)).size !== list.length) throw bad('có mã không hợp lệ') }
  const styles = new Set([...docs].filter(([p]) => p.includes('/styles/')).map(([, s]) => (s as StyleSet).version))
  for (const [path, doc] of docs) {
    const [root, kind, slug] = path.split('/')
    if (root === 'channels') {
      if (!path.endsWith(`/v${doc.version}.json`)) throw bad('phiên bản style sai chỗ')
      Object.values((doc as StyleSet).samples).forEach((s) => checkRecipe(s.recipe))
    } else if (/\/renders\//.test(path)) {
      if (!path.endsWith(`/${doc.id}.json`)) throw bad('bản xuất sai chỗ')
      if (doc.state !== 'done') throw bad('có bản xuất chưa xong')
    } else if (path === 'library/sounds.json') ids(doc.sounds)
    else if (path === 'library/turns.json') {
      ids(doc.turns)
      for (const t of doc.turns as OwnTurn[]) if (!t.id.startsWith(TURN_PREFIX)) throw bad('có kiểu quay lạ'); else drawable(() => readTurn(t))
    } else if (path === 'library/gestures.json') {
      ids(doc.gestures)
      for (const g of doc.gestures as OwnGesture[]) if (!g.id.startsWith(GESTURE_PREFIX)) throw bad('có cử chỉ lạ'); else drawable(() => readGesture(g))
    } else if (root === 'library') {
      const x = doc as Character | LibraryItem
      if (x.slug !== slug || ('kind' in x && `${x.kind}s` !== kind)) throw bad(`tài liệu "${path}" sai chỗ`)
      const before = 'expressions' in x ? x.previous?.styleVersion : x.previousStyle
      if (!styles.has(x.styleVersion) || (before !== undefined && !styles.has(before))) throw bad(`thiếu style của "${x.name}"`)
      ids(x.options)
      const takes = 'expressions' in x ? Object.values(x.expressions).flat() : []
      if ('expressions' in x && Object.keys(x.expressions).some((name) => !ID.test(name))) throw bad('có biểu cảm lạ')
      for (const a of [...x.options, ...takes.flatMap((e) => [e.closed, e.open])]) if (a) { ids([a]); checkRecipe(a.recipe) }
    }
  }
}
const drawable = (draw: () => unknown) => { try { draw() } catch (e) { throw bad(e instanceof ArtError ? e.message : 'có bản vẽ không dùng được') } }

/** Công thức được ghép thẳng vào SVG khi vẽ lại, nên bản vẽ phải lọc được và chữ thường không được chứa dấu của thẻ. */
function checkRecipe(recipe: Record<string, unknown> | undefined): void {
  if (!recipe) return
  const { own, ...rest } = recipe
  for (const art of Object.values((own ?? {}) as Owns)) {
    const { svg, back, side, name, words, ...plain } = art
    drawable(() => {
      for (const drawing of [svg, back, side]) if (drawing) ownArt({ kind: art.kind, svg: drawing }, '#a8463a', '#e8d9b5')
      ownBack(art, '#a8463a', '#e8d9b5')
    })
    checkPlain(plain)
  }
  checkPlain(rest)
}
function checkPlain(value: unknown, key = ''): void {
  if (typeof value === 'string') {
    if (key === 'svg') { if (value.trim()) drawable(() => cleanArt(value, { w: 1000, h: 1000 })) }
    else if (/[<>"&]/.test(value)) throw bad('có công thức hình lạ')
  } else if (value && typeof value === 'object') for (const [k, x] of Object.entries(value)) checkPlain(x, Array.isArray(value) ? key : k)
}
