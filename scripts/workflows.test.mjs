import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webCi = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "web-ci.yml"), "utf8");

function jobBlock(yml, name) {
  const lines = yml.split(/\r?\n/);
  const start = lines.indexOf(`  ${name}:`);
  if (start === -1) return null;
  let end = start + 1;
  while (end < lines.length && !/^  \S/.test(lines[end])) end++;
  return lines.slice(start + 1, end).join("\n");
}

function needsOf(yml, name) {
  const block = jobBlock(yml, name);
  assert.ok(block !== null, `job ${name} exists`);
  const m = block.match(/^ {4}needs:\s*(?:\[([^\]]*)\]|(\S+))/m);
  return m ? (m[1] ?? m[2]).split(",").map((s) => s.trim()).filter(Boolean) : [];
}

// integration used to wait for web and proxy. That was never a data dependency, only a cheaper
// red: it skipped the stack build when the basics failed. It cost 4.5 min of waiting on every
// run and made this job the critical path (8.0 min of work finishing at 12.4 on run 43455026794,
// with the e2e done at 9.4), to save free runner minutes on the ~1 run in 10 where web or proxy
// fail. What has to stay true is that the job can start cold, so this guards that instead.
// changes is the exception for every heavy job: it takes seconds and decides whether they run at all.
test("integration starts cold: it waits only for changes, and nothing it reads comes from another job", () => {
  assert.deepEqual(needsOf(webCi, "integration"), ["changes"]);
  const block = jobBlock(webCi, "integration");
  assert.ok(block !== null, "job integration exists");
  assert.doesNotMatch(block.replace(/^ {4}if: .*$/m, ""), /needs\./, "integration reads no other job's outputs");
  assert.doesNotMatch(block, /download-artifact/, "integration downloads no other job's artifacts");
  assert.match(block, /node scripts\/build\.mjs/,
    "integration builds the stack itself (ensureMageArtifacts installs org.mage from the fork)");
});

test("e2e-fake shards wait only for changes (intentional: they run in parallel with the rest)", () => {
  assert.deepEqual(needsOf(webCi, "e2e-fake"), ["changes"]);
});

function webJobSteps(yml) {
  return jobBlock(yml, "web") || "";
}

test("the web job runs the node tests of scripts/ (dashboard and CI helpers)", () => {
  assert.match(webJobSteps(webCi), /run: node --test scripts\/\*\.test\.mjs/);
});

// actions/deploy-pages#451: uploading and deploying in the same job intermittently fails with
// "Found 0 artifact(s)" ~300 ms after a successful upload (2 of 4 runs on 2026-11-20). The Pages
// docs recommend a dedicated deploy job, and re-running only that job does not upload a second
// artifact (deploy-pages#338).
test("Pages uploads in the build job and deploys from a separate job that waits for it", () => {
  const pages = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "pages.yml"), "utf8");
  const build = jobBlock(pages, "build");
  const deploy = jobBlock(pages, "deploy");
  assert.ok(build !== null && deploy !== null, "jobs build and deploy exist");
  assert.match(build, /uses: actions\/upload-pages-artifact@v/, "the build job uploads the site");
  assert.doesNotMatch(build, /actions\/deploy-pages/, "the build job never deploys");
  assert.match(deploy, /^ {4}needs: build$/m, "the deploy waits for the upload");
  assert.match(deploy, /^ {4}if: \$\{\{ !cancelled\(\) \}\}$/m,
    "a red layer fails the build job but must not skip the deploy");
  assert.match(deploy, /environment:\n {6}name: github-pages/);
  assert.match(deploy, /pages: write/);
  assert.match(deploy, /id-token: write/);
});

// The nightly asks the API for the Web client CI run of its own commit and takes its verdict when
// it is green (scripts/dashboard-ci.mjs). Without the read-only actions scope and the token on the
// step, that call just fails and the suite runs here, so the wiring is pinned instead of silently
// falling back to the 50 min it was meant to save.
test("the dashboard step can read the Web client CI run of this commit", () => {
  const pages = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "pages.yml"), "utf8");
  const on = pages.slice(0, pages.indexOf("\nconcurrency:"));
  assert.match(on, /^ {2}actions: read$/m, "the workflow token may list runs of other workflows");
  const build = jobBlock(pages, "build");
  const lines = build.split(/\r?\n/);
  const idx = lines.findIndex((l) => l.includes("- name: Generate dashboard (lightweight layers)"));
  assert.ok(idx !== -1, "the dashboard step exists");
  const end = lines.findIndex((l, i) => i > idx && /\s*- name: /.test(l));
  const step = lines.slice(idx, end === -1 ? lines.length : end).join("\n");
  assert.match(step, /GITHUB_TOKEN: \$\{\{ github\.token \}\}/, "the step gets the token to ask with");
});

test("TST-4: the nightly integration steps run without continue-on-error", () => {
  const pages = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "pages.yml"), "utf8");
  const build = jobBlock(pages, "build");
  assert.ok(build !== null, "build job exists");
  const lines = build.split(/\r?\n/);
  const stepStarts = [];
  for (let i = 0; i < lines.length; i++) {
    if (/\s*- name: /.test(lines[i])) stepStarts.push(i);
  }
  for (const step of ["Integration (real stack, nightly only)", "Re-record golden frames (nightly only)", "Validate re-recorded frames (nightly only)"]) {
    const idx = stepStarts.find((i) => lines[i].includes(step));
    assert.ok(idx !== undefined, `step ${step} exists`);
    const end = stepStarts.find((i) => i > idx) ?? lines.length;
    const block = lines.slice(idx, end).join("\n");
    assert.doesNotMatch(block, /continue-on-error:\s*true/, `${step} must not swallow failures`);
  }
});

// The fake e2e runs in two lanes (web/playwright.config.ts HEAVY_SPECS): e2e-fake takes
// everything but the heavy specs, e2e-fake-heavy takes only them. If the two drift apart, specs stop
// running in CI and nothing else notices, so this pins them to the same constant.
const pwConfig = fs.readFileSync(path.join(repoRoot, "web", "playwright.config.ts"), "utf8");

function heavySpecs() {
  const m = pwConfig.match(/^const HEAVY_SPECS = \[([^\]]*)\]/m);
  assert.ok(m, "web/playwright.config.ts declares HEAVY_SPECS");
  return m[1].split(",").map((s) => s.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean);
}

test("every heavy spec names a file that exists", () => {
  const specs = heavySpecs();
  assert.ok(specs.length > 0, "HEAVY_SPECS is not empty");
  for (const glob of specs) {
    assert.match(glob, /^\*\*\//, `${glob} is a **/ glob, so it matches wherever testDir points`);
    const file = path.join(repoRoot, "web", "e2e", glob.replace("**/", ""));
    assert.ok(fs.existsSync(file), `${glob} exists (${file})`);
  }
});

test("the two lanes split the suite on the same constant, so no spec falls out of CI", () => {
  assert.match(pwConfig, /testIgnore:\s*LANE === 'light' \? HEAVY_SPECS : undefined/,
    "the light lane ignores exactly HEAVY_SPECS");
  assert.match(pwConfig, /testMatch:\s*LANE === 'heavy' \? HEAVY_SPECS : undefined/,
    "the heavy lane runs exactly HEAVY_SPECS");
});

test("web-ci runs both lanes", () => {
  const fake = jobBlock(webCi, "e2e-fake");
  const heavy = jobBlock(webCi, "e2e-fake-heavy");
  assert.ok(fake !== null && heavy !== null, "both e2e jobs exist");
  assert.match(fake, /E2E_LANE: light/, "e2e-fake runs the light lane");
  assert.match(heavy, /E2E_LANE: heavy/, "e2e-fake-heavy runs the heavy lane");
  assert.doesNotMatch(heavy, /E2E_LANE: light/, "e2e-fake-heavy does not also run the light lane");
});

// ci-ok is the single check meant to be required in branch protection and in the merge queue.
// Two ways it could go wrong silently, both guarded here: a new job that nobody adds to its
// needs (ci-ok goes green without ever waiting for it), and losing the merge_group trigger
// (the queue waits for a check nobody reports and the merge fails).
function jobNames(yml) {
  const body = yml.slice(yml.indexOf("\njobs:") + 1);
  return body.split(/\r?\n/).flatMap((l) => {
    const m = /^ {2}([a-z0-9][a-z0-9-]*):\s*$/.exec(l);
    return m ? [m[1]] : [];
  });
}

test("ci-ok waits for every other job in web-ci", () => {
  const jobs = jobNames(webCi);
  assert.ok(jobs.includes("ci-ok"), "web-ci has a ci-ok job");
  const needs = needsOf(webCi, "ci-ok");
  const missing = jobs.filter((j) => j !== "ci-ok" && !needs.includes(j));
  assert.deepEqual(missing, [], `ci-ok must list every other job in needs; missing: ${missing.join(", ")}`);
  const unknown = needs.filter((n) => !jobs.includes(n));
  assert.deepEqual(unknown, [], `ci-ok needs a job that does not exist: ${unknown.join(", ")}`);
});

const SKIPPED_ON_DOCS = ["proxy", "e2e-fake", "e2e-fake-heavy", "e2e-timing", "integration"];

test("TST-9: a documentation PR skips the proxy, browser and integration jobs and nothing else", () => {
  const skippable = jobNames(webCi).filter((j) => /docs_only/.test(jobBlock(webCi, j).match(/^ {4}if: (.*)$/m)?.[1] ?? ""));
  assert.deepEqual(skippable, SKIPPED_ON_DOCS);
  for (const job of skippable) {
    assert.match(jobBlock(webCi, job), /^ {4}if: needs\.changes\.outputs\.docs_only != 'true'$/m, job);
    assert.ok(needsOf(webCi, job).includes("changes"), `${job} waits for the answer it reads`);
  }
  assert.match(jobBlock(webCi, "changes"), /fetch-depth: 2/, "HEAD^1 has to be in the checkout");
});

test("TST-9: ci-ok accepts a skipped job only on a documentation PR", () => {
  const block = jobBlock(webCi, "ci-ok");
  const listed = (name) => [...block.match(new RegExp(`^ {10}${name}: (.*)$`, "m"))[1].matchAll(/needs\.([a-z0-9-]+)\.result/g)].map((m) => m[1]);
  assert.deepEqual(listed("SKIPPABLE"), SKIPPED_ON_DOCS);
  assert.deepEqual([...listed("ALWAYS"), ...listed("SKIPPABLE")].sort(), needsOf(webCi, "ci-ok").sort(),
    "every job is judged by one of the two lists");

  const script = block.slice(block.indexOf("run: |") + "run: |".length).replace(/\r/g, "");
  const status = (docsOnly, always, skippable) =>
    spawnSync("bash", ["-e", "-c", script], { encoding: "utf8", env: { ...process.env, DOCS_ONLY: docsOnly, ALWAYS: always, SKIPPABLE: skippable } }).status;
  const ok = "success success success success";
  assert.equal(status("false", ok, "success success success success success"), 0, "a full green run");
  assert.equal(status("true", ok, "skipped skipped skipped skipped skipped"), 0, "a documentation PR");
  assert.equal(status("false", ok, "success skipped success success success"), 1, "a skip nobody asked for");
  assert.equal(status("", "failure success success success", "skipped skipped skipped skipped skipped"), 1, "changes failed");
  assert.equal(status("true", "success failure success success", "skipped skipped skipped skipped skipped"), 1, "the specs guard failed");
  for (const bad of ["failure", "cancelled"]) {
    assert.equal(status("false", ok, `success success ${bad} success success`), 1, bad);
    assert.equal(status("true", ok, `skipped skipped ${bad} skipped skipped`), 1, `${bad} on a documentation PR`);
    assert.equal(status("true", `success success success ${bad}`, "skipped skipped skipped skipped skipped"), 1, bad);
  }
});

test("every job that opens a browser installs it through the cached action", () => {
  const ACTION = "uses: ./.github/actions/playwright-chromium";
  for (const job of ["e2e-fake", "e2e-fake-heavy", "e2e-timing", "integration"]) {
    const block = jobBlock(webCi, job);
    assert.ok(block.includes(ACTION), job);
    assert.ok(block.indexOf("run: npm ci") < block.indexOf(ACTION), `${job}: the action runs the Playwright that npm ci installed`);
  }
  assert.doesNotMatch(webCi, /playwright install/, "nothing goes to the Ubuntu mirror on its own");
});

test("ci-ok reports even when a job it waits for fails", () => {
  const block = jobBlock(webCi, "ci-ok");
  assert.ok(block !== null, "job ci-ok exists");
  assert.match(block, /if:\s*\$\{\{\s*always\(\)\s*\}\}/,
    "without always() the gate is skipped with the job that failed and the check never reports");
});

test("web-ci answers the merge queue", () => {
  const on = webCi.slice(0, webCi.indexOf("\njobs:"));
  assert.match(on, /^ {2}merge_group:/m,
    "a merge queue dispatches merge_group, not pull_request: without it the merge fails");
});

test("web-ci has no paths filter, so its required check cannot be left pending", () => {
  const on = webCi.slice(0, webCi.indexOf("\njobs:"));
  assert.doesNotMatch(on, /^ {4}paths(-ignore)?:/m,
    "a workflow skipped by path filtering leaves a required check pending and blocks merging");
});

// The deploy workflow runs on the self-hosted runner, which executes ~/deploy-xmage.sh on the
// server. Two things must hold forever: it is never reachable from a fork's pull request, and it
// only publishes the commit that bumps the app version. Before 2026-11-14 every push to master
// deployed, so a README typo went to production and a version bump was indistinguishable from it.
// Read with the line endings normalised: these files are checked out with CRLF on Windows.
const deploy = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "deploy.yml"), "utf8").replace(/\r\n/g, "\n");

test("deploy triggers only on master pushes touching web/package.json, plus a manual run", () => {
  const on = deploy.slice(deploy.indexOf("\non:"), deploy.indexOf("\npermissions:"));
  assert.match(on, /push:/, "it still triggers on push");
  assert.match(on, /branches:\s*\[master\]/, "only on master");
  assert.match(on, /paths:\s*\['web\/package\.json'\]/, "prefiltered to the file that carries the version");
  assert.match(on, /workflow_dispatch:/, "a manual run stays available for a hotfix");
  // The header comment names the triggers to avoid, so the guard reads the file without comments.
  const triggers = deploy.replace(/(^|\n)\s*#[^\n]*/g, "$1");
  assert.doesNotMatch(triggers, /pull_request/, "a job on the server is never reachable from a pull request");
});

test("the gate reads the version of the pushed commit and of its first parent", () => {
  const gate = jobBlock(deploy, "gate");
  assert.ok(gate !== null, "job gate exists");
  assert.match(gate, /runs-on: ubuntu-latest/, "the comparison runs on a GitHub runner, not on the server");
  assert.match(gate, /fetch-depth: 2/, "HEAD~1 has to be in the checkout");
  assert.match(gate, /git show HEAD~1:web\/package\.json/, "it compares against the first parent");
  assert.match(gate, /changed=true/, "it publishes a changed output");
  assert.match(gate, /outputs:[\s\S]*changed: \$\{\{ steps\.version\.outputs\.changed \}\}/,
    "the output is wired to the step that computes it");
});

test("the self-hosted job waits for the gate and runs only on a version bump or a manual run", () => {
  assert.deepEqual(needsOf(deploy, "deploy"), ["gate"]);
  const job = jobBlock(deploy, "deploy");
  assert.match(job, /runs-on: \[self-hosted, xmage-nexus\]/, "this is the job that touches the server");
  const condition = job.match(/^ {4}if: (.*)$/m);
  assert.ok(condition, "the self-hosted job is conditional");
  assert.match(condition[1], /needs\.gate\.outputs\.changed == 'true'/, "a bump deploys");
  assert.match(condition[1], /github\.event_name == 'workflow_dispatch'/, "a manual run deploys");
});

test("the token of the job that runs on the server stays read-only", () => {
  const job = jobBlock(deploy, "deploy");
  assert.match(job, /permissions:\n {6}contents: read/, "the self-hosted job declares a read-only token");
  assert.doesNotMatch(job, /contents: write/, "nothing on the server may write to the repository");
  assert.match(deploy, /^permissions:\n {2}contents: read$/m, "the workflow default is read-only too");
});

test("deploy keeps one run at a time and never cancels one in flight", () => {
  const block = deploy.slice(deploy.indexOf("\nconcurrency:"), deploy.indexOf("\njobs:"));
  assert.match(block, /group: deploy/);
  assert.match(block, /cancel-in-progress: false/, "cancelling mid-deploy would leave the server half updated");
  assert.match(jobBlock(deploy, "deploy"), /timeout-minutes: 30/, "a hung deploy must not hold the runner forever");
});

// Deploying does not light the news bell: web/src/system/news.ts reads the GitHub releases API, so
// the release of a version is what players see. deploy.yml publishes it, and that is the only job
// of the three that needs a token able to write to the repository.
test("the release of a version is published from a GitHub runner, not from the server", () => {
  const job = jobBlock(deploy, "release");
  assert.ok(job !== null, "job release exists");
  assert.match(job, /runs-on: ubuntu-latest/, "it never runs on the self-hosted runner");
  assert.deepEqual(needsOf(deploy, "release"), ["gate", "deploy"],
    "a version that did not reach the server is not announced");
  assert.match(job, /permissions:\n {6}contents: write/, "the write token is scoped to this job");
  const condition = job.match(/^ {4}if: (.*)$/m);
  assert.ok(condition, "the release job is conditional");
  assert.match(condition[1], /needs\.gate\.outputs\.changed == 'true'/,
    "only a version bump publishes a release, not a manual deploy of the same version");
  for (const other of ["gate", "deploy"]) {
    assert.doesNotMatch(jobBlock(deploy, other), /contents: write/, `job ${other} keeps a read-only token`);
  }
});

test("the release is a prerelease at the deployed commit, and an existing tag is left alone", () => {
  const job = jobBlock(deploy, "release");
  assert.match(job, /gh release view "\$TAG"[\s\S]*?exit 0/,
    "a tag that is already released is not touched (a manual re-run, or the launcher got there first)");
  assert.match(job, /gh release create "\$TAG" --prerelease --target "\$GITHUB_SHA"/,
    "a prerelease keeps releases/latest, which site/app.js reads, on the last release that has installers");
  assert.match(job, /node scripts\/release-notes.mjs --version "\$VERSION"/,
    "the body is the readme section of that version");
});

// release.yml publishes the launcher installers for a tag that deploy.yml has usually opened
// already. It used to hide the collision with `|| true`, which uploaded the bundles but left the
// release without the download guide that gen-release-body.mjs builds (issue #12).
const release = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "release.yml"), "utf8").replace(/\r\n/g, "\n");

test("the launcher completes the release deploy.yml opened instead of swallowing the error", () => {
  const publish = jobBlock(release, "publish");
  assert.ok(publish !== null, "job publish exists");
  // The comments of the step name the flags it must not use, so absences are read without them.
  const code = publish.replace(/(^|\n)\s*#[^\n]*/g, "$1");
  assert.doesNotMatch(code, /gh release create[^\n]*\|\| true/,
    "an existing release is handled, not swallowed (the notes fallback may still use || true)");
  assert.match(publish, /gh release view "\$TAG"/, "it asks whether the tag is already out");
  assert.match(publish, /gh release create "\$TAG" --draft/, "a new tag is still born as a draft");
  assert.doesNotMatch(code, /--draft=false/, "a draft waiting for a human is never published by the workflow");
  assert.match(publish, /gh release edit "\$TAG" --notes-file release-body\.md --prerelease=false/,
    "an opened release gets the download guide back and stops being a prerelease");
  assert.ok(publish.indexOf("--prerelease=false") > publish.indexOf("gh release upload"),
    "the flag is cleared after the installers are up, never before");
});

test("the launcher release becomes the latest one, unless it is a draft or an older version", () => {
  const publish = jobBlock(release, "publish");
  const script = publish.match(/^( *)# Clearing the prerelease flag[\s\S]*?^\1fi$/m);
  assert.ok(script, "the step that moves releases/latest exists");
  assert.ok(publish.indexOf(script[0]) > publish.indexOf("--prerelease=false"), "it runs once the release is complete");
  const run = (tag, draft, latest) => spawnSync("bash", ["-e", "-c", `
    gh() { case "$1 $2" in
      "release view") echo ${draft};;
      "api "*) ${latest ? `echo ${latest}` : "return 1"};;
      "release edit") echo "EDIT $*";;
    esac; }
    ${script[0]}`], { encoding: "utf8", env: { ...process.env, TAG: tag, GITHUB_REPOSITORY: "o/r" } });
  const moved = "EDIT release edit v0.10.2 --latest\n";
  assert.equal(run("v0.10.2", false, "v0.10.1").stdout, moved, "a newer version takes over");
  assert.equal(run("v0.10.2", false, "v0.9.1").stdout, moved, "versions are compared as numbers");
  assert.equal(run("v0.10.2", false, "").stdout, moved, "the first release has nothing to compare with");
  for (const [tag, draft] of [["v0.9.1", false], ["v0.10.2", true]]) {
    const res = run(tag, draft, "v0.10.1");
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, "", `${tag} draft=${draft} leaves releases/latest alone`);
  }
});

test("the launcher release reuses the notes of the version bump when its input is empty", () => {
  const publish = jobBlock(release, "publish");
  assert.match(publish, /node scripts\/release-notes.mjs --version "\$\{TAG#v\}"/,
    "the What changed block says what the news bell already showed");
});

// GitHub often has no Apple Silicon machine to give and cancels the job after 15 minutes
// (actions/runner-images#15291). In three releases that happened 9 times out of 14, and each one
// held back Windows and Linux too. So the Mac app is built on an Intel Mac, and a release does
// not wait for it.
const modules = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "modules.yml"), "utf8").replace(/\r\n/g, "\n");
const bundle = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "bundle.yml"), "utf8").replace(/\r\n/g, "\n");

/** The steps of a job, each one as its block of text. */
function stepsOf(yml, name) {
  return jobBlock(yml, name).split(/^ {6}(?=- )/m).slice(1);
}

test("the desktop release asks for no Apple Silicon machine", () => {
  const labels = `${modules}\n${release}\n${bundle}`.match(/^ *(?:- )?os: macos\S*$/gm).map((line) => line.trim().replace("- ", ""));
  assert.deepEqual([...new Set(labels)], ["os: macos-15-intel"]);
  assert.match(jobBlock(release, "bundle-mac"), /rust_target: aarch64-apple-darwin/, "the app is still an arm64 one");
});

test("the Mac runtime is linked from an arm64 JDK and checked once packed", () => {
  const steps = stepsOf(modules, "build");
  const target = steps.findIndex((s) => /architecture: aarch64/.test(s));
  const host = steps.findIndex((s) => /setup-java/.test(s) && !/architecture:/.test(s));
  assert.ok(target !== -1 && target < host, "the JDK that runs here is set up last, so JAVA_HOME and PATH are its own");
  assert.match(jobBlock(modules, "build"), /--module-path "\$TARGET_JDK\/jmods" --output staging\/jre/);
  const pack = steps.findIndex((s) => /tar -czf nexus-jre-/.test(s));
  const check = steps.findIndex((s) => /check-mac-arm64\.sh \/tmp\/layout\/jre/.test(s));
  const upload = steps.findIndex((s) => /upload-artifact/.test(s));
  assert.ok(pack < check && check < upload, "what is checked is what the tarball holds, before it is uploaded");
});

test("the Mac app is checked in the two files a Mac gets, before they are staged", () => {
  const steps = stepsOf(bundle, "build");
  const check = steps.findIndex((s) => /check-mac-arm64\.sh/.test(s));
  assert.match(steps[check], /\.app\.tar\.gz/);
  assert.match(steps[check], /\.dmg/);
  assert.ok(check < steps.findIndex((s) => /upload-artifact/.test(s)));
});

test("every path of the bundle follows the Rust target", () => {
  assert.match(bundle, /BUNDLE_DIR: launcher\/target\/\$\{\{ inputs\.rust_target && format\('\{0\}\/', inputs\.rust_target\) \|\| '' \}\}release\/bundle/);
  assert.equal(bundle.match(/launcher\/target/g).length, 1, "nothing else spells the folder out");
});

test("a release goes out without the Mac, never without Linux or Windows", () => {
  const required = jobBlock(release, "bundle");
  assert.match(required, /tag: linux-x64/);
  assert.match(required, /tag: win-x64/);
  assert.doesNotMatch(required, /mac/, "the Mac in this matrix would turn the whole job red");
  assert.deepEqual(needsOf(release, "publish"), ["modules", "bundle", "bundle-mac"], "it waits for the Mac, so it joins when it can");
  assert.match(jobBlock(release, "publish"),
    /^ {4}if: \$\{\{ !cancelled\(\) && \(needs\.bundle\.result == 'success' \|\| \(inputs\.mac_only && needs\.bundle-mac\.result == 'success'\)\) \}\}$/m);
  assert.doesNotMatch(jobBlock(release, "manifest").match(/^ {4}if: .*$/m)[0], /needs\.modules/,
    "modules is red when only its Mac failed; gen-manifest.mjs says whether the set is complete");
});

test("mac_only builds nothing but the Mac", () => {
  assert.match(jobBlock(release, "modules"), /^ {4}if: \$\{\{ !inputs\.mac_only && /m);
  assert.match(jobBlock(release, "manifest"), /^ {4}if: \$\{\{ !cancelled\(\) && !inputs\.mac_only && /m);
  assert.deepEqual(needsOf(release, "bundle"), ["manifest"], "without a manifest there is no Linux or Windows build");
  const manifest = stepsOf(release, "publish").find((s) => /name: release-manifest/.test(s));
  assert.match(manifest, /if: \$\{\{ !inputs\.mac_only \}\}/, "the published manifest is left alone");
});

test("a dry run publishes nothing", () => {
  const writes = stepsOf(release, "publish").filter((s) => /gh release (create|upload|edit|delete)/.test(s));
  assert.equal(writes.length, 1);
  assert.match(writes[0], /^ {8}if: \$\{\{ !inputs\.dry_run \}\}$/m);
  for (const [name, yml] of Object.entries({ modules, bundle })) {
    assert.doesNotMatch(yml, /gh release|contents: write/, `${name}.yml publishes nothing by itself`);
  }
});

test("the updater feed is uploaded after the files it names", () => {
  const publish = jobBlock(release, "publish");
  const files = publish.indexOf("! -name latest.json -print0 | xargs -0 gh release upload");
  const feed = publish.indexOf('gh release upload "$TAG" release-assets/latest.json');
  assert.ok(files !== -1 && files < feed);
});

test("check-mac-arm64.sh accepts only signed arm64 files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mac check-"));
  const check = (files) => {
    fs.rmSync(dir, { recursive: true });
    fs.mkdirSync(path.join(dir, "lib"), { recursive: true });
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
    // Stand-ins for the macOS tools: each fake file says what it is.
    return spawnSync("bash", ["-c", `
      file() { if grep -q macho "$2"; then echo "Mach-O 64-bit"; else echo "ASCII text"; fi; }
      lipo() { sed -n 's/^macho //p' "$2"; }
      codesign() { grep -q '^signed' "$2"; }
      export -f file lipo codesign
      bash scripts/check-mac-arm64.sh "$DIR"`],
    { cwd: repoRoot, encoding: "utf8", env: { ...process.env, DIR: dir.replaceAll("\\", "/") } });
  };
  const good = { "lib/a b.dylib": "macho arm64\nsigned\n", java: "macho arm64\nsigned\n", release: "text\n" };
  const ok = check(good);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^2 native files/);
  const intel = check({ ...good, java: "macho x86_64\nsigned\n" });
  assert.equal(intel.status, 1, "an Intel binary");
  assert.match(intel.stderr, /not arm64 only \(x86_64\)/);
  assert.equal(check({ ...good, java: "macho x86_64 arm64\nsigned\n" }).status, 1, "a universal one is not what we build");
  assert.match(check({ ...good, "lib/a b.dylib": "macho arm64\n" }).stderr, /no valid signature/);
  assert.equal(check({ release: "text\n" }).status, 1, "finding nothing to check is a failure");
});

// The dev site (dev.xmage-nexus.com) publishes the web client of a chosen branch so a change can
// be tried in a real browser before it reaches players. It shares the self-hosted runner with
// production, so the two invariants are the same as deploy.yml plus one more: it must not be able
// to touch what players are running.
const deployDev = fs.readFileSync(path.join(repoRoot, ".github", "workflows", "deploy-dev.yml"), "utf8").replace(/\r\n/g, "\n");

test("deploy-dev is dispatch-only, with a ref input, and unreachable from a pull request", () => {
  const on = deployDev.slice(deployDev.indexOf("\non:"), deployDev.indexOf("\npermissions:"));
  assert.match(on, /workflow_dispatch:/, "the only trigger is a manual dispatch");
  assert.match(on, /^ {6}ref:/m, "it asks which branch or tag to build");
  assert.match(on, /default: master/, "an empty dispatch previews master");
  // The header comment names the trigger it must avoid, so absences are read without comments.
  const triggers = deployDev.replace(/(^|\n)\s*#[^\n]*/g, "$1");
  assert.doesNotMatch(triggers, /pull_request/, "a job on the server is never reachable from a pull request");
  assert.doesNotMatch(triggers, /^\s{2}push:/m, "a branch preview is never published by a push");
});

test("deploy-dev validates the ref and never builds a pull request ref", () => {
  const job = jobBlock(deployDev, "deploy");
  assert.ok(job !== null, "job deploy exists");
  assert.match(job, /git ls-remote --exit-code --heads --tags/, "the ref has to exist in the repository");
  assert.match(job, /grep -Eq '\^\[A-Za-z0-9\]\[A-Za-z0-9\._\/-\]\*\$'/, "the ref is a plain branch/tag name");
  assert.match(job, /grep -q '\\\.\\\.'/, "no .. in a ref");
  assert.match(job, /actions\/checkout@v6/, "it checks out the requested ref");
});

test("deploy-dev publishes only the web build to the dev directory", () => {
  const job = jobBlock(deployDev, "deploy");
  const code = job.replace(/(^|\n)\s*#[^\n]*/g, "$1");
  assert.match(job, /npm --prefix web run build/, "it builds the web client");
  assert.match(job, /nvm\.sh/, "the runner has node but no npm in PATH: the build sources nvm");
  assert.match(job, /rsync -a --delete web\/dist\/ "\$dest\/"/, "it publishes that build to the dev directory");
  assert.match(job, /dest="\$HOME\/xmage-dev-dist"/, "the destination is the dev directory");
  assert.match(job, /systemctl --user restart xmage-dev-web\.service/, "it restarts only the dev web server");
  assert.doesNotMatch(code, /sudo/, "it never escalates");
  assert.doesNotMatch(code, /deploy-xmage\.sh/, "the production deploy script is not its business");
  assert.doesNotMatch(code, /build\.mjs proxy/, "it does not build the proxy");
  assert.doesNotMatch(code, /systemctl (--user )?restart xmage-proxy/, "it never restarts the proxy players use");
  assert.doesNotMatch(code, /web\/dist\/?$/, "it does not write the production dist");
});

test("deploy-dev keeps a read-only token and cancels a superseded preview", () => {
  assert.match(deployDev, /^permissions:\n {2}contents: read$/m, "the workflow default is read-only");
  assert.match(jobBlock(deployDev, "deploy"), /permissions:\n {6}contents: read/, "the server job repeats it");
  assert.doesNotMatch(deployDev, /contents: write/, "nothing here may write to the repository");
  const block = deployDev.slice(deployDev.indexOf("\nconcurrency:"), deployDev.indexOf("\njobs:"));
  assert.match(block, /group: deploy-dev/);
  assert.match(block, /cancel-in-progress: true/, "a preview is disposable; the newest dispatch wins");
});

test("deploy-dev records the commit it built, not the branch the dispatch came from", () => {
  const job = jobBlock(deployDev, "deploy");
  assert.match(job, /SHA=\$\(git rev-parse HEAD\)/, "the built commit comes from the checkout");
  assert.match(job, /dev-info\.json/, "the page can say what it is serving");
  assert.doesNotMatch(job, /\$\{\{\s*github\.sha\s*\}\}/,
    "github.sha is the dispatching ref, which is master when previewing another branch");
});

test("proxy-image workflow publishes ghcr.io/adamychen/mage-proxy tagged with the XMage release and latest", () => {
  const file = path.join(repoRoot, ".github", "workflows", "proxy-image.yml");
  assert.ok(fs.existsSync(file), "proxy-image.yml exists");
  const yml = fs.readFileSync(file, "utf8");
  assert.match(yml, /ghcr\.io\/adamychen\/mage-proxy/);
  assert.match(yml, /Mage\.Proxy\/pom\.xml/, "the tag is derived from the proxy pom");
  assert.match(yml, /:latest/);
  assert.match(yml, /Dockerfile\.proxy/);
  assert.doesNotMatch(yml, /pull_request:/, "an image is never pushed from a pull request");
});
