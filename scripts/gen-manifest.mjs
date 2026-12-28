#!/usr/bin/env node
// Genera components-manifest.json (+ latest.json para el updater) a partir de
// los tarballs de componentes empaquetados por modules.yml / release.yml.
// Uso:
//   node scripts/gen-manifest.mjs --tag v0.1.0 --repo Adamychen/xmage-nexus \
//     --dir /tmp/artifacts --out components-manifest.json
//   (--base-url para desarrollo local con tarballs file://; there a partial set is fine)
//
// A release manifest always covers every target. A launcher that is already installed reads
// the manifest of releases/latest and cannot start when its own target is missing from it:
// it takes the release name as installed and then finds no files. So a missing Linux or
// Windows tarball is an error, and missing Mac ones are replaced (--fallback, see
// macFallback), because the Mac machine is the one GitHub often cannot give.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { XMAGE_VERSION } from './lib.mjs'

export const XMAGE_RELEASE = `${XMAGE_VERSION}-V1`

const COMPONENTS = ['jre', 'server', 'proxy', 'proxy-xdhs']
const TARGETS = ['linux-x64', 'win-x64', 'mac-arm64']
const MAC = 'mac-arm64'

function argValue(args, name) {
  const i = args.indexOf(name)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined
}

function gitSha() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

export function readForkSha(dir) {
  for (const target of TARGETS) {
    const full = path.join(dir, `nexus-server-${target}.tar.gz`)
    if (!fs.existsSync(full)) continue
    try {
      const version = JSON.parse(execFileSync('tar', ['-xzOf', full, './version.json'], { encoding: 'utf8' }))
      if (typeof version.forkSha === 'string' && version.forkSha) return version.forkSha
    } catch {
      continue
    }
  }
  return 'unknown'
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function jreModules(jreTarball) {
  const text = execFileSync('tar', ['-xzOf', path.basename(jreTarball), './release'], {
    cwd: path.dirname(jreTarball),
    encoding: 'utf8',
  })
  return (text.match(/^MODULES="([^"]*)"/m)?.[1] ?? '').split(' ').filter(Boolean)
}

/**
 * Manifest entries for the Mac components this build could not make. The server and the proxy
 * are Java and their tarballs hold the same files on every system (the only native library,
 * sqlite-jdbc, carries all of them in one jar), so the Mac reads the Linux ones. The runtime
 * is native: it comes from the last published manifest, whose tarball `fallbackDir` holds next
 * to it, and only if it has every Java module this engine needs.
 */
export function macFallback(components, dir, fallbackDir) {
  const filled = []
  for (const name of COMPONENTS) {
    if (components[name]?.[MAC]) continue
    if (name !== 'jre') {
      if (!components[name]?.['linux-x64']) continue
      components[name][MAC] = components[name]['linux-x64']
      filled.push(name)
      continue
    }
    const previous = JSON.parse(fs.readFileSync(path.join(fallbackDir, 'components-manifest.json'), 'utf8'))
    const entry = previous.components?.jre?.[MAC]
    if (!entry) throw new Error('the last published manifest has no Mac runtime to reuse')
    const tarball = path.join(fallbackDir, `nexus-jre-${MAC}.tar.gz`)
    if (sha256(tarball) !== entry.sha256) throw new Error('the reused Mac runtime does not match its published sha256')
    const has = new Set(jreModules(tarball))
    const lacks = jreModules(path.join(dir, 'nexus-jre-linux-x64.tar.gz')).filter((m) => !has.has(m))
    if (lacks.length) throw new Error(`the last Mac runtime lacks the Java modules ${lacks.join(', ')}: this release needs its Mac build`)
    components.jre = { ...components.jre, [MAC]: entry }
    filled.push(name)
  }
  return filled
}

export function missingEntries(components) {
  return COMPONENTS.flatMap((name) =>
    TARGETS.filter((target) => !components[name]?.[target]).map((target) => `nexus-${name}-${target}.tar.gz`))
}

function main() {
  const args = process.argv.slice(2)
  const tag = argValue(args, '--tag')
  const repo = argValue(args, '--repo') ?? 'Adamychen/xmage-nexus'
  const dir = path.resolve(argValue(args, '--dir') ?? '.')
  const out = path.resolve(argValue(args, '--out') ?? 'components-manifest.json')
  const xmage = argValue(args, '--xmage') ?? XMAGE_RELEASE
  const fallbackDir = argValue(args, '--fallback')
  const local = args.includes('--base-url')
  const baseUrl =
    argValue(args, '--base-url') ?? `https://github.com/${repo}/releases/download/${tag}`
  if (!tag) {
    console.error('falta --tag (p. ej. v0.1.0)')
    process.exit(1)
  }
  const release = tag.startsWith('v') ? tag.slice(1) : tag
  const components = {}
  let files = 0
  for (const name of COMPONENTS) {
    const perTarget = {}
    for (const target of TARGETS) {
      const file = `nexus-${name}-${target}.tar.gz`
      const full = path.join(dir, file)
      if (!fs.existsSync(full)) continue
      perTarget[target] = {
        url: `${baseUrl}/${file}`,
        sha256: sha256(full),
        bytes: fs.statSync(full).size,
      }
      files++
    }
    if (Object.keys(perTarget).length) components[name] = perTarget
  }
  if (!files) {
    console.error(`sin tarballs nexus-*-*.tar.gz en ${dir}`)
    process.exit(1)
  }
  if (!local) {
    let missing = missingEntries(components)
    if (missing.length && fallbackDir && missing.every((file) => file.endsWith(`-${MAC}.tar.gz`))) {
      console.log(`Mac components reused: ${macFallback(components, dir, path.resolve(fallbackDir)).join(', ')}`)
      missing = missingEntries(components)
    }
    if (missing.length) {
      console.error(`incomplete release, missing: ${missing.join(', ')}`)
      process.exit(1)
    }
  }
  const manifest = {
    schema: 1,
    release,
    xmage,
    git_sha: gitSha(),
    fork_sha: readForkSha(dir),
    min_launcher: '0.1.0',
    components,
  }
  fs.writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`manifiesto ${release}: ${files} ficheros → ${out}`)
}

if (import.meta.main) main()
