import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import test, { after, before } from "node:test";
import type { PrismaClient } from "@prisma/client";

const directory = mkdtempSync(join(tmpdir(), "servired-enlace-"));
const databaseUrl = `file:${join(directory, "test.db").replaceAll("\\", "/")}`;
const originalUrl = process.env.DATABASE_URL;
let prisma: PrismaClient;
let enlace: typeof import("../src/lib/perfil-enlace").enlacePerfil;
let resolver: typeof import("../src/lib/perfil-enlace").idDePerfil;

before(async () => {
  process.env.DATABASE_URL = databaseUrl;
  writeFileSync(join(directory, "test.db"), "");
  const require = createRequire(import.meta.url);
  execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "db", "push", "--schema", "prisma/schema.prisma", "--skip-generate"], {
    env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: "pipe",
  });
  prisma = (await import("../src/lib/prisma")).prisma;
  ({ enlacePerfil: enlace, idDePerfil: resolver } = await import("../src/lib/perfil-enlace"));
  await prisma.category.create({ data: { id: "categoria", slug: "categoria", name: "Categoría", icon: "test" } });
  await prisma.professional.createMany({ data: ["a", "b", "c"].map((id) => ({ id, name: "María González", headline: "Contadora", zone: "Prueba", priceFrom: 0, categoryId: "categoria" })) });
});

after(async () => {
  if (prisma) await prisma.$disconnect();
  if (originalUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalUrl;
  const target = resolve(directory);
  if (target.startsWith(resolve(tmpdir()) + sep) && basename(target).startsWith("servired-enlace-")) rmSync(target, { recursive: true, force: true });
});

test("el enlace sale del nombre, no se repite y no cambia aunque cambie el nombre", async () => {
  assert.equal(await enlace("a", "María González"), "maria-gonzalez");
  assert.equal(await enlace("b", "María González"), "maria-gonzalez-2");
  assert.equal(await enlace("a", "María G. de Pérez"), "maria-gonzalez");
  assert.equal(await resolver("maria-gonzalez"), "a");
  assert.equal(await resolver("maria-gonzalez-2"), "b");
});

test("dos descargas a la vez dan el mismo enlace", async () => {
  const [uno, dos] = await Promise.all([enlace("c", "María González"), enlace("c", "María González")]);
  assert.equal(uno, "maria-gonzalez-3");
  assert.equal(dos, uno);
});

test("un id sigue andando y lo desconocido queda como vino", async () => {
  assert.equal(await resolver("cmuoff0mo02cukvl5abcp5cf6"), "cmuoff0mo02cukvl5abcp5cf6");
  assert.equal(await resolver("nadie"), "nadie");
  assert.equal(await enlace("a2", "¡!"), "a2", "sin letras no hay enlace: queda el id");
});
