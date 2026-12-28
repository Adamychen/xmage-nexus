import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { changedFiles, decide, isDocsOnly } from "./ci-docs-only.mjs";

test("only docs/ and Markdown count as documentation", () => {
  assert.equal(isDocsOnly(["docs/specs/board.md", "docs/media/board.png", "readme.md", "Mage.Proxy/README.md"]), true);
  for (const file of [
    "web/src/App.tsx",
    "web/e2e/draft.spec.ts",
    "Mage.Proxy/src/main/java/org/mage/proxy/ProxyClient.java",
    ".github/workflows/web-ci.yml",
    "site/index.html",
    "web/package.json",
    "web/docs/notes.txt",
    "LICENSE.txt",
  ]) {
    assert.equal(isDocsOnly(["readme.md", file]), false, file);
  }
});

test("an empty diff runs everything", () => {
  assert.equal(isDocsOnly([]), false);
});

test("only a pull request can skip jobs", () => {
  const docs = () => ["readme.md"];
  assert.equal(decide("pull_request", docs), true);
  for (const event of ["push", "merge_group", "workflow_dispatch", undefined]) {
    assert.equal(decide(event, docs), false, String(event));
  }
});

test("a diff that cannot be read runs everything", (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(decide("pull_request", () => { throw new Error("bad revision"); }), false);
});

test("the diff is the pull request alone, and a file moved into docs/ still counts as code", (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "docs-only-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "pipe" });
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), text);
  };
  const commit = (message) => { git("add", "-A"); git("commit", "-qm", message); };
  git("init", "-qb", "master");
  write("web/tool.ts", "export const tool = 1\n");
  write("readme.md", "one\n");
  commit("base");
  git("checkout", "-qb", "pr");
  write("docs/plan ñ.md", "plan\n");
  commit("docs");
  git("checkout", "-q", "master");
  write("web/other.ts", "export const other = 1\n");
  commit("someone else merged code");
  git("merge", "-q", "--no-ff", "-m", "merge", "pr");
  assert.deepEqual(changedFiles(repo), ["docs/plan ñ.md"]);

  git("checkout", "-qb", "move");
  git("mv", "web/tool.ts", "docs/tool.ts");
  git("commit", "-qm", "move");
  assert.deepEqual(changedFiles(repo).sort(), ["docs/tool.ts", "web/tool.ts"]);
  assert.equal(isDocsOnly(changedFiles(repo)), false);
});
