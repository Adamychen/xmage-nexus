#!/usr/bin/env node
// Fails unless every native file of a Java runtime is an arm64 macOS one with an intact code
// signature: an Apple Silicon Mac kills a binary that has none, or whose bytes changed after it
// was signed. It reads the files itself, because the runtime is linked on Linux, where Apple's
// lipo and codesign do not exist. It does not say who signed them.
//
//   node scripts/check-mac-runtime.mjs staging-mac/jre

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const MACH_O = [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe]
const ARM64 = 0x0100000c
const LC_CODE_SIGNATURE = 0x1d
const CODE_DIRECTORY = 0xfade0c02
const SHA256 = 2

/** What is wrong with a native file, or null; undefined when it is not a native file. */
export function machOProblem(file) {
  if (file.length < 32) return undefined
  const magic = file.readUInt32BE(0)
  if (magic === 0x7f454c46 || file.readUInt16BE(0) === 0x4d5a) return 'a Linux or Windows binary'
  if (!MACH_O.includes(magic)) return undefined
  if (magic !== 0xcffaedfe || file.readUInt32LE(4) !== ARM64) return 'not arm64'

  let command = 32
  let signature = 0
  for (let left = file.readUInt32LE(16); left > 0; left--) {
    if (file.readUInt32LE(command) === LC_CODE_SIGNATURE) signature = file.readUInt32LE(command + 8)
    command += file.readUInt32LE(command + 4)
  }
  if (!signature) return 'not signed'

  // The signature is a list of blobs; a code directory holds one hash per page of the file.
  for (let i = file.readUInt32BE(signature + 8) - 1; i >= 0; i--) {
    const blob = file.subarray(signature + file.readUInt32BE(signature + 12 + i * 8 + 4))
    if (blob.readUInt32BE(0) !== CODE_DIRECTORY || blob[37] !== SHA256) continue
    const hashes = blob.readUInt32BE(16)
    const pages = blob.readUInt32BE(28)
    const end = blob.readUInt32BE(32)
    const pageSize = 2 ** blob[39]
    for (let page = 0; page < pages; page++) {
      const bytes = file.subarray(page * pageSize, Math.min((page + 1) * pageSize, end))
      const expected = blob.subarray(hashes + page * blob[36], hashes + (page + 1) * blob[36])
      if (!crypto.createHash('sha256').update(bytes).digest().equals(expected)) return 'changed after it was signed'
    }
    return null
  }
  return 'signed without sha256 hashes'
}

export function checkRuntime(dir) {
  const problems = []
  let checked = 0
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const file = path.join(entry.parentPath, entry.name)
    const problem = machOProblem(fs.readFileSync(file))
    if (problem === undefined) continue
    checked++
    if (problem) problems.push(`${path.relative(dir, file)}: ${problem}`)
  }
  if (!checked) problems.push(`no native files under ${dir}`)
  return { checked, problems }
}

function main() {
  const { checked, problems } = checkRuntime(path.resolve(process.argv[2]))
  if (problems.length) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log(`${checked} native files, all arm64 with an intact signature`)
}

if (import.meta.main) main()
