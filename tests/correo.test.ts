import assert from "node:assert/strict";
import test from "node:test";
import { mismoCorreo } from "../src/lib/correo";

test("los dos correos del alta se comparan sin mayúsculas ni espacios", () => {
  assert.ok(mismoCorreo("Juana@Example.com ", "juana@example.com"));
  assert.ok(!mismoCorreo("juana@example.com", "juana@exmaple.com"));
  assert.ok(!mismoCorreo("juana@example.com", ""));
});
