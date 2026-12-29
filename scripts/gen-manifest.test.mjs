import { test } from "node:test";
import assert from "node:assert/strict";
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

const script = path.join(import.meta.dirname, "gen-manifest.mjs");

function generate(files, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-"));
  for (const file of files) fs.writeFileSync(path.join(dir, file), file);
  const out = path.join(dir, "components-manifest.json");
  const res = spawnSync(process.execPath, [script, "--tag", "v0.11.1", "--repo", "o/r", "--dir", dir, "--out", out, ...args], { encoding: "utf8" });
  return { ...res, components: res.status === 0 ? JSON.parse(fs.readFileSync(out, "utf8")).components : null };
}

const TARBALLS = ["jre", "server", "proxy", "proxy-xdhs"].flatMap((name) =>
  ["linux-x64", "win-x64", "mac-arm64"].map((target) => `nexus-${name}-${target}.tar.gz`));

// The installed launchers read the manifest of releases/latest and cannot start when their own
// target is missing from it, so a release that leaves one out must not go out.
test("a release manifest covers every system, or there is no release", () => {
  const { components, stderr } = generate(TARBALLS);
  assert.ok(components, stderr);
  for (const [name, targets] of Object.entries(components)) {
    assert.deepEqual(Object.keys(targets).sort(), ["linux-x64", "mac-arm64", "win-x64"], name);
  }
  for (const missing of ["nexus-jre-mac-arm64.tar.gz", "nexus-server-win-x64.tar.gz"]) {
    const res = generate(TARBALLS.filter((file) => file !== missing));
    assert.equal(res.status, 1);
    assert.match(res.stderr, new RegExp(`missing: ${missing}`));
  }
});

test("a local manifest (--base-url) may cover one system only", () => {
  const { components, stderr } = generate(["nexus-server-win-x64.tar.gz"], "--base-url", "file:///x");
  assert.ok(components, stderr);
  assert.deepEqual(Object.keys(components), ["server"]);
});
