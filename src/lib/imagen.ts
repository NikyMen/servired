/**
 * Fotos subidas por la gente, achicadas para mostrar.
 *
 * Los archivos de /uploads son las fotos tal cual las sacó el celular (de 3 a
 * 8 MB). Para una miniatura de 160 px eso es tirar datos: esta URL pasa por el
 * optimizador de Next (`/_next/image`), que la recorta al ancho pedido, la
 * convierte a WebP y la guarda en caché. El enlace para verla entera sigue
 * siendo la URL original.
 *
 * `ancho` tiene que ser uno de los tamaños que acepta Next (imageSizes y
 * deviceSizes por defecto); si no, responde 400.
 */
export type AnchoFoto = 64 | 128 | 256 | 384 | 640 | 828 | 1080 | 1200 | 1920;

export function fotoChica(url: string, ancho: AnchoFoto): string;
export function fotoChica(url: string | null | undefined, ancho: AnchoFoto): string | null | undefined;
export function fotoChica(url: string | null | undefined, ancho: AnchoFoto) {
  if (!url || !/^\/uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(url)) return url;
  return `/_next/image?url=${encodeURIComponent(url)}&w=${ancho}&q=75`;
}
