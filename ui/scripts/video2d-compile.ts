import { json } from 'node:stream/consumers'
import { compilePayload } from './video2dCompile.ts'

function runningAsCli() {
  return process.argv.some(arg => arg.endsWith('video2d-compile.ts'))
}

if (runningAsCli()) {
  const payload: unknown = await json(process.stdin)
  process.stdout.write(`${JSON.stringify(compilePayload(payload))}\n`)
}
