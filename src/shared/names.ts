/** Tên nền và đạo cụ do người gõ: bỏ qua hoa thường và khoảng trắng thừa. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
