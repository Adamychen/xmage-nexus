#!/usr/bin/env node
/**
 * System packages Chromium needs on a GitHub runner, without going through the Ubuntu mirror on
 * every job. The runner image already has every library; all that is ever missing is a handful of
 * font packages (22 MB), and `playwright install-deps` downloads them plus 7 MB of package indexes
 * each time. When azure.archive.ubuntu.com is slow that takes 6 minutes instead of 13 seconds.
 *
 *   plan           asks Playwright what is missing; writes `missing` and `key` to GITHUB_OUTPUT
 *   install <dir>  installs the .deb files of <dir> (an actions/cache path), downloading them
 *                  there first when the cache had none
 *
 * Whatever does not go as expected ends in `playwright install-deps`, so a job can be slow again
 * but never runs without a package it had before. Run it from web/, where Playwright is installed.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PACKAGE = /^[a-z0-9][a-z0-9.+-]*$/;

/** Names in the report of `playwright install-deps --dry-run`, or null when it is not a report. */
export function parseReport(output) {
  if (/^All system dependencies are installed\.$/m.test(output)) return [];
  const lines = output.split(/\r?\n/);
  const start = lines.findIndex((line) => /^Missing system dependencies \(\d+\):$/.test(line));
  if (start === -1) return null;
  const expected = Number(/\d+/.exec(lines[start])[0]);
  const names = lines.slice(start + 1, start + 1 + expected).map((line) => line.trim());
  return names.length === expected && names.every((name) => PACKAGE.test(name)) ? names : null;
}

/** The report also lists installed packages with a newer version; those are left as they are. */
export function notInstalled(names, dpkgOutput) {
  const installed = new Set(
    dpkgOutput.split(/\r?\n/).filter((line) => line.endsWith(" installed")).map((line) => line.split(" ")[0]),
  );
  return names.filter((name) => !installed.has(name));
}

/** Per Ubuntu release (ImageOS is set by the runner image): the same name is another file there. */
export function cacheKey(missing, image = process.env.ImageOS ?? "linux") {
  return `${image}-${createHash("sha256").update([...missing].sort().join("\n")).digest("hex").slice(0, 16)}`;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options });
  return { ok: result.status === 0, stdout: result.stdout ?? "" };
}

function stillMissing(names, exec) {
  if (names.length === 0) return [];
  return notInstalled(names, exec("dpkg-query", ["-W", "-f", "${Package} ${db:Status-Status}\n", ...names]).stdout);
}

/** Packages to install, or null when Playwright's report could not be read. */
export function plan(exec = run) {
  const report = parseReport(exec("npx", ["playwright", "install-deps", "--dry-run", "chromium"]).stdout);
  return report === null ? null : stillMissing(report, exec);
}

function debsIn(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith(".deb")).sort();
}

function download(missing, dir, exec) {
  fs.mkdirSync(dir, { recursive: true });
  const get = () => exec("apt-get", ["download", ...missing], { cwd: dir, stdio: ["ignore", "inherit", "inherit"] }).ok;
  // The image ships the index of the release pocket, where these packages live, so the update is
  // only for the day it does not.
  return get() || (exec("sudo", ["apt-get", "update"]).ok && get());
}

/** Returns how the packages got there: none, cache, download or playwright. */
export function install(missing, dir, exec = run) {
  if (missing !== null) {
    if (missing.length === 0) return "none";
    const cached = debsIn(dir).length > 0;
    if (cached || download(missing, dir, exec)) {
      const debs = debsIn(dir).map((name) => path.join(dir, name));
      const done = exec("sudo", ["dpkg", "-i", ...debs], { stdio: ["ignore", "inherit", "inherit"] }).ok;
      if (done && stillMissing(missing, exec).length === 0) return cached ? "cache" : "download";
    }
    // actions/cache saves whatever is in the directory: a partial download must not become the
    // cache every later job restores.
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("::warning::Falling back to playwright install-deps");
  const full = exec("npx", ["playwright", "install-deps", "chromium"], { stdio: "inherit" });
  if (!full.ok) throw new Error("playwright install-deps failed");
  return "playwright";
}

function main([command, dir]) {
  const missing = plan();
  if (command === "plan") {
    const names = missing === null ? "unknown" : missing.join(" ");
    const lines = `missing=${names}\nkey=${cacheKey(missing ?? [])}\n`;
    process.stdout.write(lines);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, lines);
    return;
  }
  if (command === "install" && dir) {
    console.log(`system packages: ${install(missing, path.resolve(dir))}`);
    return;
  }
  throw new Error("usage: ci-browser-deps.mjs plan | install <dir>");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
