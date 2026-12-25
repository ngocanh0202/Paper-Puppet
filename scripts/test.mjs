// Trên Windows, "d:\" và "D:\" làm vitest bị nạp hai lần. Chuẩn hóa ổ đĩa thành chữ hoa trước khi chạy.
import { spawnSync } from 'node:child_process'

const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase())
const { status } = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' })
process.exit(status ?? 1)
