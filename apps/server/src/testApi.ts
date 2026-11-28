import { randomUUID } from "node:crypto";
import { createEndpoint } from "@colyseus/core";
import { run } from "./api";
import type { Delta } from "./data/types";
import { services } from "./services";

/**
 * SOLO PARA PRUEBAS E2E (ENABLE_TEST_API=1 y NODE_ENV distinto de production).
 * Permite dar recursos a la cuenta de prueba para ejercitar la interfaz.
 */
export function testEndpoints() {
  return {
    testGrant: createEndpoint("/api/test/grant", { method: "POST" }, async (ctx) =>
      run(ctx, async ({ userId, body }) => {
        const delta = body as Delta;
        await services().store.apply(userId, `test:${randomUUID()}`, "test", delta);
        return { ok: true };
      }),
    ),
  };
}
