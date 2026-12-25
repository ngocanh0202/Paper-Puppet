import { runCli } from './run.ts'

try {
  console.log(JSON.stringify(await runCli(process.argv.slice(2), 'http://127.0.0.1:4310'), null, 2))
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
}
