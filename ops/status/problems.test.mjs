import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xmage-status-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function freePort() {
  const s = net.createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address();
  s.close();
  await once(s, 'close');
  return port;
}

// Runs the real service over a journal dump and returns the details of "Recent problems", oldest first.
async function detailsOf(name, entries) {
  const journal = path.join(tmp, `${name}.json`);
  const start = Date.now() - 60000;
  fs.writeFileSync(journal, entries.map((e, i) => JSON.stringify({
    __REALTIME_TIMESTAMP: String((start + i) * 1000),
    ...(typeof e === 'string' ? { MESSAGE: e } : e),
  })).join('\n'));
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(here, 'server.mjs')], {
    stdio: 'ignore',
    env: {
      ...process.env, STATUS_JOURNAL_FILE: journal, STATUS_DB: path.join(tmp, `${name}.db`),
      STATUS_PORT: String(port), STATUS_BIND: '127.0.0.1', STATUS_ALLOW: '127.0.0.0/8',
      XMAGE_HOST: '127.0.0.1', XMAGE_PORT: '1', PROXY_HTTP: 'http://127.0.0.1:1/', REPORTS_DIR: '',
    },
  });
  const exited = once(child, 'exit');
  try {
    for (let i = 0; i < 100; i++) {
      const live = await fetch(`http://127.0.0.1:${port}/api/live`).then(r => r.json()).catch(() => null);
      if (live && !live.ingest.catchingUp) {
        assert.equal(live.ingest.entries, entries.length);
        return live.problems.map(p => p.detail).reverse();
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('the service did not ingest the journal');
  } finally {
    child.kill();
    await exited;
  }
}

const FAIL = 'FATAL 10:00:00,000 Connect: FAIL                     [pool-7-thread-1] SessionImpl.doRemoteWorkAndHandleErrors';
const WRAPPER = 'java.lang.reflect.InvocationTargetException';
const FRAME = '\tat org.jboss.remoting.Client.connect(Client.java:1)';
const REFUSED = 'Caused by: java.net.ConnectException: Connection refused';

test('a problem keeps its first exception line and the last cause of the trace', async () => {
  assert.deepEqual(await detailsOf('root', [
    FAIL, WRAPPER, FRAME, 'Caused by: org.jboss.remoting.CannotConnectException: Can not connect', FRAME, '\t... 9 more',
    REFUSED, FRAME, '\t... 12 more',
  ]), [`${WRAPPER}\n${REFUSED}`]);
});

test('an exception without causes keeps only its first line', async () => {
  assert.deepEqual(await detailsOf('plain', [FAIL, 'java.lang.IllegalStateException: boom', FRAME]),
    ['java.lang.IllegalStateException: boom']);
});

test('each problem gets the cause of its own trace', async () => {
  const unknown = 'Caused by: java.net.UnknownHostException: nohost.invalid';
  assert.deepEqual(await detailsOf('two', [FAIL, WRAPPER, FRAME, REFUSED, FRAME, FAIL, WRAPPER, FRAME, unknown, FRAME]),
    [`${WRAPPER}\n${REFUSED}`, `${WRAPPER}\n${unknown}`]);
});

test('any other journal entry ends the trace', async () => {
  const others = {
    log: 'INFO  10:00:00,001 Connect: DONE                     [SwingWorker-pool-1-thread-1] SessionImpl.work',
    activity: `[activity] ${new Date().toISOString()} ws_open ip=192.0.2.1`,
    systemd: { MESSAGE: 'Stopping xmage-proxy.service', SYSLOG_IDENTIFIER: 'systemd' },
    exception: 'java.lang.IllegalStateException: another trace',
  };
  for (const [name, other] of Object.entries(others)) {
    assert.deepEqual(await detailsOf(`cut-${name}`, [FAIL, WRAPPER, FRAME, other, REFUSED]), [WRAPPER], name);
  }
});
