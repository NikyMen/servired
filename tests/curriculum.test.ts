import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { PASOS_CV, cvVacio, dniLegible, edad, experienciaVacia, leerCv, normalizarCv, periodoExperiencia, primerPasoIncompleto, rangoDeAnios, validarPaso, type DatosCv } from "../src/lib/curriculum";
import { armarPdfCv, datosServired, encabezadoCv, limpiarParaPdf, renglones } from "../src/lib/cv-pdf";
import { ESTADOS_TRABAJO_TERMINADO } from "../src/lib/trabajo";

const hoy = new Date("2026-12-10T12:00:00");

function cvCompleto(): DatosCv {
  return {
    ...cvVacio(),
    nombre: "Juana", apellido: "Pérez Gómez", dni: "35123456", nacimiento: "1990-05-20", email: "juana@example.com", telefono: "379 4123456", direccion: "San Martín 1234", localidad: "Corrientes, Corrientes",
    nivelEducativo: "Terciario", estudios: [{ titulo: "Técnica en Administración", institucion: "Instituto Tecnológico", inicio: "2010", estado: "Completo" }],
    trabajaActualmente: "Sí", tieneExperiencia: "Sí",
    experiencias: [{ ...experienciaVacia(), empresa: "Ferretería Centro", puesto: "Encargada de ventas", desde: "2018-03", actual: true, tareas: "Atención al público, caja y stock.", aCargo: "Sí", aCargoDetalle: "4 vendedores" }],
    aniosExperiencia: "5 a 10 años", lideroEquipos: "Sí", cantidadACargo: "1 a 5", supervision: "No",
    modalidad: "Presencial", jornada: "Jornada completa",
    perfil: "Trabajo hace ocho años en atención al público y manejo de equipos chicos; busco crecer en un puesto de supervisión.",
  };
}

test("un CV completo pasa todos los pasos, que son los 13 del documento del cliente", () => {
  assert.equal(primerPasoIncompleto(cvCompleto(), hoy), null);
  assert.equal(PASOS_CV.length, 13);
  assert.deepEqual([PASOS_CV[0].id, PASOS_CV[7].id, PASOS_CV[12].id], ["foto", "situacion", "revision"]);
  assert.equal(PASOS_CV[0].obligatorio, false, "la foto es opcional");
});

test("los pasos obligatorios frenan con un mensaje claro", () => {
  const d = cvCompleto();
  assert.match(validarPaso("personales", { ...d, apellido: " " }, hoy)!, /apellido/);
  assert.match(validarPaso("personales", { ...d, nacimiento: "2015-01-01" }, hoy)!, /16 años/);
  assert.match(validarPaso("personales", { ...d, telefono: "123" }, hoy)!, /teléfono/);
  assert.match(validarPaso("formacion", { ...d, nivelEducativo: "" }, hoy)!, /nivel educativo/);
  assert.match(validarPaso("modalidad", { ...d, jornada: "" }, hoy)!, /jornada/);
  assert.match(validarPaso("perfil", { ...d, perfil: "Corto" }, hoy)!, /faltan 45 caracteres/);
  assert.equal(primerPasoIncompleto({ ...d, modalidad: "" }, hoy)?.paso, "modalidad");
});

test("las fechas de los trabajos son opcionales (indefinidas), con año solo o año y mes", () => {
  const d = cvCompleto();
  const pasada = { ...d.experiencias[0], actual: false, hasta: "" };
  assert.equal(validarPaso("experiencia", { ...d, experiencias: [{ ...pasada, desde: "", hasta: "" }] }, hoy), null, "sin fechas vale");
  assert.match(validarPaso("experiencia", { ...d, experiencias: [{ ...pasada, puesto: "" }] }, hoy)!, /puesto del trabajo 1/);
  assert.match(validarPaso("experiencia", { ...d, experiencias: [{ ...pasada, hasta: "2017-01" }] }, hoy)!, /egreso es anterior/, "egreso antes del ingreso");
  assert.match(validarPaso("experiencia", { ...d, experiencias: [{ ...pasada, desde: "2018", hasta: "2017" }] }, hoy)!, /egreso es anterior/);
  assert.equal(validarPaso("experiencia", { ...d, experiencias: [{ ...pasada, desde: "2018-03", hasta: "2018" }] }, hoy), null, "mismo año, sin mes de egreso");
  assert.equal(validarPaso("experiencia", { ...d, experiencias: [{ ...pasada, hasta: "2020-12" }] }, hoy), null);
  assert.equal(normalizarCv({ experiencias: [{ empresa: "A", puesto: "B", desde: "2019", hasta: "2021-13" }] }).experiencias[0].desde, "2019");
  assert.equal(periodoExperiencia({ ...pasada, desde: "2019", hasta: "" }), "desde 2019");
  assert.equal(periodoExperiencia({ ...pasada, desde: "2019-04", hasta: "2021" }), "abr 2019 – 2021");
  assert.equal(periodoExperiencia({ ...pasada, desde: "", actual: true }), "trabajo actual");
  assert.equal(validarPaso("experiencia", { ...d, tieneExperiencia: "No", experiencias: [] }, hoy), null);
  assert.match(validarPaso("situacion", { ...d, trabajaActualmente: "" }, hoy)!, /trabajando/);
});

test("las preguntas filtro se contestan tocando: años, si lideró equipos y cuántas personas", () => {
  const d = cvCompleto();
  assert.match(validarPaso("experiencia", { ...d, aniosExperiencia: "" }, hoy)!, /años/);
  assert.match(validarPaso("experiencia", { ...d, lideroEquipos: "" }, hoy)!, /equipos/);
  assert.match(validarPaso("experiencia", { ...d, cantidadACargo: "" }, hoy)!, /cuántas personas/);
  assert.equal(validarPaso("experiencia", { ...d, lideroEquipos: "No", cantidadACargo: "" }, hoy), null);
  assert.match(validarPaso("experiencia", { ...d, supervision: "" }, hoy)!, /supervisión/);
  assert.equal(rangoDeAnios(0), "Menos de 1 año");
  assert.equal(rangoDeAnios(10), "5 a 10 años");
  assert.equal(rangoDeAnios(12), "Más de 10 años");
});

test("el DNI va en los datos personales: obligatorio, sin puntos y legible en el CV", () => {
  const d = cvCompleto();
  assert.equal(validarPaso("personales", d, hoy), null);
  assert.match(validarPaso("personales", { ...d, dni: "" }, hoy)!, /DNI/);
  assert.match(validarPaso("personales", { ...d, dni: "123456" }, hoy)!, /DNI/, "menos de 7 números no es un DNI");
  assert.equal(normalizarCv({ dni: "30.123.456" }).dni, "30123456");
  assert.equal(dniLegible("30123456"), "30.123.456");
  assert.equal(dniLegible("5123456"), "5.123.456");
});

test("un CV de la primera versión (números y textos viejos) se pasa a las opciones nuevas", () => {
  const d = normalizarCv({ aniosExperiencia: "12", cantidadACargo: "4", jornada: "Completa", herramientas: { Excel: "No uso", Word: "Básico" } });
  assert.equal(d.aniosExperiencia, "Más de 10 años");
  assert.equal(d.cantidadACargo, "1 a 5");
  assert.equal(d.jornada, "Jornada completa");
  assert.equal(d.herramientas.Excel, "", "«No uso» ahora es no marcarla");
  assert.equal(d.herramientas.Word, "Básico");
  assert.equal(normalizarCv({ jornada: "Ambos" }).jornada, "Indistinto", "«Ambos» pasó a decir «Indistinto»");
});

test("los pasos opcionales vacíos no frenan, pero un ítem a medias sí", () => {
  const d = cvCompleto();
  assert.equal(validarPaso("cursos", d, hoy), null);
  assert.equal(validarPaso("idiomas", d, hoy), null);
  assert.match(validarPaso("idiomas", { ...d, idiomas: [{ idioma: "Inglés", nivel: "" }] }, hoy)!, /idioma 1/);
  assert.match(validarPaso("disponibilidad", { ...d, licencia: "Sí" }, hoy)!, /categoría/);
});

test("la edad cuenta el cumpleaños de este año", () => {
  assert.equal(edad("1990-12-10", hoy), 36);
  assert.equal(edad("1990-12-11", hoy), 35);
  assert.equal(edad("cualquier cosa", hoy), null);
});

test("el saneado descarta opciones inventadas, recorta y no explota con basura", () => {
  const d = normalizarCv({ nombre: "x".repeat(500), sexo: "Helicóptero", modalidad: "Remoto", estudios: Array.from({ length: 30 }, () => ({ titulo: "T" })), experiencias: [{ empresa: "A", desde: "2020-13", actual: true, hasta: "2021-01" }], herramientas: { Excel: "Avanzado", Word: "Experto" } });
  assert.equal(d.nombre.length, 60);
  assert.equal(d.sexo, "");
  assert.equal(d.modalidad, "Remoto");
  assert.equal(d.estudios.length, 10);
  assert.equal(d.experiencias[0].desde, "", "mes 13 no es una fecha");
  assert.equal(d.experiencias[0].hasta, "", "el trabajo actual no tiene egreso");
  assert.equal(d.herramientas.Excel, "Avanzado");
  assert.equal(d.herramientas.Word, "");
  assert.deepEqual(leerCv("{roto"), cvVacio());
});

test("el PDF solo usa caracteres que entienden sus fuentes y corta renglones por ancho", () => {
  assert.equal(limpiarParaPdf("Ñandú «ok» 👷‍♂️ – bien"), "Ñandú «ok»  – bien");
  const fuente = { widthOfTextAtSize: (t: string, tamano: number) => t.length * tamano * 0.5 };
  const lineas = renglones("uno dos tres cuatro cinco", fuente, 10, 50);
  assert.ok(lineas.every((l) => l.length * 5 <= 50));
  assert.equal(lineas.join(" "), "uno dos tres cuatro cinco");
  assert.ok(renglones("https://servired.example/profesionales/abcdefghijklmnop", fuente, 10, 50).every((l) => l.length <= 10), "una palabra larga se parte");
});

test("el encabezado del CV va en el orden que pidió el cliente y sin el nivel educativo", () => {
  assert.deepEqual(encabezadoCv({ ...cvCompleto(), sexo: "Femenino" }, hoy), [
    "Pérez Gómez, Juana",
    "Femenino · 36 años · DNI 35.123.456",
    "379 4123456 · juana@example.com",
    "Corrientes, Corrientes · San Martín 1234",
  ]);
  // Lo que falta no deja separadores sueltos.
  assert.equal(encabezadoCv({ ...cvCompleto(), sexo: "Prefiero no decirlo", dni: "" }, hoy)[1], "36 años");
});

test("el PDF de varios CV tiene una hoja nueva por persona", async () => {
  const base = { actualizado: hoy, foto: null, adjunto: null, servired: null };
  const servired = { oficio: "Electricista", tipo: "Oficio", rubros: ["Electricidad"], calificacion: { promedio: 4.8, opiniones: 5 }, trabajos: 7, muestras: 2, perfilUrl: "https://servired.example/profesionales/x" };
  const pdf = await armarPdfCv([{ ...base, datos: cvCompleto() }, { ...base, datos: { ...cvCompleto(), nombre: "Pedro" }, servired, adjunto: "mi-cv.pdf" }]);
  const leido = await PDFDocument.load(pdf);
  assert.equal(leido.getPageCount(), 2);
});

test("el CV nombra la calificación y los trabajos recién desde el quinto", () => {
  const base = { oficio: "Contador", tipo: "Profesional", rubros: ["Contador"], calificacion: null, trabajos: 0, muestras: 0, perfilUrl: "https://servired.example/profesionales/x" };
  const etiquetas = (s: Parameters<typeof datosServired>[0]) => datosServired(s).map(([etiqueta]) => etiqueta);
  assert.deepEqual(etiquetas(base), ["Oficio o profesión", "Rubros", "Perfil público"]);
  assert.ok(!etiquetas({ ...base, trabajos: 4 }).includes("Trabajos terminados por ServiRed"));
  assert.deepEqual(datosServired({ ...base, trabajos: 5 })[2], ["Trabajos terminados por ServiRed", "5"]);
  assert.deepEqual(etiquetas({ ...base, trabajos: 1, calificacion: { promedio: 5, opiniones: 1 } }), ["Oficio o profesión", "Rubros", "Perfil público"]);
  assert.ok(!etiquetas({ ...base, trabajos: 9, calificacion: { promedio: 5, opiniones: 4 } }).includes("Calificación"));
  assert.deepEqual(datosServired({ ...base, calificacion: { promedio: 4.8, opiniones: 5 } })[2], ["Calificación", "4.8 de 5 (5 opiniones)"]);
});

test("cuentan como terminados los trabajos que el oferente cerró, aunque no estén calificados", () => {
  for (const estado of ["finished", "payment_reported", "paid_awaiting_review", "completed"]) assert.ok(ESTADOS_TRABAJO_TERMINADO.includes(estado), estado);
  for (const estado of ["requested", "in_progress", "cancelled"]) assert.ok(!ESTADOS_TRABAJO_TERMINADO.includes(estado), estado);
});

test("la configuración del sitio arranca pidiendo el video y no se rompe con basura", async () => {
  const { sanearConfiguracion, CONFIGURACION_DEFAULT } = await import("../src/lib/configuracion");
  assert.deepEqual(sanearConfiguracion(null), CONFIGURACION_DEFAULT);
  assert.equal(CONFIGURACION_DEFAULT.videoValidacion, true);
  assert.equal(sanearConfiguracion({ videoValidacion: false }).videoValidacion, false);
  assert.equal(sanearConfiguracion({ videoValidacion: "no" }).videoValidacion, true, "solo un booleano la apaga");
});
