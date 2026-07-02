#!/usr/bin/env tsx
/**
 * tools/prisma-merge/index.ts
 *
 * Guardrail: prisma/schema.prisma is the single source of truth for Prisma CLI
 * (generate, validate, migrate). This script fails if stray .prisma files
 * reappear and create a dual-source layout.
 *
 * Future R2 domain split (see doc/adr/002-prisma-split.md) must reintroduce
 * fragments together with an explicit merge/migrate workflow — not merged.prisma
 * checked into git as a second canon.
 */

import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const ROOT = path.resolve(__dirname, '../..')
const PRISMA_DIR = path.join(ROOT, 'prisma')
const CANONICAL = path.join(PRISMA_DIR, 'schema.prisma')

function main() {
  if (!fs.existsSync(CANONICAL)) {
    console.error('❌ Missing canonical schema: prisma/schema.prisma')
    process.exit(1)
  }

  const prismaFiles = fs
    .readdirSync(PRISMA_DIR)
    .filter((name) => name.endsWith('.prisma'))
    .sort()

  const extras = prismaFiles.filter((name) => name !== 'schema.prisma')
  if (extras.length > 0) {
    console.error('❌ Unexpected .prisma files (single-source canon is schema.prisma only):')
    for (const file of extras) {
      console.error(`   - prisma/${file}`)
    }
    process.exit(1)
  }

  const content = fs.readFileSync(CANONICAL, 'utf-8')
  const modelCount = (content.match(/^model \w+/gm) || []).length
  const enumCount = (content.match(/^enum \w+/gm) || []).length

  console.log(`✅ Prisma schema canon OK: prisma/schema.prisma`)
  console.log(`   ${modelCount} models, ${enumCount} enums`)
}

main()
