import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBody, mergeAssets } from "./gen-release-body.mjs";

const asset = (name) => ({ name, size: 10 * 1048576 });
const published = [
  asset("XMage.Nexus_0.11.1_x64-setup.exe"),
  asset("XMage.Nexus_0.11.1_amd64.AppImage"),
  asset("nexus-jre-linux-x64.tar.gz"),
  asset("latest.json"),
];
const macFiles = [asset("XMage.Nexus_0.11.1_aarch64.dmg"), asset("XMage.Nexus.app.tar.gz"), asset("latest.json")];

test("a release without Mac says so and where to get a Mac app meanwhile", () => {
  const body = buildBody({ files: published, tag: "v0.11.1", notes: "" });
  assert.match(body, /\*\*macOS \(Apple Silicon\):\*\* the Mac app of this version is not ready yet/);
  assert.match(body, /\]\(https:\/\/github\.com\/Adamychen\/xmage-nexus\/releases\)/);
  assert.doesNotMatch(body, /\| macOS/);
});

test("adding the Mac later gives the same guide as a release that had it from the start", () => {
  const later = buildBody({ files: mergeAssets(published, macFiles), tag: "v0.11.1", notes: "" });
  assert.match(later, /\| macOS \(Apple Silicon\) \| `XMage\.Nexus_0\.11\.1_aarch64\.dmg` \|/);
  assert.match(later, /\| Windows 10\/11 \| `XMage\.Nexus_0\.11\.1_x64-setup\.exe` \|/);
  assert.doesNotMatch(later, /not ready yet/);
  assert.match(later, /The other 3 files/, "a file that is replaced is counted once");
});
