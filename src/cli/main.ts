import { DEFAULT_URL } from '../client/request.ts'
import { runCli } from './run.ts'

try {
  const result = await runCli(process.argv.slice(2), DEFAULT_URL)
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
