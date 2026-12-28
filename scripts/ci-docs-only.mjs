#!/usr/bin/env node
/**
 * Prints `docs_only=true` when a pull request touches nothing but documentation: files under docs/
 * and Markdown anywhere. web-ci.yml skips the proxy, browser and integration jobs on it. Any other
 * event, any other path and any error print `docs_only=false`, which runs everything.
 *
 * On pull_request the checkout is the merge commit, so its first parent is the base branch and the
 * diff between the two is exactly the pull request (fetch-depth: 2 brings both).
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function isDoc(file) {
  return file.startsWith("docs/") || file.endsWith(".md");
}

export function isDocsOnly(files) {
  return files.length > 0 && files.every(isDoc);
}

/** --no-renames: a source file moved into docs/ has to show up as deleted from where it was. */
export function changedFiles(cwd = process.cwd()) {
  const out = execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], { cwd, encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

export function decide(eventName, listFiles = changedFiles) {
  if (eventName !== "pull_request") return false;
  try {
    return isDocsOnly(listFiles());
  } catch (err) {
    console.error(`::warning::Could not list the changed files, running everything: ${err.message.split("\n")[0]}`);
    return false;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`docs_only=${decide(process.env.GITHUB_EVENT_NAME)}`);
}
