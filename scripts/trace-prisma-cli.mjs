// Copies into <out> only the files `prisma migrate deploy` loads, so the
// production image can migrate without a full node_modules (ADR 0107).
//
//   node scripts/trace-prisma-cli.mjs <out>
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  symlinkSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'

const require = createRequire(import.meta.url)
const { nodeFileTrace } = require('next/dist/compiled/@vercel/nft')

const out = process.argv[2]
if (!out) {
  console.error('usage: node scripts/trace-prisma-cli.mjs <out>')
  process.exit(64)
}

const root = process.cwd()
const cli = 'node_modules/prisma/build/index.js'
const engines = dirname(
  createRequire(realpathSync(cli)).resolve('@prisma/engines/package.json'),
)
const schemaEngines = readdirSync(engines)
  .filter((name) => name.startsWith('schema-engine-'))
  .map((name) => relative(root, join(engines, name)))
if (schemaEngines.length === 0) throw new Error('no Prisma schema engine found')

// Only `prisma studio`, `prisma dev` and `prisma generate` load these.
const OTHER_COMMANDS =
  /query_compiler_|\/studio\.(js|css)$|@prisma\/(dev\/dist\/(?!state)|query-plan-executor|streams-local)|node_modules\/(mysql2|typescript|@electric-sql)\//

const { fileList } = await nodeFileTrace([cli, 'prisma.config.ts'], {
  base: root,
  ignore: (path) => OTHER_COMMANDS.test(path),
  // Following `require` and `import` is enough, and guessing the paths a
  // minified 2.6 MB bundle builds at runtime takes most of a minute. The
  // files the CLI opens by path are listed below.
  analysis: false,
})

const openedByPath = [
  ...schemaEngines,
  relative(
    root,
    join(dirname(realpathSync(cli)), 'prisma_schema_build_bg.wasm'),
  ),
]

for (const file of new Set([...fileList, ...openedByPath])) {
  const target = join(out, file)
  mkdirSync(dirname(target), { recursive: true })
  if (lstatSync(file).isSymbolicLink()) symlinkSync(readlinkSync(file), target)
  else copyFileSync(file, target)
}
console.log(`prisma cli: ${fileList.size} files copied to ${out}`)
