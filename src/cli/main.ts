import { DEFAULT_URL } from '../client/request.ts'
import { runCli } from './run.ts'

try {
  console.log(JSON.stringify(await runCli(process.argv.slice(2), DEFAULT_URL), null, 2))
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
