import assert from "node:assert/strict";
import test from "node:test";
import { formatGymAccountCode, formatGymCode, gymCodePrefix } from "./account-ids";

test("gym ID prefixes use the first two letters and pad short names", () => {
  assert.equal(gymCodePrefix("Clieto Fitness"), "GYM-CL");
  assert.equal(gymCodePrefix("C1"), "GYM-CX");
  assert.equal(gymCodePrefix("24"), "GYM-XX");
  assert.equal(formatGymCode("GYM-CL", BigInt(1)), "GYM-CL");
  assert.equal(formatGymCode("GYM-CL", BigInt(2)), "GYM-CL-01");
  assert.equal(formatGymCode("GYM-CL", BigInt(3)), "GYM-CL-02");
  assert.equal(formatGymCode("GYM-CL", BigInt(4)), "GYM-CL-03");
  assert.equal(formatGymCode("GYM-CL", BigInt(101)), "GYM-CL-100");
});

test("member and trainer IDs use separate labels and expand beyond four digits", () => {
  assert.equal(formatGymAccountCode("GYM-CL", "MEMBER", BigInt(1)), "GYM-CL-MEM-0001");
  assert.equal(formatGymAccountCode("GYM-CL", "TRAINER", BigInt(1)), "GYM-CL-TRN-0001");
  assert.equal(formatGymAccountCode("GYM-CL-01", "MEMBER", BigInt(1)), "GYM-CL-01-MEM-0001");
  assert.equal(formatGymAccountCode("GYM-CL-01", "TRAINER", BigInt(1)), "GYM-CL-01-TRN-0001");
  assert.equal(formatGymAccountCode("GYM-CL", "MEMBER", BigInt(10000)), "GYM-CL-MEM-10000");
});
