import { z } from 'zod'
import type { Nod } from './alive.ts'
import { GESTURES, HANDS, handAt, poseArms, type ArmPose, type ArmRig, type Gesture, type GestureUse, type Hand, type RigBody } from './paper/gesture.ts'
import { GROUND, type LegRig } from './paper/legs.ts'
import type { PersonLayers } from './paper/person.ts'
import type { Leg, Stance } from './paper/stance.ts'
import type { Context2D, Sprite } from './sprite.ts'

const ArmRigSchema: z.ZodType<ArmRig> = z.object({
  x: z.number(), y: z.number(), upper: z.number(), fore: z.number(),
  rest: z.object({ shoulder: z.number(), elbow: z.number(), hand: z.enum(Object.keys(HANDS) as [Hand, ...Hand[]]), item: z.number(), behind: z.boolean(), holds: z.boolean(), loose: z.boolean(), flex: z.number().optional() }),
})
const LegRigSchema: z.ZodType<LegRig> = z.object({ hips: z.tuple([z.number(), z.number()]), y: z.number(), thigh: z.number(), shin: z.number(), foot: z.number(), half: z.number(), lie: z.number(), robe: z.boolean().optional() })
const BodySchema: z.ZodType<RigBody> = z.object({ cx: z.number(), chin: z.number(), head: z.number(), turned: z.boolean(), behind: z.boolean().optional(), arms: z.tuple([ArmRigSchema, ArmRigSchema]), legs: LegRigSchema.optional() })
/**
 * Bộ rối của một biểu cảm: mọi mảnh nằm chung một tờ. `pieces` ghi chỗ trên tờ (x, y, rộng, cao, tính bằng điểm ảnh)
 * rồi tới chỗ góc trái trên của mảnh trong hình, tính từ gốc của mảnh. `scale` là số điểm ảnh cho một đơn vị vẽ.
 */
export const PuppetSchema = z.object({
  rev: z.number(), view: z.object({ x: z.number(), y: z.number() }), width: z.number(), scale: z.number(), body: BodySchema,
  pieces: z.record(z.string(), z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()])),
})
export type Puppet = z.infer<typeof PuppetSchema>

export const gestureOf = (own: Record<string, Gesture> = {}) => (id: string): Gesture | undefined => (Object.hasOwn(GESTURES, id) ? GESTURES[id]!.gesture : own[id])

const RAD = Math.PI / 180
/** Bóng của mảnh giấy, khớp với bóng vẽ sẵn trong thân. Vẽ sẵn thành một mảnh riêng, vì canvas tính bóng ở khung Full HD mất nửa giây một người. */
const SHADOW = { color: '#1f120a', opacity: 0.42, blur: 5, x: 4, y: 8 }
const SHADE = '~'
const shade = (art: string) => `<defs><filter id="shade" filterUnits="userSpaceOnUse" x="-1200" y="-1200" width="3600" height="3600" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="${SHADOW.blur}" result="b"/><feFlood flood-color="${SHADOW.color}" flood-opacity="${SHADOW.opacity}"/><feComposite in2="b" operator="in"/></filter></defs><g filter="url(#shade)">${art}</g>`
/** Các mảnh cần vẽ của một bộ rối; `legs` là bộ có chân gập được. Mảnh rời đặt gốc (khớp) ở `at`, gần giữa khung nhìn cho đủ chỗ. */
export function puppetParts(layers: PersonLayers, mood: string, legs = false, blink = false): { body: RigBody; parts: { name: string; art: string; at: [number, number] }[] } {
  const { view } = layers
  const { body, back, middle, front, pieces, legged } = layers.rig()
  const { art } = legged
  const fixed = legs ? { back: legged.back, trunk: legged.trunk, skirt: art.skirt, lap: art.lap } : { back, middle }
  const face = (mouth: 'closed' | 'open', shut = false) => front + layers.face(mood, mouth, shut) + layers.over + layers.brows(mood)
  const at: [number, number] = [view.x + view.w / 2, view.y + view.h * 0.56]
  // Bóng của mảnh rời để lúc ráp mới vẽ, vì mảnh còn xoay.
  const loose = (art: string) => `<g transform="translate(${at.join(' ')})">${art.replaceAll(' filter="url(#cut)"', '')}</g>`
  return {
    body: legs ? { ...body, legs: art.rig } : body, parts: [
      ...Object.entries({ ...fixed, closed: face('closed'), open: face('open'), ...(blink && { shut: face('closed', true) }) }).map(([name, art]) => ({ name, art, at: [0, 0] as [number, number] })),
      ...Object.entries(legs ? { ...pieces, ...art.pieces } : pieces).filter(([, art]) => art).flatMap(([name, art]) => [{ name, art: loose(art), at }, { name: name + SHADE, art: shade(loose(art)), at }]),
    ].filter((p) => p.art),
  }
}

/** Cái đầu lấy từ bộ rối của hướng khác, dán lên cổ của thân này. `mirror`: soi gương so với thân; `spin`: bề ngang lúc đang lật. */
export interface OtherHead { sheet: Pick<Sprite, 'source'>; puppet: Puppet; mirror: boolean; spin: number }
/** Trục của đầu. Thân quay chếch ghi `cx` ở hông áo, lệch xa hơn đầu. */
const neckOf = ({ cx, turned }: RigBody) => (turned ? 420 + (cx - 420) * 0.4 : cx)

/** Món đồ uốn được vẽ thành bấy nhiêu lát. */
const SLICES = 14
/** Gãy ở bấy nhiêu phần chiều dài, tính từ chỗ nắm. */
const BREAK = 0.3
type Piece = Puppet['pieces'][string]
/** Đồ cầm tay trong hệ tọa độ của nó: gốc là chỗ nắm, ngọn hướng lên. Ngọn cong dần thành một cung, phần dưới chỗ nắm thì cứng. `stump`: chỉ vẽ khúc còn lại trên tay. */
function drawItem(ctx: Context2D, source: CanvasImageSource, [sx, sy, w, h, x, y]: Piece, scale: number, bend: number, stump: boolean): void {
  const long = Math.max(0, -y)
  const wide = w / scale
  if (!stump && (Math.abs(bend) < 0.5 || !long)) return void ctx.drawImage(source, sx, sy, w, h, x, y, wide, h / scale)
  const strip = (from: number, to: number) => {
    const top = Math.max(0, (from - y) * scale)
    // Chồng lên lát dưới một chút để không hở đường nối.
    const tall = Math.min(h - top, (to - from) * scale + 1.5)
    if (tall > 0) ctx.drawImage(source, sx, sy + top, w, tall, x, y + top / scale, wide, tall / scale)
  }
  strip(Math.max(0, y), y + h / scale)
  const step = long / SLICES
  // Hướng của ngọn lệch đúng `bend`, nên chỗ cong nhất ở ngọn gấp hơn thế một chút.
  const turn = (i: number) => (bend * 1.3 * RAD * (i + 0.5)) / SLICES
  let [px, py] = [0, 0]
  for (let i = 0; i < (stump ? Math.round(SLICES * BREAK) : SLICES); i++) {
    const [dx, dy] = [Math.sin(turn(i)), Math.cos(turn(i))]
    ctx.save()
    // Xô ngang chứ không xoay từng lát: mép hai bên vẫn liền nhau dù món đồ to bề ngang.
    ctx.transform(1, 0, -dx, dy, px - dx * step * i, py + dy * step * i)
    strip(-step * (i + 1), -step * i)
    ctx.restore()
    px += dx * step
    py -= dy * step
  }
}
const FALL = 0.6
/** Khúc ngọn vừa gãy khỏi tay: văng ra trước, rơi xuống rồi nằm yên. `poses` là dáng tay đúng lúc gãy, `after` là số giây từ lúc đó, `below` là mặt đất thấp hơn chân bao nhiêu (người đang cưỡi). */
export function drawShards(ctx: Context2D, sheet: Pick<Sprite, 'source'>, { pieces, scale, body }: Puppet, poses: [ArmPose, ArmPose], after: number, below = 0): void {
  poses.forEach((pose, side) => {
    const piece = pose.holds ? pieces[side ? 'right' : 'left'] : undefined
    if (!piece || after < 0) return
    const [sx, sy, w, h, x, y] = piece
    const out = side ? 1 : -1
    const rig = body.arms[side]!
    const [hx, hy] = handAt(rig, pose)
    const long = Math.max(0, -y) * (1 - BREAK)
    // Bụi tre thì nát thành nhiều khúc, thanh kiếm thì gãy làm đôi.
    const [cols, rows] = w / scale > long * 0.6 ? [3, 2] : [1, 1]
    const [cw, ch] = [w / scale / cols, long / rows]
    const item = pose.item * out
    for (let i = 0; i < cols * rows; i++) {
      const [col, row] = [i % cols, Math.floor(i / cols)]
      const [left, top] = [x + col * cw, y + row * ch]
      const [mx, my] = [left + cw / 2, top + ch / 2]
      const p = clamp01(after / (FALL + i * 0.05))
      const ease = 1 - (1 - p) ** 2
      const [c, s] = [Math.cos(item * RAD), Math.sin(item * RAD)]
      const [fromX, fromY] = [rig.x + out * hx + mx * c - my * s, rig.y + hy + mx * s + my * c]
      const lying = out * (90 + ((i * 47) % 50) - 25)
      ctx.save()
      ctx.translate(fromX + out * (120 + ((i * 83) % 190)) * ease, fromY + (GROUND + below - 18 - fromY) * p * p - 420 * p * (1 - p))
      ctx.rotate((item + (lying + out * 360 - item) * ease) * RAD)
      ctx.drawImage(sheet.source, sx + col * cw * scale, sy + row * ch * scale, cw * scale, ch * scale, -cw / 2, -ch / 2, cw, ch)
      ctx.restore()
    }
  })
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Vẽ con rối trong hệ tọa độ của bộ khung. `broken`: đồ cầm tay đã gãy, chỉ còn khúc gốc. */
export function drawPuppet(ctx: Context2D, sheet: Pick<Sprite, 'source'>, { pieces, scale, body }: Puppet, [left, right]: [ArmPose, ArmPose], open: boolean, stance?: Stance, shut = false, head?: OtherHead, broken = false, nod?: Nod): void {
  const put = (name: string, dx = 0, dy = 0) => {
    const piece = pieces[name]
    if (!piece) return
    const [sx, sy, w, h, x, y] = piece
    ctx.drawImage(sheet.source, sx, sy, w, h, x + dx, y + dy, w / scale, h / scale)
  }
  /** Dán mảnh kèm bóng. Mảnh đang xoay `turn` độ, nhưng bóng luôn đổ về một phía. */
  const paste = (name: string, turn: number, mirror: number) => {
    const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)]
    const x = SHADOW.x * mirror
    put(name + SHADE, c * x - s * SHADOW.y, s * x + c * SHADOW.y)
    put(name)
  }
  const arm = (pose: ArmPose, side: 0 | 1) => {
    const rig = body.arms[side]
    const out = side ? 1 : -1
    const lay = (name: string, turn: number, mirror = out) => paste(name, turn, mirror)
    const bent = pose.shoulder + pose.elbow
    ctx.save()
    ctx.translate(rig.x, rig.y)
    ctx.scale(out, 1)
    ctx.rotate(-pose.shoulder * RAD)
    ctx.save()
    ctx.translate(0, rig.upper)
    ctx.rotate(-pose.elbow * RAD)
    lay('fore', bent)
    ctx.translate(0, rig.fore)
    if (pose.holds) {
      ctx.save()
      ctx.rotate((pose.item + bent) * RAD)
      // Đồ cầm không soi gương theo tay, để chữ trên cờ không bị ngược.
      ctx.scale(out, 1)
      const name = side ? 'right' : 'left'
      const turn = -pose.item * out * RAD
      for (const shadow of [true, false]) {
        const piece = pieces[shadow ? name + SHADE : name]
        if (!piece) continue
        ctx.save()
        if (shadow) ctx.translate(Math.cos(turn) * SHADOW.x - Math.sin(turn) * SHADOW.y, Math.sin(turn) * SHADOW.x + Math.cos(turn) * SHADOW.y)
        drawItem(ctx, sheet.source, piece, scale, (pose.bend ?? 0) * out, broken)
        ctx.restore()
      }
      ctx.restore()
    }
    ctx.rotate(-pose.wrist * RAD)
    lay(pose.hand, bent + pose.wrist)
    ctx.restore()
    lay('upper', pose.shoulder)
    ctx.restore()
  }
  const at = (depth: ArmPose['depth']) => { if (left.depth === depth) arm(left, 0); if (right.depth === depth) arm(right, 1) }
  const legs = body.legs && stance ? body.legs : undefined
  ctx.save()
  if (legs) {
    // Hông là gốc: chân gập bao nhiêu thì hông hạ xuống bấy nhiêu, để bàn chân luôn chạm đất.
    const middle = (legs.hips[0] + legs.hips[1]) / 2
    ctx.translate(middle + (stance!.slide ?? 0), GROUND - stance!.lift)
    ctx.rotate(stance!.tilt * RAD)
    ctx.translate(-middle, -legs.y)
  }
  if (legs && Math.abs(stance!.tilt) < 20) {
    // Hông hạ xuống thì áo choàng dồn lại, không chìm xuống đất.
    const top = body.chin
    ctx.save()
    ctx.translate(0, top)
    ctx.scale(1, Math.min(1, Math.max(0.5, (legs.y - top + stance!.lift) / (GROUND - top))))
    ctx.translate(0, -top)
    put('back')
    ctx.restore()
  } else put('back')
  at('behind')
  if (legs) {
    // Chân bên kia trước, rồi chân gần, rồi tới tà áo che hông.
    const both = () => { for (const side of [1, 0] as const) drawLeg(ctx, paste, legs, stance!.legs[side], side, body.turned) }
    if (!stance!.over) both()
    ctx.save()
    ctx.translate(body.cx, legs.y)
    ctx.rotate(stance!.sway * RAD)
    ctx.translate(-body.cx, -legs.y)
    put(stance!.lap ? 'lap' : 'skirt')
    ctx.restore()
    put('trunk')
    if (stance!.over) both()
  } else put('middle')
  at('body')
  if (nod) {
    // Gật, lắc quanh cổ.
    ctx.save()
    ctx.translate(neckOf(body) + nod.dx, body.chin + nod.dy)
    ctx.rotate(nod.turn * (body.turned || nod.dx ? 1 : 0) * RAD)
    ctx.translate(-neckOf(body), -body.chin)
  }
  const look = (all: Puppet['pieces']) => (open ? 'open' : shut && all.shut ? 'shut' : 'closed')
  if (head) {
    const { puppet, mirror, spin } = head
    const [sx, sy, w, h, x, y] = puppet.pieces[look(puppet.pieces)]!
    ctx.save()
    ctx.translate(neckOf(body), 0)
    ctx.scale((mirror ? -1 : 1) * spin, 1)
    ctx.drawImage(head.sheet.source, sx, sy, w, h, x - neckOf(puppet.body), y, w / puppet.scale, h / puppet.scale)
    ctx.restore()
  } else put(look(pieces))
  if (nod) ctx.restore()
  at('top')
  ctx.restore()
}

function drawLeg(ctx: Context2D, paste: (name: string, turn: number, mirror: number) => void, rig: LegRig, { hip, knee, short, hide }: Leg, side: 0 | 1, turned: boolean): void {
  if (hide === 'all') return
  // Nhìn thẳng thì hai chân soi gương nhau; quay sang bên thì cả hai cùng đưa về phía trước.
  const out = turned || side ? 1 : -1
  const far = turned && side ? 'Far' : ''
  ctx.save()
  ctx.translate(rig.hips[side], rig.y)
  ctx.scale(out, 1)
  ctx.rotate(-hip * RAD)
  if (hide !== 'shin') {
    ctx.save()
    ctx.translate(0, rig.thigh * short)
    ctx.rotate(knee * RAD)
    ctx.save()
    ctx.translate(0, rig.shin)
    // Bàn chân gần song song với đất, trừ khi cẳng đã gập hẳn ra sau.
    const level = hip - knee
    const flat = Math.max(-1, 1 - Math.max(0, Math.abs(level) - 35) / 60) > 0 ? level * Math.max(0, 1 - Math.max(0, Math.abs(level) - 35) / 60) : 0
    ctx.rotate(flat * RAD)
    paste(`foot${far}`, level - flat, out)
    ctx.restore()
    paste(`shin${far}`, level, out)
    ctx.restore()
  }
  ctx.scale(1, short)
  paste(`thigh${far}`, hip, out)
  ctx.restore()
}

/** Đồ mềm như một lò xo: ngọn đuổi theo tay, trễ lại khi vung và bật quá đà khi dừng. */
const SPRING = { rate: 15, damp: 0.24, memory: 0.9, step: 1 / 60, most: 70 }
/** Dáng hai tay ở giây `t`, kèm độ uốn của món đang cầm. Tính lại từ gần một giây trước, nên khung nào cũng vẽ được một mình. */
export function armsAt(puppet: Puppet, uses: GestureUse[], own: Record<string, Gesture> | undefined, t: number, seconds: number): [ArmPose, ArmPose] {
  const at = (x: number) => poseArms(puppet.body, uses, gestureOf(own), x, seconds)
  const now = at(t)
  const flex = puppet.body.arms.map((a) => a.rest.flex ?? 0)
  if (!uses.length || !now.some((p, i) => p.holds && flex[i])) return now
  const { rate, damp, memory, step, most } = SPRING
  const count = Math.round(memory / step)
  const tip = at(t - memory).map((p) => ({ angle: p.item, speed: 0 }))
  for (let i = 1; i <= count; i++) at(t - memory + i * step).forEach(({ item }, side) => {
    const s = tip[side]!
    s.speed += (rate * rate * (item - s.angle) - 2 * damp * rate * s.speed) * step
    s.angle += s.speed * step
  })
  return now.map((pose, i) => (pose.holds && flex[i] ? { ...pose, bend: Math.max(-most, Math.min(most, tip[i]!.angle - pose.item)) * flex[i]! } : pose)) as [ArmPose, ArmPose]
}
