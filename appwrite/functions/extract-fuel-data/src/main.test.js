import assert from "node:assert/strict";
import test from "node:test";

import handler, * as mainModule from "./main.js";

test("creates a request id in the Node runtime without a global crypto object", async () => {
  const originalCrypto = globalThis.crypto;
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: undefined,
  });

  try {
    const result = await handler({
      req: { headers: {}, variables: {}, body: null },
      res: { json: (payload) => payload },
      log: () => undefined,
      error: () => undefined,
    });

    assert.equal(result.skipped, true);
    assert.equal(result.reason, "empty payload");
    assert.match(result.requestId, /^[0-9a-f-]{36}$/i);
  } finally {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: originalCrypto,
    });
  }
});

test("normalizes Appwrite ArrayBuffer downloads to a Node Buffer", () => {
  assert.equal(typeof mainModule.normalizeFileBuffer, "function");

  const input = new Uint8Array([1, 2, 3]).buffer;
  const result = mainModule.normalizeFileBuffer(input);

  assert.equal(Buffer.isBuffer(result), true);
  assert.deepEqual([...result], [1, 2, 3]);
});
