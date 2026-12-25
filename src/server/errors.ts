/** File trong kho dữ liệu không đọc được. */
export class DamagedError extends Error {}
export class NotFoundError extends Error {}
/** Yêu cầu không hợp lệ: lỗi do dữ liệu người dùng gửi, không phải do hệ thống. */
export class InvalidError extends Error {}
