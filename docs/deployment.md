# Deployment — stack, logs, builds, dashboard

## Stack control

- `node scripts/ctl.mjs start|stop|restart|status [server|proxy|vite|all]` — normal control (non-blocking).
- `node scripts/dev.mjs start|stop|status|restart` — direct diagnostics (blocks the shell).
- `node scripts/tail.mjs [server|proxy|vite|all] [lines]` — log reader. Files in `.run/*.log` (`server.out.log`, `proxy.out.log`, `proxy.err.log`, `vite.out.log`, `*.pid`).
- Restarting `server` also restarts `proxy` (stale JBoss Remoting sessions corrupt the bridge). Never restart only the proxy to fix a login hang; restart all.

## Ports

XMage `17171` (testMode) · proxy WS `8787` · proxy HTTP page `8788/index.html` · Vite `5173` · fake E2E `8789` + Vite `5175`. The proxy test page owns 8788 whenever the stack is up; fake mode never uses it.

## Builds

- `node scripts/build.mjs proxy` — proxy jar only (requires the fork in `~/.m2` once per XMage release; stops the proxy itself first for the Windows lock). Output: `Mage.Proxy/target/mage-proxy-1.4.64.jar`. Afterwards `node scripts/ctl.mjs restart proxy`.
- `node scripts/build.mjs` — full (server + plugins + proxy; copies plugins to `local-server/plugins/`).
- `node scripts/install.mjs` — zero-setup from scratch (Maven build + plugins + npm install), then `ctl.mjs start` + `test.mjs`.
- Requirements: JDK 17 (Homebrew `openjdk@17`; `/usr/bin/java` stub breaks daemons — `scripts/lib.mjs` resolves the real binary), Maven 3.9, Node 20+ for the web client and the scripts (**Node ≥24 for `mcp/`**, which runs TypeScript directly via native type stripping). Server and proxy must run with `--add-opens=java.base/java.io=ALL-UNNAMED` (jboss-serialization on JDK 17).
- XMage version `1.4.64-V1` (upstream tag `xmage_1.4.64V1`). Release bumps are a one-line pom change + recompile, but strict version checks mean a mismatched server rejects the proxy. Default target server: `beta.xmage.today:17171`.

## Second flavor: XDHS (`mage.xdhs.net`)

The proxy is also built against the xenohedron fork (XDHS server, tag
`1.6.1-XDHS-r2`) so both servers can be served side by side. One web build,
two proxy processes:

- Build: `patches/xdhs/*.patch` are applied to a `xenohedron/mage` checkout,
  then `mvn -Dmage.version=1.6.1`. `Mage.Proxy/pom.xml` takes the XMage
  dependency version from the `mage.version` property. See
  `patches/xdhs/README.md`.
- Launcher: the `proxy-xdhs` component (CI job `proxy-xdhs` in
  `modules.yml`) is started by the Tauri shell as a second proxy instance on
  ports 8797/8798 with its own card database (`proxy-xdhs/` under the data
  dir). The web login has an "XDHS" preset; everything else is shared.
- Host: `scripts/deploy/host-xdhs.sh` builds and restarts
  `xmage-proxy-xdhs.service` (first run installs the unit). The beta jar,
  symlink and service are untouched.

## Public multi-user deployment (playit.gg)

See **`docs/deploy-tunnels.md`** for the full English guide: run one `Mage.Proxy`
(multi-tenant) on an always-on machine, expose its two ports through playit.gg
TCP tunnels, and point it at `beta.xmage.today`. Bundle it with
`node scripts/deploy-bundle.mjs`; start scripts live in `scripts/deploy/`
(`start-proxy.sh` for Linux/macOS, `start-proxy.bat` for Windows).

## Production deploy (`.github/workflows/deploy.yml`)

The project's own server is updated by a self-hosted runner (labels `self-hosted, xmage-nexus`) that runs
`~/deploy-xmage.sh` (it lives on the server, not in the repo: it pulls `master` and rebuilds proxy and web)
and then restarts `xmage-proxy.service`.

- **Only a version bump deploys.** The trigger is a push to `master` that touches `web/package.json`, and the
  `gate` job then compares the version of the pushed commit with the one in its first parent (`fetch-depth: 2`,
  `git show HEAD~1:web/package.json`). The path filter alone would not do: a dependency change touches the same
  file and must not reach players. A `workflow_dispatch` run deploys without the gate, for a hotfix.
- **The gate reads the head commit against `HEAD~1`**, so a bump that lands on `master` as a merge commit or as
  a squash is seen. The one case it misses is a direct push of several commits with the bump in the middle: the
  head commit and its parent already carry the new version, so nothing deploys. Run the workflow by hand then.
- **Two bumps inside one deploy lose the middle release.** `concurrency: deploy` keeps at most one run waiting,
  so if a second bump lands while a deploy is running and a third follows it, GitHub cancels the one in the middle:
  its code still reaches the server with the next deploy, but its release is never created and the bell never shows
  that version. The deploy takes about half a minute, so it takes two bumps inside the same minute. The way back is
  to write the notes out with `node scripts/release-notes.mjs --version <version> --out notes.md` and open the
  release by hand with `gh release create v<version> --prerelease --notes-file notes.md`. The `release` job leaves a
  tag that already exists alone, so nothing collides afterwards.
- **The job that runs on the server keeps a read-only token** (`contents: read`, spelled out in the job), and the
  workflow never gains a `pull_request` trigger: a pull request from a fork would otherwise run code on the host.
  `concurrency: deploy` with `cancel-in-progress: false` keeps two deploys from overlapping and never cuts one
  halfway through.
- Guard: `scripts/workflows.test.mjs` (trigger, gate, condition, token and concurrency).
- **The deploy publishes the GitHub release of that version**, which is what lights the news bell in the client:
  `web/src/system/news.ts` reads the releases API, not what is running on the server. The `release` job runs on a
  GitHub runner, is the only one with a `contents: write` token, waits for the deploy (a version that never reached
  the server is not announced), takes its body from the `What's new in <version>` section of `readme.md`, and
  leaves an existing tag alone, so a re-run publishes nothing twice.
- **That release is born a prerelease.** `releases/latest`, which the download page reads (`site/app.js`), skips
  prereleases, so it keeps pointing at the last release that carries launcher installers; the releases list the bell
  reads does include it. When `release.yml` later uploads the installers for that tag it restores the body with the
  download guide, clears the flag and marks it as the latest release (clearing the flag alone does not move
  `releases/latest`), unless a newer version already is. A tag that `release.yml` opens by
  itself is still born as a draft, as before.

## Desktop release (`.github/workflows/release.yml`)

Dispatched by hand once the version is out: `gh workflow run release.yml --ref <ref> -f tag=vX.Y.Z`. It builds
the components (`modules.yml`) and the installers (`bundle.yml`, one system per call), and completes the release
that the deploy opened.

- **Every job builds the ref the run is dispatched from, not the tag.** When `master` already has changes of the
  next version, cut a branch from the tag and dispatch from it.
- **Linux and Windows are required, the Mac is not.** GitHub often has no Mac to give and cancels the job after 15
  minutes (<https://github.com/actions/runner-images/issues/15291>). Without it the release goes out all the same,
  as Latest: the updater and the download page read `releases/latest`, so holding the flag back would keep the
  version from Windows and Linux. So "Latest" means the newest version with its Linux and Windows installers.
- **What a Mac gets meanwhile.** The app that is already installed finds no Mac entry in `latest.json`, so it
  does not update and starts as usual. It does take the new components, whose manifest always covers the Mac: a
  launcher whose system is missing from it cannot start, and the installed ones cannot be fixed from here. The
  download page offers the newest `.dmg` of an earlier release and says so; so does the release body.
- **Adding the Mac later:** the same command, from the same ref, with `-f mac_only=true`. It builds only the Mac
  app, uploads it, adds it to `latest.json` and rewrites the download guide. The components and the other
  installers are left alone.
- **Only the app needs a Mac.** The Linux machine packs the Mac components: the server and the proxy are the same
  Java files on every system, and `jlink` links the runtime from the `jmods` of an arm64 macOS JDK.
  `scripts/check-mac-runtime.mjs` then checks that its binaries are arm64 and that their signature is intact (an
  Apple Silicon Mac kills them otherwise).
- **The app is an arm64 one, cross-compiled on an Intel Mac** (`macos-15-intel`). Intel ones run short too, only
  less often. That machine cannot open the app, so `scripts/check-mac-arm64.sh` checks the architecture and the
  signature in the updater archive and in the disk image. Opening it on a real Mac is a check to do by hand.
- **Trying a change of these workflows:** `-f dry_run=true` from the branch builds, checks and assembles
  everything, writes the release body in the run summary and publishes nothing.
- Guard: in `scripts/`, `workflows.test.mjs`, `gen-manifest.test.mjs`, `gen-latest.test.mjs`,
  `gen-release-body.test.mjs` and `check-mac-runtime.test.mjs`; `web/e2e/site-downloads.spec.ts`.

## Dev site: branch previews (`dev.xmage-nexus.com`)

`Deploy dev` (`.github/workflows/deploy-dev.yml`) publishes the **web client of any branch or tag** to
`https://dev.xmage-nexus.com`, so a change can be tried in a real browser against the real proxy and
`beta.xmage.today` before it reaches players.

- **Trigger:** Actions → *Deploy dev* → *Run workflow* → `ref` (default `master`). Dispatch-only, like
  `deploy.yml`: a job on the self-hosted runner is never reachable from a pull request. The workflow file
  only has to exist on the default branch, so it can preview a branch that does not have it.
- **What it does:** validates the ref (`git ls-remote`), checks it out in the runner workspace, runs
  `npm ci` + `npm --prefix web run build` with the dev env (`wss://ws.xmage-nexus.com`,
  `wss://xdhs.xmage-nexus.com`, `beta.xmage.today`), rsyncs `web/dist/` to `~/xmage-dev-dist` with a
  `dev-info.json` (ref, commit, date, run link), and restarts the user unit `xmage-dev-web.service`.
- **What it does not do:** no `~/deploy-xmage.sh`, no proxy build, no `xmage-proxy` restart, no sudo, no
  version bump, no release. Production keeps running the build of `master`; a branch whose build or
  `tsc` fails is never published, and the site keeps the previous preview.
- **What you see:** a fixed ribbon `dev · <ref> @ <shortsha> · <date>` (injected by the dev server, so it
  works for any branch) and `/dev-info.json`. `X-Robots-Tag: noindex` + `robots.txt` keep it out of search.
- **Limits:** only `web/` is built. A branch that changes `Mage.Proxy` or the wire protocol still talks to
  the production proxy, so those changes need their own proxy instance. `localStorage` is per origin, so
  profiles and settings are not shared with production. The URL is public.

One-time host setup:

```bash
scripts/deploy/host-dev.sh   # installs and starts xmage-dev-web.service (127.0.0.1:8799)
cloudflared tunnel route dns xmage dev.xmage-nexus.com
# ~/.cloudflared/config.yml, before the http_status:404 line:
#   - hostname: dev.xmage-nexus.com
#     service: http://127.0.0.1:8799
systemctl --user restart cloudflared-xmage.service
```

Then add `https://dev.xmage-nexus.com` to `--allowedOrigins` of `/etc/systemd/system/xmage-proxy.service`
and `xmage-proxy-xdhs.service` (the check is an exact match on the browser's `Origin`, so without it the
WebSocket is rejected), `daemon-reload` and restart both proxies: live sessions drop and clients reconnect.
Guard: `scripts/workflows.test.mjs` (dispatch-only, ref input, read-only token, no sudo, no proxy restart,
dev directory only).

## Host status dashboard (LAN only)

`ops/status/` is a dependency-free Node service (`xmage-status.service`) that runs next to the proxy on the
host and serves `http://<host-lan-ip>:8790/`: players online, history/statistics, proxy and playit logs, host
metrics and restarts, indexed from `journalctl -u xmage-proxy` and `/var/log/playit/playit.log` into SQLite.
It has no playit tunnel and rejects every non-LAN client, loopback included (playit visitors arrive as `127.x`).
Deploy/update with `ops/status/deploy.sh` (never restarts the proxy). Details: `ops/status/README.md`.

## Manabrew bridge

`ops/bridge/` hosts the Manabrew XMage bridge (`xmage-bridge.service`), which lists `beta.xmage.today` tables in the
Manabrew lobby through the local proxy. Install/update with `ops/bridge/deploy.sh`; the first run does not start it.
Restarting it or the proxy ends the bridged games in progress. Details: `ops/bridge/README.md`.

## Dashboard (GitHub Pages, zero-build static `site/`)

- `site/content.json` — canonical dashboard copy (project, phases, features, guards). Keep in sync with `ROADMAP.md`.
- `scripts/gen-dashboard.mjs` — merges `content.json` + test artefacts → `site/status.json`.
- `scripts/dashboard-ci.mjs` — lightweight CI layers for Pages pushes.
- `scripts/integration-report.mjs` — nightly real-stack (self-test/human-test/e2e-real) → `reports/integration-result.json`.
- Workflow `.github/workflows/pages.yml`: push = light layers, nightly cron = + integration. Pages **source must be "GitHub Actions"** (repo Settings → Pages).
