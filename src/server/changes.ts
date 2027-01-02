import { VideoChangesSchema, type VideoChange, type VideoChangesView } from '../shared/changes.ts'
import type { ClipPatch, Track, TimelineView } from '../shared/timeline.ts'
import { mutate } from './assets.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { LibraryService } from './library.ts'
import { newId } from './script.ts'
import type { Store } from './store.ts'
import type { TimelineService } from './timeline.ts'

const MAX_CHANGES = 200
/** Sửa tiếp trong bấy nhiêu lâu, cùng một lời cho phép, thì vẫn là một đợt. */
const SAME_ROUND_MS = 30 * 60_000
const TRACK_NAMES: Record<Track, string> = { camera: 'Camera', background: 'Nền', prop: 'Đạo cụ', actor: 'Nhân vật', fx: 'Hiệu ứng', caption: 'Chữ', voice: 'Giọng', sound: 'Tiếng' }
const FILES: Record<string, string> = { script: 'lời', storyboard: 'cảnh', voice: 'giọng', timeline: 'timeline' }

/** Vì sao agent được sửa video lần này. */
export interface Permit { said?: string; auto?: boolean }
interface Touched { what: string[]; sceneIds?: string[]; music?: boolean; lively?: boolean; /** Có gì đổi thật không, với việc không đổi thẳng timeline. */ always?: boolean }

/** Đợt gần nhất còn đang tiếp diễn: cùng lời cho phép, và từ đó tới giờ chưa ai khác đụng vào timeline. */
const goesOn = (last: VideoChange | undefined, { said, auto }: Permit, before: number | undefined): last is VideoChange =>
  last !== undefined && !last.outside && !last.restored && last.said === said && Boolean(last.auto) === Boolean(auto) && last.after === before && Date.now() - Date.parse(last.until) < SAME_ROUND_MS

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])]

/** Nhật ký những lần AI đụng vào video đã dựng, để chủ kênh xem và lấy lại. */
export class VideoChanges {
  constructor(private readonly store: Store, private readonly timeline: TimelineService, private readonly library: LibraryService) {
    store.onOutside = (rel) => this.outside(rel)
  }

  async view(slug: string): Promise<VideoChangesView> {
    const { changes } = await this.read(slug)
    return { changes: changes.toReversed().map(({ before, after, music, lively, ...c }) => ({ ...c, canRestore: before !== undefined && !c.restored })) }
  }

  /** Làm `work`; nếu agent (có `permit`) làm video đổi thì ghi lại, kèm bản trước đó. */
  async track<T>(slug: string, permit: Permit | undefined, touched: Touched | ((result: T) => Touched | undefined), work: () => Promise<T>): Promise<T> {
    if (!permit) return work()
    const old = await this.timeline.snapshot(slug)
    if (!old) return work()
    const before = old.rev
    const result = await work()
    const found = typeof touched === 'function' ? touched(result) : touched
    const after = (await this.timeline.rev(slug)) ?? before
    if (!found || (after === before && !found.always)) return result
    if (after === before) await this.add(slug, permit, found, {})
    else {
      // Chỉ cất bản ở đầu đợt: những lần sửa tiếp theo của đợt đó không cần.
      if (!goesOn((await this.read(slug)).changes.at(-1), permit, before)) await this.timeline.keep(slug, old)
      await this.add(slug, permit, found, { before, after })
    }
    return result
  }

  private async add(slug: string, { said, auto }: Permit, { what, sceneIds = [], music, lively }: Touched, revs: { before?: number; after?: number }): Promise<void> {
    const now = new Date().toISOString()
    await this.save(slug, (changes) => {
      const last = changes.at(-1)
      if (goesOn(last, { said, auto }, revs.before)) Object.assign(last, { until: now, what: union(last.what, what), sceneIds: union(last.sceneIds, sceneIds), ...(music && { music }), ...(lively && { lively }), ...(revs.after !== undefined && { after: revs.after }) })
      else changes.push({ id: newId(), at: now, until: now, ...(said && { said }), ...(auto && { auto }), what, sceneIds, ...(music && { music }), ...(lively && { lively }), ...revs })
    })
  }

  /** Trả những cảnh của đợt đó về như trước. Cảnh khác giữ nguyên, và hoàn tác được. */
  async restore(slug: string, id: string, rev: number): Promise<TimelineView> {
    const change = (await this.read(slug)).changes.find((c) => c.id === id)
    if (!change) throw new NotFoundError('Không có đợt sửa này')
    if (change.before === undefined) throw new InvalidError(change.outside ? 'File bị sửa ngoài app nên không có bản trước đó. Lấy lại từ bản sao lưu ở phần Cài đặt' : 'Đợt này không sửa timeline. Giọng thì chọn lại bản thu cũ ở bước Giọng, cỡ người thì đặt lại ở tab Nhân vật')
    if (change.restored) throw new InvalidError('Đợt này đã được lấy lại rồi')
    const view = await this.timeline.restore(slug, change.before, change.sceneIds, change, rev)
    await this.save(slug, (changes) => { const now = changes.find((c) => c.id === id); if (now) now.restored = new Date().toISOString() })
    return view
  }

  /** Những tập đã dựng video có người hoặc đạo cụ này. */
  async using(kind: 'character' | 'prop', slug: string): Promise<{ slugs: string[]; name: string }> {
    const name = kind === 'prop' ? (await this.library.list('prop')).find((x) => x.slug === slug)?.name ?? slug : slug
    return { name, slugs: await this.timeline.using(kind === 'prop' ? 'prop' : 'actor', name) }
  }
  sized = (slug: string, permit: Permit, name: string) => this.add(slug, permit, { what: [`Đổi cỡ ${name}`] }, {})

  private async outside(rel: string): Promise<void> {
    const [, slug, file] = rel.split('/')
    const now = new Date().toISOString()
    await this.save(slug!, (changes) => void changes.push({ id: newId(), at: now, until: now, outside: true, what: [`File ${FILES[file!.replace('.json', '')]} bị sửa thẳng, không qua app`], sceneIds: [] }))
  }

  private read = async (slug: string) => (await this.store.read(this.path(slug), VideoChangesSchema)) ?? { rev: 0, changes: [] as VideoChange[] }
  private save = (slug: string, edit: (changes: VideoChange[]) => void) => mutate(this.store, this.path(slug), VideoChangesSchema, (doc) => {
    edit(doc.changes)
    doc.changes = doc.changes.slice(-MAX_CHANGES)
  }, { rev: 0, changes: [] })
  private path = (slug: string) => `episodes/${slug}/changes.json`
}

/** Lô chỉnh này đụng vào những gì. `tracks`: khối nào thuộc hàng nào. */
export function touchedBy(patches: ClipPatch[], tracks: Map<string, Track>): Touched {
  const what = patches.flatMap((p) => {
    const track = p.track ?? tracks.get(p.id ?? '')
    return [...(track ? [TRACK_NAMES[track]] : []), ...(p.tail !== undefined ? ['Nhịp nghỉ cuối cảnh'] : [])]
  })
  return { what: union(what, []), sceneIds: union(patches.map((p) => p.sceneId), []) }
}
