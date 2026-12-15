import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { open, seal } from "./secrets.ts";

const k = randomBytes(32).toString("base64");

test("seal/open round trip, bound to its account", () => {
  const s = seal('{"key":"abc","secret":"xyz"}', "acc_1", k);
  assert.ok(!s.ciphertext.toString("utf8").includes("xyz"));
  assert.equal(open(s, "acc_1", k), '{"key":"abc","secret":"xyz"}');
  assert.throws(() => open(s, "acc_2", k), "wrong account fails");
  assert.throws(() => open(s, "acc_1", randomBytes(32).toString("base64")), "wrong key fails");
});
