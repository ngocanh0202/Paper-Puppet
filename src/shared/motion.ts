export const EFFECTS = {
  'slide-left': 'Trượt vào từ bên trái',
  'slide-right': 'Trượt vào từ bên phải',
  'slide-up': 'Trồi lên từ dưới',
  'fade-in': 'Hiện dần',
  'fade-out': 'Mờ dần',
  bob: 'Nhún theo lời nói',
  shake: 'Rung',
  'nhay-cang': 'Nhảy cẫng lên',
  tilt: 'Nghiêng qua lại',
  'lean-left': 'Nghiêng người sang trái',
  'lean-right': 'Nghiêng người sang phải',
  spin: 'Quay phắt',
  'chop-mat': 'Chớp mắt',
  'bap-bung': 'Bập bùng như lửa',
  'zoom-in': 'Phóng to chậm',
  'zoom-out': 'Thu nhỏ chậm',
} as const
/** Mỗi cái chớp mắt nhắm bấy nhiêu giây; hiệu ứng dài thì chớp lại sau mỗi khoảng `again`. */
const BLINK = { shut: 0.18, again: 0.42 }
export const blinks = (effects: { name: string }[] | undefined) => Boolean(effects?.some((e) => e.name === 'chop-mat'))
/** Ở giây `t` của khối, mắt có đang nhắm không. */
export const isBlinking = (effects: { name: EffectName; start: number; duration: number }[], t: number, clipSeconds: number): boolean =>
  effects.some((e) => { const x = t - e.start; return e.name === 'chop-mat' && x >= 0 && x < (e.duration || clipSeconds - e.start) && x % BLINK.again < BLINK.shut })
export type EffectName = keyof typeof EFFECTS
export const EFFECT_NAMES = Object.keys(EFFECTS) as [EffectName, ...EffectName[]]
