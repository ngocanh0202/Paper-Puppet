export const EFFECTS = {
  'slide-left': 'Trượt vào từ bên trái',
  'slide-right': 'Trượt vào từ bên phải',
  'slide-up': 'Trồi lên từ dưới',
  'fade-in': 'Hiện dần',
  'fade-out': 'Mờ dần',
  bob: 'Nhún theo lời nói',
  shake: 'Rung',
  tilt: 'Nghiêng qua lại',
  'lean-left': 'Nghiêng người sang trái',
  'lean-right': 'Nghiêng người sang phải',
  spin: 'Quay phắt',
  'zoom-in': 'Phóng to chậm',
  'zoom-out': 'Thu nhỏ chậm',
} as const
export type EffectName = keyof typeof EFFECTS
export const EFFECT_NAMES = Object.keys(EFFECTS) as [EffectName, ...EffectName[]]
