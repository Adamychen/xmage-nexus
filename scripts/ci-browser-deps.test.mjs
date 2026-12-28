import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cacheKey, install, notInstalled, parseReport, plan } from "./ci-browser-deps.mjs";

const REPORT = "Missing system dependencies (3):\n  fonts-unifont\n  libpango-1.0-0\n  xfonts-utils\n";

/** A runner with the given packages installed; records the commands it was asked to run. */
function fakeRunner({ installed = [], report = REPORT, downloads = true, dpkgWorks = true } = {}) {
  const have = new Set(installed);
  const calls = [];
  const exec = (command, args, options = {}) => {
    const line = [command, ...args].join(" ");
    calls.push(line);
    if (line.includes("--dry-run")) return { ok: false, stdout: report };
    if (command === "dpkg-query") {
      const names = args.slice(3);
      return { ok: true, stdout: names.filter((n) => have.has(n)).map((n) => `${n} installed`).join("\n") };
    }
    if (command === "apt-get") {
      const names = args.slice(1);
      const got = downloads ? names : names.slice(0, 1);
      for (const name of got) fs.writeFileSync(path.join(options.cwd, `${name}_1_all.deb`), "");
      return { ok: downloads, stdout: "" };
    }
    if (line.startsWith("sudo dpkg -i")) {
      if (dpkgWorks) for (const deb of args.slice(2)) have.add(path.basename(deb).split("_")[0]);
      return { ok: dpkgWorks, stdout: "" };
    }
    return { ok: true, stdout: "" };
  };
  return { exec, calls };
}

function tempDir(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "browser-deps-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return path.join(root, "debs");
}

test("the report of playwright install-deps --dry-run is read whole or not at all", () => {
  assert.deepEqual(parseReport(REPORT), ["fonts-unifont", "libpango-1.0-0", "xfonts-utils"]);
  assert.deepEqual(parseReport("All system dependencies are installed.\n"), []);
  assert.equal(parseReport(""), null);
  assert.equal(parseReport("'apt-get install -s' exited with code 100"), null);
  assert.equal(parseReport("Missing system dependencies (3):\n  fonts-unifont\n"), null, "a cut report is not trusted");
  assert.equal(parseReport("Missing system dependencies (1):\n  ; rm -rf /\n"), null);
});

test("a package that is installed but could be newer is not missing", () => {
  assert.deepEqual(notInstalled(["a", "b", "c"], "a installed\nb config-files\n"), ["b", "c"]);
  assert.deepEqual(plan(fakeRunner({ installed: ["libpango-1.0-0"] }).exec), ["fonts-unifont", "xfonts-utils"]);
});

test("the cache key follows the list of packages and the Ubuntu release", () => {
  assert.equal(cacheKey(["a", "b"]), cacheKey(["b", "a"]));
  assert.notEqual(cacheKey(["a", "b"]), cacheKey(["a"]));
  assert.notEqual(cacheKey(["a"], "ubuntu26"), cacheKey(["a"], "ubuntu28"), "another Ubuntu release is another cache");
});

test("nothing missing runs nothing", (t) => {
  const { exec, calls } = fakeRunner();
  assert.equal(install([], tempDir(t), exec), "none");
  assert.deepEqual(calls, []);
});

test("a cache miss downloads only the missing packages and leaves them for the cache", (t) => {
  const dir = tempDir(t);
  const { exec, calls } = fakeRunner();
  assert.equal(install(["fonts-unifont", "xfonts-utils"], dir, exec), "download");
  assert.equal(calls[0], "apt-get download fonts-unifont xfonts-utils");
  assert.ok(!calls.some((c) => c.includes("apt-get update")), "no index is downloaded");
  assert.equal(fs.readdirSync(dir).length, 2);
});

test("a cache hit never touches the mirror", (t) => {
  const dir = tempDir(t);
  install(["fonts-unifont"], dir, fakeRunner().exec);
  const { exec, calls } = fakeRunner();
  assert.equal(install(["fonts-unifont"], dir, exec), "cache");
  assert.ok(!calls.some((c) => c.includes("apt-get")), calls.join("\n"));
});

test("anything unexpected falls back to playwright install-deps and leaves nothing to cache", (t) => {
  t.mock.method(console, "log", () => {});
  const FULL = "npx playwright install-deps chromium";
  const cases = {
    "unreadable report": [null, {}],
    "failed download": [["fonts-unifont", "xfonts-utils"], { downloads: false }],
    "dpkg fails": [["fonts-unifont"], { dpkgWorks: false }],
  };
  for (const [name, [missing, options]] of Object.entries(cases)) {
    const dir = tempDir(t);
    const { exec, calls } = fakeRunner(options);
    assert.equal(install(missing, dir, exec), "playwright", name);
    assert.equal(calls.at(-1), FULL, name);
    assert.ok(!fs.existsSync(dir), `${name}: no partial directory is left`);
  }
});

test("a cached set that no longer covers what is missing falls back too", (t) => {
  t.mock.method(console, "log", () => {});
  const dir = tempDir(t);
  install(["fonts-unifont"], dir, fakeRunner().exec);
  assert.equal(install(["fonts-unifont", "fonts-new"], dir, fakeRunner().exec), "playwright");
});
