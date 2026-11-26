/** Lado chico de la imagen de análisis: alcanza para medir luz, foco y movimiento sin gastar batería. */
export const ANALISIS_ANCHO = 240;
export const ANALISIS_ALTO = 151;

/**
 * Analiza el recorte del encuadre, sin enviar imágenes a servicios externos.
 * Los umbrales son tolerantes al ruido normal del sensor de un celular: la idea
 * es disparar apenas la foto sirve, no esperar una toma perfecta.
 */
export function analizarDocumento(data: Uint8ClampedArray, width: number, height: number, anterior?: Uint8Array) {
  const gris = new Uint8Array(width * height);
  let luz = 0, blancos = 0, movimiento = 0, detalle = 0, bordes = 0;
  for (let i = 0; i < gris.length; i++) {
    gris[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
    luz += gris[i];
    if (gris[i] > 250) blancos++;
    if (anterior) movimiento += Math.abs(gris[i] - anterior[i]);
  }
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    const laplaciano = 4 * gris[i] - gris[i - 1] - gris[i + 1] - gris[i - width] - gris[i + width];
    detalle += laplaciano * laplaciano;
    if (Math.abs(gris[i] - gris[i - 1]) > 20) bordes++;
  }
  const n = gris.length;
  const nitidez = detalle / n;
  const mensaje = luz / n < 45 ? "Buscá más luz."
    : blancos / n > 0.25 ? "Hay un reflejo fuerte: inclinalo un poco."
    : nitidez < 60 || bordes / n < 0.015 ? "Acercá el DNI al marco."
    : !anterior || movimiento / n > 7 ? "Quedate quieto un segundo…"
    : null;
  return { gris, mensaje, nitidez };
}

/** Marco con proporción de tarjeta; el video usa object-fit: contain. */
export function recorteDocumento(width: number, height: number) {
  const w = Math.min(width * 0.88, height * 0.78 * 1.586);
  const h = w / 1.586;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

/** Agranda el recorte un poco para no cortar los bordes del DNI si quedó corrido. */
export function conMargen(crop: { x: number; y: number; width: number; height: number }, width: number, height: number, margen = 0.06) {
  const dx = crop.width * margen, dy = crop.height * margen;
  const x = Math.max(0, crop.x - dx), y = Math.max(0, crop.y - dy);
  return { x, y, width: Math.min(width, crop.x + crop.width + dx) - x, height: Math.min(height, crop.y + crop.height + dy) - y };
}

/**
 * Lleva el recorte del video a la foto de alta resolución. El video suele ser un
 * recorte centrado del sensor (16:9 dentro de 4:3), así que se busca la zona
 * centrada de la foto con la proporción del video y se escala.
 */
export function recorteEnFoto(crop: { x: number; y: number; width: number; height: number }, video: { width: number; height: number }, foto: { width: number; height: number }) {
  const aspectoVideo = video.width / video.height;
  const zonaW = Math.min(foto.width, foto.height * aspectoVideo);
  const zonaH = zonaW / aspectoVideo;
  const escala = zonaW / video.width;
  return {
    x: (foto.width - zonaW) / 2 + crop.x * escala,
    y: (foto.height - zonaH) / 2 + crop.y * escala,
    width: crop.width * escala,
    height: crop.height * escala,
  };
}

/**
 * Diferencia media entre dos miniaturas en gris (0 = iguales), sin contar el
 * brillo general: la foto y el video de la cámara salen con exposición distinta.
 */
export function diferencia(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length || !a.length) return 255;
  let sumaA = 0, sumaB = 0;
  for (let i = 0; i < a.length; i++) { sumaA += a[i]; sumaB += b[i]; }
  const corrimiento = (sumaA - sumaB) / a.length;
  let total = 0;
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i] - corrimiento);
  return total / a.length;
}
