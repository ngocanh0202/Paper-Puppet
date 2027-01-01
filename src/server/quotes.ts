import { lookup } from 'node:dns'
import { get as getHttp, type IncomingMessage } from 'node:http'
import { get as getHttps } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import type { Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'

/** Chữ của một trang web; `null` là không đọc được. */
export type OpenPage = (url: string) => Promise<string | null>

const TIMEOUT_MS = 15_000
const MAX_BYTES = 5 * 1024 * 1024
const MAX_HOPS = 5
/** Ít chữ hơn mức này thì là trang phải chạy mã mới hiện chữ, không kết luận được gì. */
const MIN_TEXT = 200

const MARKS = /[\u0300\u0301\u0303\u0309\u0323]/g
/** Chỉ còn chữ và số. Dấu thanh dời về cuối từng chữ, nên "hòa" và "hoà" là một. */
const letters = (text: string) => text.replace(/\[(?:\d+|[a-z]|cần dẫn nguồn)\]/gi, '').toLowerCase().normalize('NFD')
  .replace(/[\p{L}\p{M}]+/gu, (word) => word.replace(MARKS, '') + (word.match(MARKS) ?? []).join(''))
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, '')

/** Trang có câu trích không. Câu có dấu ba chấm thì từng đoạn phải có, đúng thứ tự. */
export const hasQuote = (page: string, quote: string): boolean => quotesIn(page)(quote)

/** Như `hasQuote`, cho nhiều câu trích của cùng một trang: chữ của trang chỉ lọc một lần. */
export function quotesIn(page: string): (quote: string) => boolean {
  const text = letters(page)
  return (quote) => {
    const parts = quote.split(/\[?(?:\.{3,}|…)\]?/).map(letters).filter(Boolean)
    let from = 0
    return parts.length > 0 && parts.every((part) => {
      const at = text.indexOf(part, from)
      from = at + part.length
      return at >= 0
    })
  }
}

const ACCENTS: Record<string, string> = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308' }
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", eth: 'ð', ETH: 'Ð', hellip: '…' }
const decode = (text: string) => text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));?/gi, (whole, hex?: string, dec?: string, name?: string) => {
  if (!name) { const code = hex ? parseInt(hex, 16) : Number(dec); return code <= 0x10ffff ? String.fromCodePoint(code) : ' ' }
  const accent = /^([a-z])(grave|acute|circ|tilde|uml)$/i.exec(name)
  return accent ? (accent[1]! + ACCENTS[accent[2]!]).normalize('NFC') : NAMED[name] ?? (whole.endsWith(';') ? ' ' : whole)
})

const HIDDEN = /^(?:script|style|noscript|template|svg|head)$/
/** Thẻ nằm trong dòng chữ: bỏ đi thì hai phần chữ vẫn liền nhau. */
const INLINE = /^(?:a|abbr|b|bdi|cite|em|font|i|mark|s|small|span|strong|sub|sup|u)$/

/** Đọc một lượt từ đầu tới cuối, nên trang hỏng hay cố tình rối cũng không làm treo. */
export function pageText(html: string): string {
  const out: string[] = []
  let at = 0
  while (at < html.length) {
    const open = html.indexOf('<', at)
    if (open < 0) { out.push(html.slice(at)); break }
    out.push(html.slice(at, open))
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4)
      if (end < 0) break
      at = end + 3
      continue
    }
    const name = /^<\/?([a-z][a-z0-9]*)/i.exec(html.slice(open, open + 20))?.[1]?.toLowerCase()
    if (!name && !/^<[!?/]/.test(html.slice(open, open + 2))) { out.push('<'); at = open + 1; continue }
    const close = html.indexOf('>', open)
    if (close < 0) break
    at = close + 1
    if (name && HIDDEN.test(name) && html[open + 1] !== '/') {
      const end = new RegExp(`</${name}`, 'gi')
      end.lastIndex = at
      const found = end.exec(html)
      if (!found) break
      at = found.index
    }
    if (!name || !INLINE.test(name)) out.push(' ')
  }
  return decode(out.join('')).replace(/\s+/g, ' ').trim()
}

// Hai danh sách riêng: dải ::ffff của IPv6 trùm lên mọi địa chỉ IPv4.
const INSIDE = { ipv4: new BlockList(), ipv6: new BlockList() }
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) INSIDE.ipv4.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]] as const) INSIDE.ipv6.addSubnet(net, bits, 'ipv6')
/** Địa chỉ trong máy hoặc trong mạng nhà. */
export function isInside(ip: string): boolean {
  const family = isIP(ip) === 6 ? 'ipv6' : 'ipv4'
  return INSIDE[family].check(ip, family)
}

interface Limits { inside?: (ip: string) => boolean; timeoutMs?: number; maxBytes?: number }

/** Mở một trang web công khai và lấy chữ. Link do AI gửi lên, nên không bao giờ mở địa chỉ trong máy hay trong mạng nhà. */
export async function openPage(url: string, { inside = isInside, timeoutMs = TIMEOUT_MS, maxBytes = MAX_BYTES }: Limits = {}): Promise<string | null> {
  const signal = AbortSignal.timeout(timeoutMs)
  // Kiểm ngay lúc nối máy: tên miền trỏ đi đâu cũng không lách được.
  const guarded: LookupFunction = (host, options, done) => lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, '', 0)
    if (!found.length || found.some((f) => inside(f.address))) return done(new Error('Địa chỉ trong mạng nhà'), '', 0)
    if (options.all) done(null, found)
    else done(null, found[0]!.address, found[0]!.family)
  })
  const visit = (to: URL) => new Promise<IncomingMessage>((resolve, reject) => {
    const host = to.hostname.replace(/^\[|\]$/g, '')
    if (!['http:', 'https:'].includes(to.protocol) || (isIP(host) && inside(host))) return reject(new Error('Không mở địa chỉ này'))
    const headers = { 'user-agent': 'Mozilla/5.0 (compatible)', accept: 'text/html,text/plain', 'accept-language': 'vi,en;q=0.5', 'accept-encoding': 'gzip, deflate, br' }
    ;(to.protocol === 'https:' ? getHttps : getHttp)(to, { headers, lookup: guarded, signal }, resolve).on('error', reject)
  })
  try {
    let to = new URL(url)
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      const res = await visit(to)
      const status = res.statusCode ?? 0
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy()
        to = new URL(res.headers.location, to)
        continue
      }
      const type = res.headers['content-type'] ?? ''
      if (status !== 200 || !/^(?:text\/(?:html|plain)|application\/xhtml)/i.test(type)) { res.destroy(); return null }
      const body = await read(res, maxBytes)
      const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(body.subarray(0, 4096).toString('latin1'))?.[1] ?? 'utf-8'
      const raw = new TextDecoder(charset).decode(body)
      const text = /plain/i.test(type) ? raw : pageText(raw)
      return text.length < MIN_TEXT ? null : text
    }
  } catch { /* không mở được thì coi như chưa đọc */ }
  return null
}

async function read(res: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const packed = res.headers['content-encoding']
  const unzip = packed === 'gzip' ? createGunzip() : packed === 'br' ? createBrotliDecompress() : packed === 'deflate' ? createInflate() : undefined
  if (unzip) res.on('error', (e) => unzip.destroy(e)).pipe(unzip)
  const chunks: Buffer[] = []
  let size = 0
  try {
    for await (const chunk of (unzip ?? res) as Readable) {
      size += (chunk as Buffer).length
      if (size > maxBytes) throw new Error('Trang quá nặng')
      chunks.push(chunk as Buffer)
    }
  } finally { res.destroy() }
  return Buffer.concat(chunks)
}
