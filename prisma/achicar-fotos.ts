/**
 * Una sola vez: achica las fotos que ya estaban en public/uploads antes de que
 * saveUpload empezara a achicarlas al subir (ver src/lib/achicar-foto.ts).
 *
 * Reescribe cada archivo en el mismo lugar, con el mismo nombre y formato: las
 * URL guardadas en la base no cambian. Solo toca los que salen más chicos.
 * Correrlo de nuevo no cambia nada (ya están en 2000 px).
 *
 *   pnpm exec tsx prisma/achicar-fotos.ts
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { achicarFoto } from "../src/lib/achicar-foto";

const DIR = path.join(process.cwd(), "public", "uploads");
const TIPO: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

async function main() {
  let antes = 0, despues = 0, tocados = 0;
  for (const nombre of await readdir(DIR)) {
    const tipo = TIPO[nombre.split(".").pop() ?? ""];
    if (!tipo || !/^[a-f0-9]{32}\./.test(nombre)) continue;
    const ruta = path.join(DIR, nombre);
    const original = await readFile(ruta);
    const chica = await achicarFoto(original, tipo);
    antes += original.length;
    despues += chica.length;
    if (chica !== original) {
      await writeFile(ruta, chica);
      tocados++;
    }
  }
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
  console.log(`Achicadas ${tocados} fotos: ${mb(antes)} MB → ${mb(despues)} MB`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
