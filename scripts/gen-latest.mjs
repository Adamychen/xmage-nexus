#!/usr/bin/env node
// Emite el fragmento de latest.json del updater para UNA plataforma, a partir
// de los bundles firmados que deja `cargo tauri build` en target/*/bundle.
// Uso:
//   node scripts/gen-latest.mjs --tag v0.1.0 --repo Adamychen/xmage-nexus \
//     --target-key darwin-aarch64 --bundle-dir target/release/bundle \
//     --out latest-darwin-aarch64.json
// El job publish fusiona los fragmentos en latest.json:
//   node scripts/gen-latest.mjs --merge release-assets --tag v0.1.0 --notes "..." \
//     [--published latest.json]
// Linux and Windows are required; the Mac may be missing. Then the feed has no Mac entry at
// all, which the updater of an installed Mac app reads as "nothing for me" and starts as
// usual. It never points the Mac at an older bundle: the feed has one version for everybody,
// so that Mac would install the old app, see the new version again and update for ever.
// --published adds the Mac to the feed of a release that went out without it.

import fs from 'node:fs'
import path from 'node:path'

function argValue(args, name) {
  const i = args.indexOf(name)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined
}

function walk(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
}

const REQUIRED = ['linux-x86_64', 'windows-x86_64']

export function mergeLatest({ fragments, tag, notes = '', published = null, now = new Date() }) {
  const version = tag.replace(/^v/, '')
  if (published && published.version !== version) {
    throw new Error(`the published latest.json is for ${published.version}, not ${version}`)
  }
  const platforms = Object.assign({}, published?.platforms, ...fragments)
  const missing = REQUIRED.filter((key) => !platforms[key])
  if (missing.length) throw new Error(`updater fragments missing: ${missing.join(', ')}`)
  return {
    version,
    notes: published?.notes ?? notes,
    pub_date: published?.pub_date ?? now.toISOString(),
    platforms,
  }
}

function merge(args) {
  const dir = path.resolve(argValue(args, '--merge'))
  const publishedFile = argValue(args, '--published')
  const fragmentFiles = fs.readdirSync(dir).filter((f) => /^latest-.*\.json$/.test(f)).map((f) => path.join(dir, f))
  const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
  const latest = mergeLatest({
    fragments: fragmentFiles.map(readJson),
    tag: argValue(args, '--tag'),
    notes: argValue(args, '--notes'),
    published: publishedFile ? readJson(publishedFile) : null,
  })
  fs.writeFileSync(path.join(dir, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`)
  for (const file of fragmentFiles) fs.rmSync(file)
  console.log(`latest.json: ${Object.keys(latest.platforms).sort().join(',')}`)
}

function main() {
  const args = process.argv.slice(2)
  if (args.includes('--merge')) return merge(args)
  const tag = argValue(args, '--tag')
  const repo = argValue(args, '--repo') ?? 'Adamychen/xmage-nexus'
  const targetKey = argValue(args, '--target-key')
  const bundleDir = path.resolve(argValue(args, '--bundle-dir') ?? 'target/release/bundle')
  const out = path.resolve(argValue(args, '--out') ?? `latest-${targetKey}.json`)
  if (!tag || !targetKey) {
    console.error('faltan --tag y/o --target-key')
    process.exit(1)
  }
  const files = walk(bundleDir).map((f) => path.basename(f))
  const os = targetKey.split('-')[0]
  const suffixes = {
    darwin: ['.app.tar.gz'],
    linux: ['.AppImage.tar.gz', '.AppImage'],
    windows: ['.nsis.zip', '-setup.exe'],
  }[os] || []
  let archive
  for (const suffix of suffixes) {
    archive = files.find((f) => f.endsWith(suffix))
    if (archive) break
  }
  if (!archive) {
    console.error(`sin bundle de updater en ${bundleDir} (${files.join(', ')})`)
    process.exit(1)
  }
  const sigFile = walk(bundleDir).find((f) => f.endsWith(`${archive}.sig`))
  if (!sigFile) {
    console.error(`sin firma ${archive}.sig en ${bundleDir}`)
    process.exit(1)
  }
  const partial = {
    [targetKey]: {
      signature: fs.readFileSync(sigFile, 'utf8').trim(),
      url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(archive.replace(/ /g, '.'))}`,
    },
  }
  fs.writeFileSync(out, `${JSON.stringify(partial, null, 2)}\n`)
  console.log(`${targetKey}: ${archive} → ${out}`)
}

if (import.meta.main) main()
