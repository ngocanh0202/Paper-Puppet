/** Tên nền và đạo cụ do người gõ: bỏ qua hoa thường và khoảng trắng thừa. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
/** Tên trước khi được thêm số lúc nhận tập từ máy khác: "Bến sông (2)" vẫn là một bến sông. */
export const baseName = (name: string) => name.replace(/(?: \(\d+\))+$/, '') || name
