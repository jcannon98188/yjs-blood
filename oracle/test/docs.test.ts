import { test } from "node:test";
import assert from "node:assert/strict";

import { documents, synced } from "../src/docs.ts";

test("the Blood code in the documentation is the code of the examples", () => {
  for (const document of documents()) {
    const { actual, expected } = synced(document);
    assert.equal(actual, expected, `${document}: run \`node src/docs.ts\` in oracle/`);
  }
});
