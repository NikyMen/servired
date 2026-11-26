import assert from "node:assert/strict";
import { test } from "node:test";
import { analizarDocumento, conMargen, diferencia, recorteDocumento, recorteEnFoto } from "../src/lib/document-capture";

const width = 320, height = 202;
function imagen(pixel: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = pixel(x, y); data[i + 3] = 255;
  }
  return data;
}

test("no captura oscuridad, reflejos ni superficies sin detalle", () => {
  for (const valor of [15, 255, 160]) {
    const data = imagen(() => valor);
    const previo = analizarDocumento(data, width, height);
    assert.ok(analizarDocumento(data, width, height, previo.gris).mensaje);
  }
});

test("requiere una imagen enfocada y estable entre fotogramas", () => {
  const data = imagen((x, y) => x % 13 < 3 && y % 16 < 9 ? 45 : 190);
  const primero = analizarDocumento(data, width, height);
  assert.ok(primero.mensaje);
  assert.equal(analizarDocumento(data, width, height, primero.gris).mensaje, null);
  const movida = imagen((x, y) => (x + 5) % 13 < 3 && y % 16 < 9 ? 45 : 190);
  assert.match(analizarDocumento(movida, width, height, primero.gris).mensaje!, /quieto/);
});

test("el recorte coincide con un marco centrado de DNI en ambas orientaciones", () => {
  for (const [w, h] of [[1920, 1080], [1080, 1920]]) {
    const crop = recorteDocumento(w, h);
    assert.ok(crop.x > 0 && crop.y > 0);
    assert.ok(crop.width <= w && crop.height <= h);
    assert.ok(Math.abs(crop.width / crop.height - 1.586) < 0.001);
    assert.equal(crop.x * 2 + crop.width, w);
    assert.equal(crop.y * 2 + crop.height, h);
  }
});

test("el margen agranda el recorte sin salirse de la imagen", () => {
  const crop = recorteDocumento(1920, 1080);
  const grande = conMargen(crop, 1920, 1080);
  assert.ok(grande.width > crop.width && grande.height > crop.height);
  assert.ok(grande.x >= 0 && grande.y >= 0 && grande.x + grande.width <= 1920 && grande.y + grande.height <= 1080);
});

test("el marco del video 16:9 cae en la zona centrada de una foto 4:3", () => {
  const crop = recorteDocumento(1920, 1080);
  const enFoto = recorteEnFoto(crop, { width: 1920, height: 1080 }, { width: 4000, height: 3000 });
  assert.ok(Math.abs(enFoto.width / enFoto.height - 1.586) < 0.001);
  assert.ok(Math.abs(enFoto.x * 2 + enFoto.width - 4000) < 0.001);
  assert.ok(Math.abs(enFoto.y * 2 + enFoto.height - 3000) < 0.001);
  assert.ok(enFoto.width > crop.width * 2);
});

test("la diferencia ignora el brillo general pero detecta otra imagen", () => {
  const a = Uint8Array.from({ length: 400 }, (_, i) => (i * 37) % 200);
  const masClara = a.map((v) => v + 30);
  const otra = Uint8Array.from({ length: 400 }, (_, i) => (i * 91) % 200);
  assert.ok(diferencia(a, masClara) < 1);
  assert.ok(diferencia(a, otra) > 28);
});
