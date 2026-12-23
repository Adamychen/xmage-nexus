# xmage-bridge — Manabrew bridge on the host

Runs the [Manabrew](https://github.com/witchesofthehill/manabrew) XMage bridge next to `xmage-proxy`. It lists the
open tables of `beta.xmage.today` in the Manabrew lobby and plays them through our proxy. The code lives in the
Manabrew repository (`packages/xmage-bridge`, whose README covers what players see and its limits); this folder only
holds how we host it.

The bridge only opens outbound connections, so it needs no port, tunnel or firewall change.

## Before the first start

- The relay runs a version with the `external_seats` feature (manabrew PR #1345). The bridge cannot list tables on an
  older one.
- Its maintainers gave us the relay URL and password.
- Players have a Manabrew client 3.107.0 or later. Older clients do not see these tables.
- The host runs a proxy with xmage-nexus #147. Without it, cards the player looks at can arrive without a name.

## Install and start

```sh
ops/bridge/deploy.sh                       # asks for the sudo password; does not start the service
ssh adam@192.168.1.225
nano ~/xmage-bridge/bridge.env             # RELAY_URL and RELAY_PASSWORD
sudo systemctl enable --now xmage-bridge
journalctl -u xmage-bridge -f
```

A healthy start logs `watching beta.xmage.today:17171`, then one `published <table>` line per listed table.
`could not publish` with `RELAY_TOO_OLD` or `RELAY_LOGIN` points to the relay version or the password.

`deploy.sh` bundles the bridge from a Manabrew checkout into one file. It looks in `../manabrew-bridge`, next to this
repository; set `MANABREW_DIR` for another one, and run `yarn install` and `yarn gen:types` there first. It also
installs its own Node 24 in `~/apps`, because the system Node is older than the bridge requires.
`BUILD_ONLY=/tmp/bridge.mjs ops/bridge/deploy.sh` only builds the file. Its first line names the Manabrew commit.

## Update and stop

Run `deploy.sh` again to update. Once the service is enabled this restarts it, and **a restart ends the bridged games
in progress**. So does restarting `xmage-proxy`, which a production deploy of the web client does.

`sudo systemctl disable --now xmage-bridge` stops it and removes its tables from the Manabrew lobby.

## Load on the proxy

The bridge holds one proxy session to watch the lobby and one per Manabrew player, 21 at most with `MAX_ROOMS=20`.
They count towards `--maxSessions` (150 on the host). `--maxConnectionsPerIp` does not apply: the proxy exempts
connections from its own machine. Lower `MAX_ROOMS` in `bridge.env` to list fewer tables.
