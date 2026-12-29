import { z } from 'zod'
import { GESTURES, HANDS, poseArms, type ArmPose, type ArmRig, type Gesture, type GestureUse, type Hand, type RigBody } from './paper/gesture.ts'
import { GROUND, type LegRig } from './paper/legs.ts'
import type { PersonLayers } from './paper/person.ts'
import type { Leg, Stance } from './paper/stance.ts'
import type { Context2D, Sprite } from './sprite.ts'

const ArmRigSchema: z.ZodType<ArmRig> = z.object({
  x: z.number(), y: z.number(), upper: z.number(), fore: z.number(),
  rest: z.object({ shoulder: z.number(), elbow: z.number(), hand: z.enum(Object.keys(HANDS) as [Hand, ...Hand[]]), item: z.number(), behind: z.boolean(), holds: z.boolean(), loose: z.boolean() }),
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

/** Vẽ con rối trong hệ tọa độ của bộ khung. */
export function drawPuppet(ctx: Context2D, sheet: Pick<Sprite, 'source'>, { pieces, scale, body }: Puppet, [left, right]: [ArmPose, ArmPose], open: boolean, stance?: Stance, shut = false, head?: OtherHead): void {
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
      lay(side ? 'right' : 'left', -pose.item * out, 1)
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

export const armsAt = (puppet: Puppet, uses: GestureUse[], own: Record<string, Gesture> | undefined, t: number, seconds: number) => poseArms(puppet.body, uses, gestureOf(own), t, seconds)
