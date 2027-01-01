import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mergeLatest } from "./gen-latest.mjs";

const script = path.join(import.meta.dirname, "gen-latest.mjs");
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "latest-"));

const entry = (file) => ({ signature: `sig of ${file}`, url: `https://x/${file}` });
const linux = { "linux-x86_64": entry("a.AppImage") };
const windows = { "windows-x86_64": entry("a-setup.exe") };
const mac = { "darwin-aarch64": entry("a.app.tar.gz") };

test("the Mac fragment is read from the folder of a cross-compiled build", () => {
  const dir = tmp();
  const bundle = path.join(dir, "target", "aarch64-apple-darwin", "release", "bundle");
  fs.mkdirSync(path.join(bundle, "macos"), { recursive: true });
  fs.mkdirSync(path.join(bundle, "dmg"));
  fs.writeFileSync(path.join(bundle, "dmg", "XMage Nexus_0.11.1_aarch64.dmg"), "");
  fs.writeFileSync(path.join(bundle, "macos", "XMage Nexus.app.tar.gz"), "");
  const args = ["--tag", "v0.11.1", "--repo", "o/r", "--target-key", "darwin-aarch64", "--bundle-dir", bundle, "--out", path.join(dir, "out.json")];

  const unsigned = run(...args);
  assert.equal(unsigned.status, 1, "a bundle Tauri did not sign for the updater stops the release");
  assert.match(unsigned.stderr, /sin firma/);

  fs.writeFileSync(path.join(bundle, "macos", "XMage Nexus.app.tar.gz.sig"), "SIGNATURE\n");
  assert.equal(run(...args).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8")), {
    "darwin-aarch64": { signature: "SIGNATURE", url: "https://github.com/o/r/releases/download/v0.11.1/XMage.Nexus.app.tar.gz" },
  });
});

test("a release without Mac has a feed with no Mac entry, not one that points at an older app", () => {
  const latest = mergeLatest({ fragments: [linux, windows], tag: "v0.11.1", notes: "n" });
  assert.equal(latest.version, "0.11.1");
  assert.deepEqual(Object.keys(latest.platforms).sort(), ["linux-x86_64", "windows-x86_64"]);
});

test("Linux and Windows are required", () => {
  assert.throws(() => mergeLatest({ fragments: [linux, mac], tag: "v0.11.1" }), /missing: windows-x86_64/);
  assert.throws(() => mergeLatest({ fragments: [windows, mac], tag: "v0.11.1" }), /missing: linux-x86_64/);
});

test("the Mac joins the published feed and leaves the rest of it as it was", () => {
  const published = mergeLatest({ fragments: [linux, windows], tag: "v0.11.1", notes: "n", now: new Date(0) });
  const latest = mergeLatest({ fragments: [mac], tag: "v0.11.1", notes: "other", published });
  assert.deepEqual(latest, { ...published, platforms: { ...linux, ...windows, ...mac } });
  assert.throws(() => mergeLatest({ fragments: [mac], tag: "v0.11.2", published }), /is for 0\.11\.1, not 0\.11\.2/);
});

test("--merge writes latest.json and removes the fragments, which are not release assets", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "latest-linux-x86_64.json"), JSON.stringify(linux));
  assert.notEqual(run("--merge", dir, "--tag", "v0.11.1", "--notes", "").status, 0);
  assert.ok(!fs.existsSync(path.join(dir, "latest.json")), "nothing to upload when Windows is missing");
  fs.writeFileSync(path.join(dir, "latest-windows-x86_64.json"), JSON.stringify(windows));
  const res = run("--merge", dir, "--tag", "v0.11.1", "--notes", "");
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(fs.readdirSync(dir), ["latest.json"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "latest.json"), "utf8")).notes, "");
});
