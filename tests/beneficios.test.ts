import assert from "node:assert/strict";
import test from "node:test";
import { nivelActivo, tieneBeneficio } from "../src/lib/beneficios";
import { compararOrdenPorDefecto } from "../src/lib/search";
import { sanearPlanes } from "../src/lib/planes-config";

const ahora = new Date("2026-06-01T12:00:00Z");
const hasta = new Date("2026-06-10T00:00:00Z");

test("el nivel vale mientras no se venza la fecha pagada", () => {
  assert.equal(nivelActivo({ nivelPlan: 2, planHasta: hasta }, ahora), 2);
  assert.equal(nivelActivo({ nivelPlan: 2, planHasta: new Date("2026-05-31T00:00:00Z") }, ahora), 0);
  assert.equal(nivelActivo({ nivelPlan: 1, planHasta: null }, ahora), 0);
  assert.equal(nivelActivo({}, ahora), 0);
});

test("Premium tiene WhatsApp y tarjeta; destacado, video y métricas son de Premium Plus", () => {
  const premium = { nivelPlan: 1, planHasta: hasta };
  const plus = { nivelPlan: 2, planHasta: hasta };
  assert.equal(tieneBeneficio(premium, "whatsapp", ahora), true);
  assert.equal(tieneBeneficio(premium, "tarjeta", ahora), true);
  for (const b of ["destacado", "video", "metricas"] as const) {
    assert.equal(tieneBeneficio(premium, b, ahora), false);
    assert.equal(tieneBeneficio(plus, b, ahora), true);
  }
  assert.equal(tieneBeneficio({ nivelPlan: 0, planHasta: hasta }, "whatsapp", ahora), false);
});

test("orden por defecto: fijados, después destacados por sorteo, después los nuevos", () => {
  const fijo = { id: "fijo", posicionFija: 1, createdAt: new Date("2020-01-01") };
  const nuevo = { id: "nuevo", createdAt: new Date("2026-05-01") };
  const d1 = { id: "d1", destacado: true, rotacion: 0.9, createdAt: new Date("2021-01-01") };
  const d2 = { id: "d2", destacado: true, rotacion: 0.1, createdAt: new Date("2021-01-01") };
  const orden = [nuevo, d1, fijo, d2].sort(compararOrdenPorDefecto).map((p) => p.id);
  assert.deepEqual(orden, ["fijo", "d2", "d1", "nuevo"]);
});

test("el nivel de un plan: gratis siempre 0, pago sin nivel guardado es Premium", () => {
  const config = sanearPlanes({ planes: [{ name: "Gratis", monthlyPrice: 0, nivel: 2 }, { name: "Viejo", monthlyPrice: 5000 }, { name: "Top", monthlyPrice: 9000, nivel: 2 }] });
  assert.deepEqual(config.planes.map((p) => p.nivel), [0, 1, 2]);
});
