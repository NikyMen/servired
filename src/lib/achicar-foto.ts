import sharp from "sharp";

/**
 * Achica una foto subida antes de guardarla.
 *
 * Una foto de celular pesa de 3 a 8 MB y tiene 4000 px de lado: nadie la mira
 * a ese tamaño en ServiRed, y servirla así (o que el optimizador la tenga que
 * leer entera cada vez) es lo que hacía lentas las pantallas con fotos en el
 * celular. Queda en 2000 px de lado como máximo, con el mismo formato (así la
 * extensión y la URL no cambian) y girada según el EXIF, que se descarta.
 *
 * Si sharp falla o el resultado no es más chico, vuelve el original: achicar
 * es una mejora, nunca un motivo para rechazar una subida.
 */
export const LADO_MAXIMO = 2000;

export async function achicarFoto(buffer: Buffer, type: string): Promise<Buffer> {
  if (type !== "image/jpeg" && type !== "image/png" && type !== "image/webp") return buffer;
  try {
    let img = sharp(buffer, { failOn: "none" }).rotate().resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: "inside", withoutEnlargement: true });
    img = type === "image/jpeg" ? img.jpeg({ quality: 82, mozjpeg: true }) : type === "image/png" ? img.png({ compressionLevel: 9, palette: true, quality: 90 }) : img.webp({ quality: 80 });
    const salida = await img.toBuffer();
    return salida.length < buffer.length ? salida : buffer;
  } catch (error) {
    console.error("[upload] no se pudo achicar la foto:", error);
    return buffer;
  }
}
