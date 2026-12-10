import assert from "node:assert/strict";
import test from "node:test";
import { emailValido, estadoDesdeMercadoPago, sumarMes, vencimientoProvisorio, vencimientoTrasCobro } from "../src/lib/suscripciones-utils";

const d = (iso: string) => new Date(iso);

test("sumar un mes respeta el día, y si no existe usa el último del mes", () => {
  assert.equal(sumarMes(d("2026-03-10T12:00:00Z")).toISOString(), "2026-04-10T12:00:00.000Z");
  assert.equal(sumarMes(d("2026-01-31T12:00:00Z")).toISOString(), "2026-02-28T12:00:00.000Z");
  assert.equal(sumarMes(d("2026-12-15T12:00:00Z")).toISOString(), "2027-01-15T12:00:00.000Z");
});

test("un cobro aprobado da un mes más tres días, y nunca acorta lo que ya tenía", () => {
  assert.equal(vencimientoTrasCobro(null, d("2026-03-10T12:00:00Z")).toISOString(), "2026-04-13T12:00:00.000Z");
  const largo = d("2026-09-01T00:00:00Z");
  assert.equal(vencimientoTrasCobro(largo, d("2026-03-10T12:00:00Z")), largo);
});

test("al activarse da unos días mientras llega el primer cobro", () => {
  const ahora = d("2026-03-10T12:00:00Z");
  assert.equal(vencimientoProvisorio(null, ahora).toISOString(), "2026-03-13T12:00:00.000Z");
  const largo = d("2026-04-13T12:00:00Z");
  assert.equal(vencimientoProvisorio(largo, ahora), largo);
});

test("estados de Mercado Pago", () => {
  assert.equal(estadoDesdeMercadoPago("authorized"), "activa");
  assert.equal(estadoDesdeMercadoPago("paused"), "pausada");
  assert.equal(estadoDesdeMercadoPago("cancelled"), "cancelada");
  assert.equal(estadoDesdeMercadoPago("pending"), "pendiente");
  assert.equal(estadoDesdeMercadoPago(undefined), "pendiente");
});

test("correo de Mercado Pago", () => {
  assert.equal(emailValido("pro@gmail.com"), true);
  assert.equal(emailValido("sin-arroba"), false);
  assert.equal(emailValido("a b@c.com"), false);
});
