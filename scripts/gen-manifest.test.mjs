import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { XMAGE_RELEASE, readForkSha } from "./gen-manifest.mjs";

test("manifest xmage release is the engine version with its release suffix", () => {
  assert.equal(XMAGE_RELEASE, "1.4.64-V1");
});

function tarballWithVersion(dir, target, version) {
  const src = fs.mkdtempSync(path.join(dir, "src-"));
  fs.writeFileSync(path.join(src, "version.json"), JSON.stringify(version));
  execFileSync("tar", ["-czf", path.join(dir, `nexus-server-${target}.tar.gz`), "-C", src, "."]);
}

test("manifest records the fork commit read from the server tarball version.json", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manifest-"));
  tarballWithVersion(dir, "linux-x64", { schema: 1, forkSha: "0123456789abcdef0123456789abcdef01234567" });
  assert.equal(readForkSha(dir), "0123456789abcdef0123456789abcdef01234567");
});

test("manifest fork commit is unknown when no tarball carries one (older releases)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manifest-"));
  tarballWithVersion(dir, "linux-x64", { schema: 1, gitSha: "abc1234" });
  assert.equal(readForkSha(dir), "unknown");
  assert.equal(readForkSha(fs.mkdtempSync(path.join(os.tmpdir(), "empty-"))), "unknown");
});

// A release manifest. The installed launchers read the one of releases/latest and cannot start
// when their own target is missing from it, so a release without the Mac machine still has to
// give the Mac a complete set.
const script = path.join(import.meta.dirname, "gen-manifest.mjs");
const REPO = "https://github.com/o/r/releases/download";

function component(dir, name, target, files = { "content.txt": `${name} ${target}` }) {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), "component-"));
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(src, file), text);
  const tarball = `nexus-${name}-${target}.tar.gz`;
  execFileSync("tar", ["-czf", tarball, "-C", path.relative(dir, src).replaceAll("\\", "/"), "."], { cwd: dir });
}

const jre = (dir, target, modules) => component(dir, "jre", target, { release: `JAVA_VERSION="17.0.21"\nMODULES="${modules}"\n` });

/** Tarballs of a release: every target but the Mac, whose proxy-xdhs is made on Linux. */
function releaseWithoutMac(modules = "java.base java.sql") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-"));
  for (const target of ["linux-x64", "win-x64"]) {
    jre(dir, target, modules);
    for (const name of ["server", "proxy", "proxy-xdhs"]) component(dir, name, target);
  }
  component(dir, "proxy-xdhs", "mac-arm64");
  return dir;
}

function generate(dir, ...args) {
  const out = path.join(dir, "components-manifest.json");
  const res = spawnSync(process.execPath, [script, "--tag", "v0.11.1", "--repo", "o/r", "--dir", dir, "--out", out, ...args], { encoding: "utf8" });
  return { ...res, components: res.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")).components : null };
}

/** What release.yml fetches when the Mac machine gave nothing: the last manifest and its runtime. */
function lastPublished(modules = "java.base java.sql java.desktop") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "last-"));
  jre(dir, "mac-arm64", modules);
  const sha256 = crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, "nexus-jre-mac-arm64.tar.gz"))).digest("hex");
  const entry = { url: `${REPO}/v0.11.0/nexus-jre-mac-arm64.tar.gz`, sha256, bytes: 1 };
  fs.writeFileSync(path.join(dir, "components-manifest.json"), JSON.stringify({ components: { jre: { "mac-arm64": entry } } }));
  return { dir, entry };
}

test("without the Mac tarballs, the Mac reads the Linux Java and the last published runtime", () => {
  const { dir: fallback, entry } = lastPublished();
  const { components, stderr } = generate(releaseWithoutMac(), "--fallback", fallback);
  assert.ok(components, stderr);
  assert.deepEqual(components.server["mac-arm64"], components.server["linux-x64"]);
  assert.deepEqual(components.proxy["mac-arm64"], components.proxy["linux-x64"]);
  assert.deepEqual(components.jre["mac-arm64"], entry);
  assert.equal(components["proxy-xdhs"]["mac-arm64"].url, `${REPO}/v0.11.1/nexus-proxy-xdhs-mac-arm64.tar.gz`);
  for (const [name, targets] of Object.entries(components)) {
    assert.deepEqual(Object.keys(targets).sort(), ["linux-x64", "mac-arm64", "win-x64"], name);
  }
});

test("with every Mac tarball the fallback is not read", () => {
  const dir = releaseWithoutMac();
  jre(dir, "mac-arm64", "java.base java.sql");
  for (const name of ["server", "proxy"]) component(dir, name, "mac-arm64");
  const { components, stderr } = generate(dir, "--fallback", path.join(dir, "not-there"));
  assert.ok(components, stderr);
  assert.equal(components.jre["mac-arm64"].url, `${REPO}/v0.11.1/nexus-jre-mac-arm64.tar.gz`);
});

test("a manifest that would leave a system without components is refused", () => {
  const noFallback = generate(releaseWithoutMac());
  assert.equal(noFallback.status, 1);
  assert.match(noFallback.stderr, /missing: nexus-jre-mac-arm64\.tar\.gz/);

  const dir = releaseWithoutMac();
  fs.rmSync(path.join(dir, "nexus-server-win-x64.tar.gz"));
  const noWindows = generate(dir, "--fallback", lastPublished().dir);
  assert.equal(noWindows.status, 1, "only the Mac can be made up for");
  assert.match(noWindows.stderr, /missing: .*nexus-server-win-x64\.tar\.gz/);
});

test("the last Mac runtime is refused when it lacks a Java module or is not the published file", () => {
  const lacking = generate(releaseWithoutMac("java.base java.sql jdk.new"), "--fallback", lastPublished().dir);
  assert.equal(lacking.status, 1);
  assert.match(lacking.stderr, /lacks the Java modules jdk\.new/);

  const { dir } = lastPublished();
  jre(dir, "mac-arm64", "java.base java.sql java.desktop java.other");
  const tampered = generate(releaseWithoutMac(), "--fallback", dir);
  assert.equal(tampered.status, 1);
  assert.match(tampered.stderr, /sha256/);
});

test("a local manifest (--base-url) may cover one system only", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-"));
  component(dir, "server", "win-x64");
  const { components, stderr } = generate(dir, "--base-url", "file:///x");
  assert.ok(components, stderr);
  assert.deepEqual(Object.keys(components), ["server"]);
});
