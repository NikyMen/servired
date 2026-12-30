import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { dniLegible, edad, herramientasLegibles, nombreCompleto, periodoExperiencia, type DatosCv } from "@/lib/curriculum";

/**
 * El CV en PDF, armado a mano con pdf-lib (JavaScript puro, sin Chrome ni
 * binarios en el servidor). Varias personas van en un mismo archivo, cada una
 * desde una hoja nueva: así sale «Descargar todos los CV».
 */

export type CvParaPdf = {
  datos: DatosCv;
  actualizado: Date;
  /** JPG ya achicado, o null para dibujar las iniciales. */
  foto: Buffer | null;
  /** Nombre del CV propio que subió, si subió uno: va como nota. */
  adjunto: string | null;
  servired: {
    oficio: string;
    tipo: string;
    rubros: string[];
    calificacion: { promedio: number; opiniones: number } | null;
    trabajos: number;
    muestras: number;
    perfilUrl: string;
  } | null;
};

/** Desde cuántos trabajos, y desde cuántas opiniones, se muestran en el CV: antes, un número bajo juega en contra. */
export const MINIMO_CV = 5;

/** Los renglones de «En ServiRed». La calificación y los trabajos no se nombran hasta llegar al mínimo. */
export function datosServired(s: NonNullable<CvParaPdf["servired"]>): [string, string][] {
  const datos: [string, string][] = [["Oficio o profesión", `${s.oficio} (${s.tipo.toLowerCase()} con identidad verificada)`]];
  if (s.rubros.length) datos.push(["Rubros", s.rubros.join(", ")]);
  if (s.calificacion && s.calificacion.opiniones >= MINIMO_CV) datos.push(["Calificación", `${s.calificacion.promedio.toFixed(1)} de 5 (${s.calificacion.opiniones} opiniones)`]);
  if (s.trabajos >= MINIMO_CV) datos.push(["Trabajos terminados por ServiRed", String(s.trabajos)]);
  if (s.muestras) datos.push(["Muestras de trabajos publicadas", String(s.muestras)]);
  datos.push(["Perfil público", s.perfilUrl]);
  return datos;
}

const A4 = { ancho: 595.28, alto: 841.89 };
const MARGEN = 48;
const ANCHO_UTIL = A4.ancho - MARGEN * 2;

const AZUL = rgb(0.09, 0.15, 0.29);
const VERDE = rgb(0.29, 0.66, 0.36);
const GRIS = rgb(0.38, 0.42, 0.5);
const GRIS_CLARO = rgb(0.88, 0.9, 0.93);
const TEXTO = rgb(0.12, 0.14, 0.18);

/*
 * Las fuentes estándar del PDF solo saben WinAnsi (latín-1 y unos pocos
 * signos). Lo demás (emojis, flechas) se cae en silencio en vez de romper el
 * archivo entero por un carácter.
 */
const EXTRAS_WINANSI = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
export function limpiarParaPdf(valor: string) {
  return Array.from(valor.normalize("NFC").replace(/\t/g, " ").replace(/\r\n?/g, "\n"))
    .filter((c) => c === "\n" || (c >= " " && c <= "~") || (c >= " " && c <= "ÿ") || EXTRAS_WINANSI.has(c))
    .join("");
}

/** Corta un texto en renglones que entran en `ancho`, respetando los saltos. */
export function renglones(valor: string, fuente: Pick<PDFFont, "widthOfTextAtSize">, tamano: number, ancho: number) {
  const salida: string[] = [];
  for (const parrafo of limpiarParaPdf(valor).split("\n")) {
    const palabras = parrafo.split(/ +/).filter(Boolean);
    if (palabras.length === 0) {
      salida.push("");
      continue;
    }
    let actual = "";
    for (let palabra of palabras) {
      // Una palabra más larga que el renglón (un link, un mail) se parte.
      while (fuente.widthOfTextAtSize(palabra, tamano) > ancho) {
        let corte = palabra.length - 1;
        while (corte > 1 && fuente.widthOfTextAtSize(palabra.slice(0, corte), tamano) > ancho) corte--;
        if (actual) { salida.push(actual); actual = ""; }
        salida.push(palabra.slice(0, corte));
        palabra = palabra.slice(corte);
      }
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho) actual = prueba;
      else {
        salida.push(actual);
        actual = palabra;
      }
    }
    if (actual) salida.push(actual);
  }
  return salida;
}

type Fuentes = { normal: PDFFont; negrita: PDFFont };

/** Lápiz que baja por la hoja y abre otra cuando no entra lo que sigue. */
class Hoja {
  pagina: PDFPage;
  y: number;
  constructor(private doc: PDFDocument, private f: Fuentes, private pie: string) {
    this.pagina = this.nueva();
    this.y = A4.alto - MARGEN;
  }

  private nueva() {
    const pagina = this.doc.addPage([A4.ancho, A4.alto]);
    pagina.drawText(limpiarParaPdf(this.pie), { x: MARGEN, y: 26, size: 8, font: this.f.normal, color: GRIS });
    return pagina;
  }

  espacio(alto: number) {
    if (this.y - alto < MARGEN + 10) {
      this.pagina = this.nueva();
      this.y = A4.alto - MARGEN;
    }
  }

  texto(valor: string, { tamano = 10, negrita = false, color = TEXTO, x = MARGEN, ancho = ANCHO_UTIL, interlineado = 1.35 } = {}) {
    const fuente = negrita ? this.f.negrita : this.f.normal;
    for (const renglon of renglones(valor, fuente, tamano, ancho)) {
      this.espacio(tamano * interlineado);
      this.y -= tamano * interlineado;
      if (renglon) this.pagina.drawText(renglon, { x, y: this.y, size: tamano, font: fuente, color });
    }
  }

  seccion(titulo: string) {
    this.espacio(40);
    this.y -= 14;
    this.pagina.drawText(limpiarParaPdf(titulo.toUpperCase()), { x: MARGEN, y: this.y - 10, size: 10, font: this.f.negrita, color: VERDE });
    this.y -= 15;
    this.pagina.drawLine({ start: { x: MARGEN, y: this.y }, end: { x: A4.ancho - MARGEN, y: this.y }, thickness: 0.8, color: GRIS_CLARO });
    this.y -= 2;
  }

  /** «Rótulo: valor» en un renglón, con el rótulo en negrita. */
  dato(rotulo: string, valor: string) {
    if (!valor.trim()) return;
    const r = `${limpiarParaPdf(rotulo)}: `;
    // El espacio de la negrita queda corto: unos puntos más para que no se pegue.
    const anchoRotulo = this.f.negrita.widthOfTextAtSize(r, 10) + 2;
    const lineas = renglones(valor, this.f.normal, 10, ANCHO_UTIL - anchoRotulo);
    lineas.forEach((linea, i) => {
      this.espacio(13.5);
      this.y -= 13.5;
      if (i === 0) this.pagina.drawText(r, { x: MARGEN, y: this.y, size: 10, font: this.f.negrita, color: TEXTO });
      if (linea) this.pagina.drawText(linea, { x: MARGEN + anchoRotulo, y: this.y, size: 10, font: this.f.normal, color: TEXTO });
    });
  }

  aire(alto: number) {
    this.y -= alto;
  }
}

function fechaCorta(fecha: Date) {
  return fecha.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });
}

function iniciales(d: DatosCv) {
  return `${d.nombre.trim()[0] ?? ""}${d.apellido.trim()[0] ?? ""}`.toUpperCase() || "CV";
}

/**
 * Los renglones de arriba del CV, en el orden que pidió el cliente: apellido y
 * nombre; sexo, edad y DNI; teléfono y mail; ciudad y dirección. El nivel
 * educativo va en «Formación académica».
 */
export function encabezadoCv(d: DatosCv, hoy = new Date()) {
  const anios = edad(d.nacimiento, hoy);
  return [
    [d.apellido.trim(), d.nombre.trim()].filter(Boolean).join(", "),
    [d.sexo && d.sexo !== "Prefiero no decirlo" ? d.sexo : "", anios != null ? `${anios} años` : "", d.dni ? `DNI ${dniLegible(d.dni)}` : ""].filter(Boolean).join(" · "),
    [d.telefono, d.email].filter(Boolean).join(" · "),
    [d.localidad, d.direccion.trim()].filter(Boolean).join(" · "),
  ].filter(Boolean);
}

async function dibujarCv(doc: PDFDocument, f: Fuentes, cv: CvParaPdf) {
  const d = cv.datos;
  const hoja = new Hoja(doc, f, `CV de ${nombreCompleto(d)} · generado en ServiRed el ${fechaCorta(new Date())} · actualizado el ${fechaCorta(cv.actualizado)}`);
  const p = hoja.pagina;

  // Encabezado: foto o iniciales, nombre, datos personales y a qué se dedica.
  const lado = 78;
  const xFoto = A4.ancho - MARGEN - lado;
  const yFoto = A4.alto - MARGEN - lado;
  let imagen: PDFImage | null = null;
  if (cv.foto) {
    try { imagen = await doc.embedJpg(cv.foto); } catch { imagen = null; }
  }
  if (imagen) p.drawImage(imagen, { x: xFoto, y: yFoto, width: lado, height: lado });
  else {
    p.drawRectangle({ x: xFoto, y: yFoto, width: lado, height: lado, color: AZUL });
    const ini = limpiarParaPdf(iniciales(d));
    p.drawText(ini, { x: xFoto + (lado - f.negrita.widthOfTextAtSize(ini, 26)) / 2, y: yFoto + lado / 2 - 9, size: 26, font: f.negrita, color: rgb(1, 1, 1) });
  }

  const anchoTexto = ANCHO_UTIL - lado - 16;
  const [titulo, ...renglonesDatos] = encabezadoCv(d);
  hoja.texto(titulo, { tamano: 22, negrita: true, color: AZUL, ancho: anchoTexto, interlineado: 1.15 });
  hoja.aire(4);
  for (const renglon of renglonesDatos) hoja.texto(renglon, { tamano: 10, color: GRIS, ancho: anchoTexto });
  if (cv.servired) {
    hoja.aire(3);
    hoja.texto(`${cv.servired.oficio} · ${cv.servired.tipo}`, { tamano: 11, color: VERDE, negrita: true, ancho: anchoTexto });
  }
  hoja.y = Math.min(hoja.y, yFoto - 4);

  if (d.perfil.trim()) {
    hoja.seccion("Perfil profesional");
    hoja.texto(d.perfil.trim());
  }

  hoja.seccion("Experiencia laboral");
  if (d.tieneExperiencia === "Sí" && d.experiencias.length) {
    for (const x of d.experiencias) {
      hoja.aire(3);
      hoja.texto(`${x.puesto} — ${x.empresa}`, { negrita: true, tamano: 10.5 });
      const periodo = periodoExperiencia(x);
      if (periodo) hoja.texto(periodo, { tamano: 9, color: GRIS });
      if (x.tareas.trim()) hoja.texto(x.tareas.trim(), { tamano: 9.5 });
      if (x.aCargo === "Sí") hoja.texto(`Personas a cargo${x.aCargoDetalle.trim() ? `: ${x.aCargoDetalle.trim()}` : ": sí"}`, { tamano: 9.5, color: GRIS });
    }
    hoja.aire(3);
  } else {
    hoja.texto("Sin experiencia laboral previa.", { color: GRIS });
  }
  hoja.dato("Trabaja actualmente", d.trabajaActualmente);
  hoja.dato("Años de experiencia en su profesión", d.aniosExperiencia);
  hoja.dato("Lideró equipos de trabajo", d.lideroEquipos === "Sí" && d.cantidadACargo ? `Sí, ${d.cantidadACargo} personas a cargo` : d.lideroEquipos);
  hoja.dato("Experiencia en supervisión o gerencia", d.supervision);

  if (cv.servired) {
    hoja.seccion("En ServiRed");
    for (const [etiqueta, valor] of datosServired(cv.servired)) hoja.dato(etiqueta, valor);
  }

  hoja.seccion("Formación académica");
  hoja.dato("Nivel educativo más alto", d.nivelEducativo);
  for (const e of d.estudios) {
    hoja.aire(3);
    hoja.texto(e.titulo, { negrita: true, tamano: 10.5 });
    hoja.texto([e.institucion, e.inicio ? `desde ${e.inicio}` : "", e.estado].filter(Boolean).join(" · "), { tamano: 9.5, color: GRIS });
  }

  if (d.cursos.length) {
    hoja.seccion("Cursos y capacitaciones");
    for (const c of d.cursos) hoja.texto(`• ${[c.nombre, c.institucion, c.anio].filter(Boolean).join(" · ")}`);
  }

  const herramientas = herramientasLegibles(d);
  if (d.idiomas.length || herramientas.length || d.software.trim()) {
    hoja.seccion("Idiomas y herramientas");
    if (d.idiomas.length) hoja.dato("Idiomas", d.idiomas.map((i) => `${i.idioma} (${i.nivel.toLowerCase()})`).join(", "));
    if (herramientas.length) hoja.dato("Herramientas informáticas", herramientas.join(", "));
    if (d.software.trim()) hoja.dato("Software específico", d.software.trim());
  }

  hoja.seccion("Disponibilidad y búsqueda");
  // Con las opciones en la etiqueta, así se entiende a qué se refiere cada una.
  hoja.dato("Modalidad – Presencial/Remoto", d.modalidad);
  hoja.dato("Jornada – Tiempo completo/Parcial", d.jornada);
  hoja.dato("Disponibilidad para viajar", d.viajar);
  hoja.dato("Licencia de conducir", d.licencia === "Sí" ? `Sí, categoría ${d.licenciaCategoria.trim()}` : d.licencia);
  hoja.dato("Vehículo propio", d.vehiculo);

  if (cv.adjunto) {
    hoja.aire(10);
    hoja.texto(`También subió su propio CV («${cv.adjunto}»): se descarga aparte desde el panel.`, { tamano: 9, color: GRIS });
  }
}

/** Un PDF con uno o varios CV, cada uno desde una hoja nueva. */
export async function armarPdfCv(cvs: CvParaPdf[], titulo = "CV") {
  const doc = await PDFDocument.create();
  doc.setTitle(limpiarParaPdf(titulo));
  doc.setCreator("ServiRed");
  doc.setProducer("ServiRed");
  const fuentes = { normal: await doc.embedFont(StandardFonts.Helvetica), negrita: await doc.embedFont(StandardFonts.HelveticaBold) };
  for (const cv of cvs) await dibujarCv(doc, fuentes, cv);
  return doc.save();
}
