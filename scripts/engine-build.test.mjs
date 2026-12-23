import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MAGE_ARTIFACT_IDS, PLUGIN_MODULES, XMAGE_VERSION } from "./lib.mjs";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const BASE_MODULES = "Mage.Common,Mage,Mage.Sets,Mage.Server";

// The scripts run from a copy in a temporary repo, with their own home and fork and with stand-ins
// for mvn, java and npm that only log their arguments: ~/.m2, .run and local-server stay untouched.
function sandbox(t, { stamp }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "engine-build-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = (...parts) => {
    const abs = path.join(root, ...parts);
    fs.mkdirSync(abs, { recursive: true });
    return abs;
  };
  const scripts = dir("repo", "scripts");
  for (const file of ["lib.mjs", "build.mjs", "install.mjs"]) {
    fs.copyFileSync(path.join(scriptsDir, file), path.join(scripts, file));
  }

  const fork = dir("fork");
  dir("fork", "Mage.Server.Plugins");
  const git = (...args) => {
    const res = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: fork, encoding: "utf8" });
    assert.equal(res.status, 0, res.stderr);
    return res.stdout.trim();
  };
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "engine");
  const commit = git("rev-parse", "HEAD");

  const home = dir("home");
  for (const id of MAGE_ARTIFACT_IDS) {
    const jarDir = dir("home", ".m2", "repository", "org", "mage", id, XMAGE_VERSION);
    fs.writeFileSync(path.join(jarDir, `${id}-${XMAGE_VERSION}.jar`), "");
  }
  const stampFile = path.join(home, ".m2", "repository", "org", "mage", ".nexus-fork-commit");
  fs.writeFileSync(stampFile, `${stamp === "current" ? commit : stamp}\n`);

  const bin = dir("bin");
  const calls = path.join(root, "mvn-calls.log");
  fs.writeFileSync(calls, "");
  for (const tool of ["mvn", "java", "npm"]) {
    const log = tool === "mvn";
    fs.writeFileSync(path.join(bin, tool), `#!/bin/sh\n${log ? `echo "$*" >> "${calls}"` : ":"}\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, `${tool}.cmd`), `@echo off\r\n${log ? `echo %*>> "${calls}"\r\n` : ""}exit /b 0\r\n`);
  }

  return {
    commit,
    stamp: () => fs.readFileSync(stampFile, "utf8").trim(),
    run(...args) {
      const res = spawnSync(process.execPath, args, {
        cwd: scripts,
        encoding: "utf8",
        env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: home, USERPROFILE: home, NEXUS_FORK_DIR: fork },
      });
      assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
      return fs.readFileSync(calls, "utf8").split(/\r?\n/).map((line) => line.trim())
        .filter((line) => line && !line.includes("Mage.Proxy"));
    },
  };
}

const ENSURE = ["--input-type=module", "-e", "import { ensureMageArtifacts } from './lib.mjs'; ensureMageArtifacts()"];

test("ensureMageArtifacts compiles base and every plugin from scratch when the fork commit moved", (t) => {
  const box = sandbox(t, { stamp: "0123abc" });
  assert.deepEqual(box.run(...ENSURE), [
    `-q -pl ${BASE_MODULES},${PLUGIN_MODULES.join(",")} -am clean install -DskipTests`,
  ]);
  assert.equal(box.stamp(), box.commit);
});

test("ensureMageArtifacts does not run Maven while the stamp matches the fork commit", (t) => {
  const box = sandbox(t, { stamp: "current" });
  assert.deepEqual(box.run(...ENSURE), []);
});

for (const script of ["build.mjs", "install.mjs"]) {
  test(`${script} compiles the engine and its plugins from scratch when the fork commit moved`, (t) => {
    const box = sandbox(t, { stamp: "0123abc" });
    assert.deepEqual(box.run(script), [
      `-q -pl ${BASE_MODULES} -am clean install -DskipTests`,
      `-q -pl ${PLUGIN_MODULES.join(",")} clean install -DskipTests`,
    ]);
    assert.equal(box.stamp(), box.commit);
  });

  test(`${script} stays incremental while the stamp matches the fork commit`, (t) => {
    const box = sandbox(t, { stamp: "current" });
    assert.deepEqual(box.run(script), [
      `-q -pl ${BASE_MODULES} -am install -DskipTests`,
      `-q -pl ${PLUGIN_MODULES.join(",")} install -DskipTests`,
    ]);
  });
}
