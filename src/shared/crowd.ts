import { actAt } from './acts.ts'
import { cameraAt, strideAt } from './camera.ts'
import { boundsOf, effectAt, type Box } from './draw.ts'
import { blowAt } from './fight.ts'
import { facingAt, isShown, layerOf, mountOf, riderOf, type Sizes } from './layout.ts'
import { ownThings, type Owns } from './paper/own.ts'
import { SCENE_SIZE, SCENE_VIEW, type Placed } from './paper/scene.ts'
import { poseNow } from './paper/stance.ts'
import { seatOf } from './seats.ts'
import { THINGS } from './paper/things.ts'
import { layoutTimes, type Clip, type Timeline, type TimelineScene } from './timeline.ts'

/** Một món vẽ sẵn trong nền, theo phần của khung toàn cảnh. */
export interface Spot { name: string; box: Box }
/** Nhà cửa, cây cỏ là phông phía sau, đứng trước là thường. Mấy món này thì nằm ngay chỗ người đứng. */
const SOLID = new Set(['gieng', 'dong-rom', 'da-tang'])
const BEHIND = new Set(['Nhà cửa', 'Thiên nhiên', 'Sông nước'])
export function spotsOf(things: Placed[], own?: Owns): Spot[] {
  const mine = ownThings(own)
  return things.flatMap(({ what, x, y, size }) => {
    const thing = mine[what] ?? THINGS[what]
    if (!thing || (!mine[what] && BEHIND.has(thing.group) && !SOLID.has(what))) return []
    const [w, h] = [thing.box[2] * size * 0.55, thing.box[3] * size * 0.55]
    return [{ name: thing.name, box: { x: ((x / 100) * SCENE_SIZE.w - w / 2 - SCENE_VIEW.x) / SCENE_VIEW.w, y: ((y / 100) * SCENE_SIZE.h - h - SCENE_VIEW.y) / SCENE_VIEW.h, w: w / SCENE_VIEW.w, h: h / SCENE_VIEW.h } }]
  })
}

/** Phần của hình nhỏ hơn bị che từ mức này thì người xem thấy vướng. */
const TOO_MUCH = { backdrop: 0.14, prop: 0.14, face: 0.25 }
const HIDDEN = 0.9
/** Che trong bấy nhiêu giây trở lên mới tính, đi ngang qua thì không. */
const LONG = 1
const STEP = 0.25
const area = ({ w, h }: Box) => Math.max(0, w) * Math.max(0, h)
const meet = (a: Box, b: Box): Box => { const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)]; return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y } }
/** Bỏ bớt hai bên: vành nón, tay áo, vạt áo chạm vào nhau thì không sao. */
const narrow = ({ x, y, w, h }: Box, k: number): Box => ({ x: x + (w * (1 - k)) / 2, y, w: w * k, h })
const share = (a: Box, b: Box) => area(meet(a, b)) / Math.max(1e-6, Math.min(area(a), area(b)))
const shift = (b: Box, dx: number): Box => ({ ...b, x: b.x + dx })

interface Body { clip: Clip; box: Box; core: Box; lying: boolean; moving: boolean }
/** Người và đạo cụ đang ở đâu lúc `t`, theo phần của khung toàn cảnh. Người ngồi trên đồ vật thì tính là đồ vật đó. */
function bodiesAt(scene: TimelineScene, input: Sizes, t: number): Body[] {
  return scene.clips.flatMap((clip) => {
    if ((clip.track !== 'actor' && clip.track !== 'prop') || !isShown(clip, t) || mountOf(clip, scene)) return []
    const act = actAt(clip, scene, input, t)
    const own = t - clip.start
    const push = effectAt(clip.effects, own, clip.duration)
    if (act?.hidden || push.alpha < 0.5) return []
    const blow = blowAt(clip, scene, input, t)
    const b = boundsOf(clip, scene, input, t)
    let box: Box = { x: b.x / input.width + (blow?.dx ?? 0) + (act?.dx ?? 0) + push.dx, y: b.y / input.height + (act?.dy ?? 0) + push.dy, w: b.w / input.width, h: b.h / input.height }
    const fallen = blow ? blow.fallen > 0.9 : ['nga', 'nam'].includes(poseNow(clip.poses, own))
    if (clip.track === 'actor' && fallen) {
      // Nằm xuống thì cao thành dài, đầu ở phía sau lưng, chân gần chỗ đang đứng.
      const long = (box.h * input.height) / input.width
      const away = (blow ? blow.dir : facingAt(clip, own).face === 'trai' ? 1 : -1)
      const foot = box.x + box.w / 2
      box = { x: away > 0 ? foot : foot - long, y: box.y + box.h * 0.7, w: long, h: box.h * 0.3 }
    }
    const rider = riderOf(clip, scene, t)
    return [{ clip, box, core: narrow(box, clip.track === 'actor' && !fallen ? 0.7 : 0.9), lying: fallen, moving: Boolean(strideAt(rider ?? clip, t - (rider ?? clip).start) || act || (blow && blow.fallen < 0.9)) }]
  })
}

/** Đồ đang cầm: lơ lửng trên mặt đất và nhỏ hơn người, hoặc mảnh như cây gậy. */
const held = (prop: Body, person: Body) => prop.box.w < person.box.w * 0.45 || (prop.box.y + prop.box.h < person.box.y + person.box.h - 0.06 && prop.box.h < person.box.h * 0.6)

/** Món nhỏ đặt trên một món lớn hơn: đĩa trên bàn. Đáy nó nằm từ mép trên tới nửa món kia. */
const rests = ({ clip, box }: Body, under: Box) => {
  const foot = box.y + box.h
  return clip.track === 'prop' && box.w < under.w && foot > under.y - 0.02 && foot < under.y + under.h / 2
}

/** Đang ở trong nôi, trong chum: món đồ có thành, che phía trước, và người ở ngay giữa nó. */
const inside = (prop: Body, person: Body) =>
  seatOf(prop.clip.ref!).rim !== undefined && layerOf(prop.clip) > layerOf(person.clip) && Math.abs(person.box.x + person.box.w / 2 - prop.box.x - prop.box.w / 2) < prop.box.w * 0.3

export interface Crowd { sceneId: string; /** Khối nên dời. */ clipId: string; start: number; seconds: number; /** Người hoặc đạo cụ nên dời. */ who: string; what: string; kind: 'backdrop' | 'prop' | 'face'; share: number; /** `x` gần nhất mà không đè lên gì. */ to?: number }
type Hit = Pick<Crowd, 'who' | 'what' | 'kind' | 'share'> & { mover: Body }

function hitsAt(bodies: Body[], spots: Spot[], sees: (b: Box) => boolean): Hit[] {
  const out: Hit[] = []
  const add = (mover: Body, what: string, kind: Crowd['kind'], a: Box, b: Box, over = share(a, b)) => { if (over >= TOO_MUCH[kind] && sees(meet(a, b))) out.push({ mover, who: mover.clip.ref!, what, kind, share: over }) }
  bodies.forEach((one, i) => {
    if (one.moving) return
    for (const { name, box } of spots) {
      if (rests(one, box)) continue
      const body = narrow(one.box, one.lying ? 0.9 : 0.85)
      // Che kín hẳn thì người xem không thấy món đó nữa.
      if (area(meet(body, box)) < area(box) * HIDDEN) add(one, name, 'backdrop', body, box)
    }
    for (const other of bodies.slice(i + 1)) {
      if (other.moving || other.clip.ref === one.clip.ref) continue
      const [prop, person] = one.clip.track === 'prop' ? [one, other] : [other, one]
      if (one.clip.track === 'prop' && other.clip.track === 'prop' && (rests(one, other.box) || rests(other, one.box))) continue
      if (prop.clip.track === 'prop') {
        if (person.clip.track === 'actor' ? !held(prop, person) && !inside(prop, person) : true) add(person, prop.clip.ref!, 'prop', person.core, prop.core)
      } else {
        const [front, back] = layerOf(one.clip) > layerOf(other.clip) ? [one, other] : [other, one]
        const head: Box = back.lying ? back.core : { ...back.core, h: back.core.h * 0.4 }
        add(front, back.clip.ref!, 'face', front.core, head, area(meet(front.core, head)) / Math.max(1e-6, area(head)))
      }
    }
  })
  return out
}

/** Chỗ trống gần nhất cho một người, tính theo `x` của họ. */
function roomFor(mover: Body, bodies: Body[], spots: Spot[], sees: (b: Box) => boolean): number | undefined {
  const x = mover.clip.place?.x ?? 0.5
  const others = bodies.filter((b) => b !== mover)
  for (let step = 0.01; step < 0.6; step += 0.01) {
    for (const dx of [step, -step]) {
      const box = shift(mover.box, dx)
      if (box.x < 0 || box.x + box.w > 1) continue
      const moved = { ...mover, box, core: shift(mover.core, dx) } satisfies Body
      if (!hitsAt([moved, ...others], spots, () => true).some((h) => h.mover === moved || h.what === mover.clip.ref) && sees(box)) return Math.round((x + dx) * 100) / 100
    }
  }
  return undefined
}

/** Những chỗ người hoặc đạo cụ đè lên thứ khác đủ lâu để người xem thấy vướng: đồ vẽ sẵn trong nền, đạo cụ, mặt người khác. Chỉ cho khung ngang. */
export function crowded(timeline: Timeline, input: Sizes, spots: (background: string) => Spot[]): Crowd[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i) => {
    if (!scene.framed) return []
    const { start, seconds } = times[i]!
    const back = scene.clips.find((c) => c.track === 'background')?.ref
    const things = back ? spots(back) : []
    const found = new Map<string, Hit & { from: number; count: number; bodies: Body[]; sees: (b: Box) => boolean }>()
    for (let t = STEP / 2; t < seconds; t += STEP) {
      const { x, y, zoom } = cameraAt(scene, input, t)
      const window = { x: x - 0.5 / zoom, y: y - 0.5 / zoom, w: 1 / zoom, h: 1 / zoom }
      // Chỉ tính phần thấy được, và phải đủ lớn trên màn hình.
      const sees = (b: Box) => area(meet(b, window)) * zoom * zoom > 0.002
      const bodies = bodiesAt(scene, input, t)
      for (const hit of hitsAt(bodies, things, sees)) {
        const key = `${hit.who}|${hit.what}|${hit.kind}`
        const was = found.get(key)
        if (!was) found.set(key, { ...hit, from: t - STEP / 2, count: 1, bodies, sees })
        else found.set(key, { ...(hit.share > was.share ? { ...was, ...hit, bodies, sees } : was), count: was.count + 1 })
      }
    }
    return [...found.values()].filter((h) => h.count * STEP >= Math.min(LONG, seconds / 2)).map(({ who, what, kind, share: over, from, count, mover, bodies, sees }): Crowd => {
      const to = roomFor(mover, bodies, things, sees)
      return { sceneId: scene.id, clipId: mover.clip.id, start: start + from, seconds: count * STEP, who, what, kind, share: Math.round(over * 100) / 100, ...(to !== undefined && { to }) }
    })
  })
}
