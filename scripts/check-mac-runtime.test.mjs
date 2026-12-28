import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkRuntime, machOProblem } from "./check-mac-runtime.mjs";

/** A minimal Mach-O: header, one LC_CODE_SIGNATURE, two pages of code and their signature. */
function machO({ cpu = 0x0100000c, signed = true } = {}) {
  const page = 4096;
  const code = Buffer.alloc(page + 100, 7);
  code.writeUInt32BE(0xcffaedfe, 0);
  code.writeUInt32LE(cpu, 4);
  code.writeUInt32LE(1, 16);
  code.writeUInt32LE(signed ? 0x1d : 0x19, 32);
  code.writeUInt32LE(16, 36);
  code.writeUInt32LE(code.length, 40);
  const directory = Buffer.alloc(44 + 2 * 32);
  directory.writeUInt32BE(0xfade0c02, 0);
  directory.writeUInt32BE(44, 16);
  directory.writeUInt32BE(2, 28);
  directory.writeUInt32BE(code.length, 32);
  directory.set([32, 2, 0, 12], 36);
  [code.subarray(0, page), code.subarray(page)].forEach((bytes, i) =>
    crypto.createHash("sha256").update(bytes).digest().copy(directory, 44 + i * 32));
  const superBlob = Buffer.alloc(20);
  superBlob.writeUInt32BE(0xfade0cc0, 0);
  superBlob.writeUInt32BE(1, 8);
  superBlob.writeUInt32BE(20, 16);
  return Buffer.concat([code, superBlob, directory]);
}

test("an arm64 file with its signature intact is fine", () => {
  assert.equal(machOProblem(machO()), null);
});

test("an Intel, unsigned or altered file is not", () => {
  assert.equal(machOProblem(machO({ cpu: 0x01000007 })), "not arm64");
  assert.equal(machOProblem(machO({ signed: false })), "not signed");
  const altered = machO();
  altered[5000 - 900] ^= 1;
  assert.equal(machOProblem(altered), "changed after it was signed");
});

test("a runtime linked for the machine that builds it is refused", () => {
  assert.equal(machOProblem(Buffer.concat([Buffer.from("\x7fELF"), Buffer.alloc(60)])), "a Linux or Windows binary");
  assert.equal(machOProblem(Buffer.from("# just a text file, long enough to be read as a header")), undefined);
});

test("every native file of the runtime is checked, and there must be some", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "runtime-"));
  fs.writeFileSync(path.join(dir, "release"), "text");
  assert.equal(checkRuntime(dir).problems.length, 1);
  fs.mkdirSync(path.join(dir, "bin"));
  fs.writeFileSync(path.join(dir, "bin", "java"), machO());
  assert.deepEqual(checkRuntime(dir), { checked: 1, problems: [] });
  fs.writeFileSync(path.join(dir, "bin", "bad"), machO({ signed: false }));
  assert.match(checkRuntime(dir).problems[0], /bad: not signed$/);
});
