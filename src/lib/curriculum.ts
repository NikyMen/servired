/**
 * El CV para ofertas en relación de dependencia: forma de los datos, pasos y
 * reglas. Sin base de datos ni Node: lo usan el formulario (cliente), la API y
 * el PDF, así que la misma regla valida en los tres lados.
 *
 * Los 13 pasos son los del documento «armado de cv» del cliente, en su orden.
 * Los marcados como obligatorios ahí (datos personales, formación, situación
 * laboral, experiencia, modalidad y perfil) son los únicos que frenan; el
 * resto se puede saltear. Casi todo es una opción para tocar: el formulario
 * muestra una pregunta por pantalla y avanza solo al elegir.
 */

export const NIVELES_EDUCATIVOS = ["Primario", "Secundario", "Terciario", "Universitario", "Posgrado"] as const;
export const ESTADOS_ESTUDIO = ["Completo", "En curso", "Incompleto"] as const;
export const HERRAMIENTAS = ["Excel", "Word", "PowerPoint", "Outlook"] as const;
/** Sin elegir = no la usa (el documento pide marcar solo las que se usan). */
export const NIVELES_HERRAMIENTA = ["Básico", "Intermedio", "Avanzado"] as const;
export const NIVELES_IDIOMA = ["Básico", "Intermedio", "Avanzado", "Nativo"] as const;
export const SEXOS = ["Masculino", "Femenino", "Otro", "Prefiero no decirlo"] as const;
export const VIAJAR = ["Sí", "No", "Ocasionalmente"] as const;
export const MODALIDADES = ["Presencial", "Remoto", "Híbrido", "Indistinto"] as const;
export const JORNADAS = ["Jornada completa", "Media jornada", "Indistinto"] as const;
export const SI_NO = ["Sí", "No"] as const;
export const ANIOS_EXPERIENCIA = ["Menos de 1 año", "1 a 3 años", "3 a 5 años", "5 a 10 años", "Más de 10 años"] as const;
export const PERSONAS_A_CARGO = ["1 a 5", "6 a 10", "11 a 20", "Más de 20"] as const;
export const CATEGORIAS_LICENCIA = ["A (moto)", "B1", "B2", "C", "D", "E"] as const;
export const IDIOMAS_COMUNES = ["Inglés", "Portugués", "Italiano", "Francés", "Alemán", "Guaraní"] as const;

export type Herramienta = (typeof HERRAMIENTAS)[number];
export type SiNo = "" | (typeof SI_NO)[number];

export type Estudio = { titulo: string; institucion: string; inicio: string; estado: string };
export type Curso = { nombre: string; institucion: string; anio: string };
export type Idioma = { idioma: string; nivel: string };
export type Experiencia = {
  empresa: string; puesto: string; desde: string; hasta: string; actual: boolean; tareas: string;
  /** «¿Tuviste personas a cargo?» de ese trabajo, con su breve descripción. */
  aCargo: SiNo; aCargoDetalle: string;
};

export type DatosCv = {
  nombre: string;
  apellido: string;
  /** Solo los números, 7 u 8. */
  dni: string;
  /** AAAA-MM-DD, del selector de fecha. */
  nacimiento: string;
  sexo: string;
  email: string;
  telefono: string;
  direccion: string;
  localidad: string;

  nivelEducativo: string;
  estudios: Estudio[];
  cursos: Curso[];

  herramientas: Record<Herramienta, string>;
  software: string;
  idiomas: Idioma[];

  viajar: string;
  licencia: SiNo;
  licenciaCategoria: string;
  vehiculo: SiNo;

  trabajaActualmente: SiNo;
  tieneExperiencia: SiNo;
  experiencias: Experiencia[];

  /** Preguntas filtro que recomienda el cliente al final del documento. */
  aniosExperiencia: string;
  lideroEquipos: SiNo;
  cantidadACargo: string;
  supervision: SiNo;

  modalidad: string;
  jornada: string;
  perfil: string;
};

export const PASOS_CV = [
  { id: "foto", titulo: "Foto", obligatorio: false },
  { id: "personales", titulo: "Datos personales", obligatorio: true },
  { id: "formacion", titulo: "Formación académica", obligatorio: true },
  { id: "cursos", titulo: "Cursos y capacitaciones", obligatorio: false },
  { id: "herramientas", titulo: "Herramientas informáticas", obligatorio: false },
  { id: "idiomas", titulo: "Idiomas", obligatorio: false },
  { id: "disponibilidad", titulo: "Disponibilidad", obligatorio: false },
  { id: "situacion", titulo: "Situación laboral actual", obligatorio: true },
  { id: "experiencia", titulo: "Experiencia laboral", obligatorio: true },
  { id: "modalidad", titulo: "Modalidad de trabajo", obligatorio: true },
  { id: "perfil", titulo: "Perfil profesional", obligatorio: true },
  { id: "adjunto", titulo: "Adjuntar CV", obligatorio: false },
  { id: "revision", titulo: "Confirmación", obligatorio: true },
] as const;

export type PasoCv = (typeof PASOS_CV)[number]["id"];

export const MAX_ITEMS = 10;
export const PERFIL_MIN = 50;
export const PERFIL_MAX = 1000;

export function cvVacio(): DatosCv {
  return {
    nombre: "", apellido: "", dni: "", nacimiento: "", sexo: "", email: "", telefono: "", direccion: "", localidad: "",
    nivelEducativo: "", estudios: [], cursos: [],
    herramientas: { Excel: "", Word: "", PowerPoint: "", Outlook: "" }, software: "", idiomas: [],
    viajar: "", licencia: "", licenciaCategoria: "", vehiculo: "",
    trabajaActualmente: "", tieneExperiencia: "", experiencias: [],
    aniosExperiencia: "", lideroEquipos: "", cantidadACargo: "", supervision: "",
    modalidad: "", jornada: "", perfil: "",
  };
}

export const estudioVacio = (): Estudio => ({ titulo: "", institucion: "", inicio: "", estado: "" });
export const cursoVacio = (): Curso => ({ nombre: "", institucion: "", anio: "" });
export const idiomaVacio = (): Idioma => ({ idioma: "", nivel: "" });
export const experienciaVacia = (): Experiencia => ({ empresa: "", puesto: "", desde: "", hasta: "", actual: false, tareas: "", aCargo: "", aCargoDetalle: "" });

// ---------------------------------------------------------------------------
// Saneado: lo que llega del navegador (o de una fila vieja) se recorta y lo
// que no es una opción válida queda vacío. Nunca tira: un JSON roto es un CV
// vacío, no un 500.

/** El DNI sin puntos ni espacios: «30.123.456» → «30123456». */
export function soloNumerosDni(valor: unknown) {
  return typeof valor === "string" ? valor.replace(/\D/g, "").slice(0, 8) : "";
}

/** «30123456» → «30.123.456», como se escribe en un CV. */
export function dniLegible(dni: string) {
  return dni.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export const DNI_VALIDO = /^\d{7,8}$/;

function texto(valor: unknown, max: number) {
  return typeof valor === "string" ? valor.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max) : "";
}

function opcion<T extends readonly string[]>(valor: unknown, opciones: T): T[number] | "" {
  return typeof valor === "string" && (opciones as readonly string[]).includes(valor) ? valor : "";
}

function siNo(valor: unknown): SiNo {
  return opcion(valor, SI_NO);
}

function lista<T>(valor: unknown, item: (raw: Record<string, unknown>) => T): T[] {
  if (!Array.isArray(valor)) return [];
  return valor.slice(0, MAX_ITEMS).filter((raw) => raw && typeof raw === "object").map((raw) => item(raw as Record<string, unknown>));
}

const ANIO = /^\d{4}$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function soloAnio(valor: unknown) {
  const limpio = texto(valor, 4).replace(/\D/g, "");
  return limpio;
}

/** Fecha de un trabajo: «AAAA-MM», solo «AAAA» o vacía (indefinida). */
function fechaTrabajo(valor: unknown) {
  const limpio = texto(valor, 7);
  return MES.test(limpio) || ANIO.test(limpio) ? limpio : "";
}

/** Para comparar ingreso y egreso cuando uno tiene mes y el otro solo año. */
function comparable(fecha: string, borde: "inicio" | "fin") {
  return ANIO.test(fecha) ? `${fecha}-${borde === "inicio" ? "01" : "12"}` : fecha;
}

/** Los textos de jornada de versiones anteriores del formulario («Ambos» pasó a «Indistinto»). */
const JORNADA_VIEJA: Record<string, string> = { Completa: "Jornada completa", Media: "Media jornada", Ambas: "Indistinto", Ambos: "Indistinto" };

/** Años en número (perfil de Ofrezco o un CV viejo) al rango que se elige en pantalla. */
export function rangoDeAnios(anios: number): (typeof ANIOS_EXPERIENCIA)[number] {
  if (anios < 1) return "Menos de 1 año";
  if (anios < 3) return "1 a 3 años";
  if (anios < 5) return "3 a 5 años";
  if (anios <= 10) return "5 a 10 años";
  return "Más de 10 años";
}

function rangoDePersonas(cantidad: number): (typeof PERSONAS_A_CARGO)[number] {
  if (cantidad <= 5) return "1 a 5";
  if (cantidad <= 10) return "6 a 10";
  if (cantidad <= 20) return "11 a 20";
  return "Más de 20";
}

/** Una opción de la lista, o un número suelto de un CV viejo pasado a su rango. */
function opcionORango<T extends readonly string[]>(valor: unknown, opciones: T, rango: (n: number) => T[number]): T[number] | "" {
  const elegida = opcion(valor, opciones);
  if (elegida) return elegida;
  const numero = typeof valor === "string" && /^\d{1,4}$/.test(valor) ? Number(valor) : NaN;
  return Number.isFinite(numero) ? rango(numero) : "";
}

export function normalizarCv(raw: unknown): DatosCv {
  const base = cvVacio();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const herramientasRaw = (r.herramientas && typeof r.herramientas === "object" ? r.herramientas : {}) as Record<string, unknown>;
  const nacimiento = texto(r.nacimiento, 10);
  return {
    nombre: texto(r.nombre, 60),
    apellido: texto(r.apellido, 60),
    dni: soloNumerosDni(r.dni),
    nacimiento: FECHA.test(nacimiento) ? nacimiento : "",
    sexo: opcion(r.sexo, SEXOS),
    email: texto(r.email, 120),
    telefono: texto(r.telefono, 30),
    direccion: texto(r.direccion, 120),
    localidad: texto(r.localidad, 120),
    nivelEducativo: opcion(r.nivelEducativo, NIVELES_EDUCATIVOS),
    estudios: lista(r.estudios, (e) => ({ titulo: texto(e.titulo, 120), institucion: texto(e.institucion, 120), inicio: soloAnio(e.inicio), estado: opcion(e.estado, ESTADOS_ESTUDIO) })),
    cursos: lista(r.cursos, (c) => ({ nombre: texto(c.nombre, 120), institucion: texto(c.institucion, 120), anio: soloAnio(c.anio) })),
    herramientas: Object.fromEntries(HERRAMIENTAS.map((h) => [h, opcion(herramientasRaw[h], NIVELES_HERRAMIENTA)])) as Record<Herramienta, string>,
    software: texto(r.software, 300),
    idiomas: lista(r.idiomas, (i) => ({ idioma: texto(i.idioma, 40), nivel: opcion(i.nivel, NIVELES_IDIOMA) })),
    viajar: opcion(r.viajar, VIAJAR),
    licencia: siNo(r.licencia),
    licenciaCategoria: texto(r.licenciaCategoria, 20),
    vehiculo: siNo(r.vehiculo),
    trabajaActualmente: siNo(r.trabajaActualmente),
    tieneExperiencia: siNo(r.tieneExperiencia),
    experiencias: lista(r.experiencias, (x) => ({ empresa: texto(x.empresa, 120), puesto: texto(x.puesto, 120), desde: fechaTrabajo(x.desde), hasta: x.actual === true ? "" : fechaTrabajo(x.hasta), actual: x.actual === true, tareas: texto(x.tareas, 600), aCargo: siNo(x.aCargo), aCargoDetalle: siNo(x.aCargo) === "Sí" ? texto(x.aCargoDetalle, 300) : "" })),
    aniosExperiencia: opcionORango(r.aniosExperiencia, ANIOS_EXPERIENCIA, rangoDeAnios),
    lideroEquipos: siNo(r.lideroEquipos),
    cantidadACargo: opcionORango(r.cantidadACargo, PERSONAS_A_CARGO, rangoDePersonas),
    supervision: siNo(r.supervision),
    modalidad: opcion(r.modalidad, MODALIDADES),
    jornada: opcion(r.jornada, JORNADAS) || opcion(JORNADA_VIEJA[String(r.jornada)], JORNADAS),
    perfil: texto(r.perfil, PERFIL_MAX),
  };
}

/** Lee la columna `datos` de la base sin explotar con un JSON roto. */
export function leerCv(json: string | null | undefined): DatosCv {
  try {
    return normalizarCv(JSON.parse(json || "{}"));
  } catch {
    return cvVacio();
  }
}

// ---------------------------------------------------------------------------
// Validación por paso. Devuelve el primer problema en palabras de la persona,
// o null si se puede seguir.

const lleno = (valor: string) => valor.trim().length > 0;

export function edad(nacimiento: string, hoy = new Date()): number | null {
  if (!FECHA.test(nacimiento)) return null;
  const [anio, mesN, dia] = nacimiento.split("-").map(Number);
  let anios = hoy.getFullYear() - anio;
  if (hoy.getMonth() + 1 < mesN || (hoy.getMonth() + 1 === mesN && hoy.getDate() < dia)) anios--;
  return anios >= 0 && anios < 120 ? anios : null;
}

export function validarPaso(paso: PasoCv, d: DatosCv, hoy = new Date()): string | null {
  switch (paso) {
    case "personales": {
      if (!lleno(d.nombre) || !lleno(d.apellido)) return "Completá tu nombre y tu apellido.";
      if (!DNI_VALIDO.test(d.dni)) return "Completá tu número de DNI (7 u 8 números).";
      const anios = edad(d.nacimiento, hoy);
      if (anios == null) return "Elegí tu fecha de nacimiento.";
      if (anios < 16) return "Para postularte tenés que tener al menos 16 años.";
      if (d.telefono.replace(/\D/g, "").length < 8) return "Revisá tu teléfono celular: tiene que tener al menos 8 números.";
      if (d.direccion.trim().length < 5) return "Completá tu dirección.";
      return null;
    }
    case "formacion": {
      if (!d.nivelEducativo) return "Elegí tu nivel educativo más alto.";
      const incompleto = d.estudios.findIndex((e) => !lleno(e.titulo) || !lleno(e.institucion) || !e.estado || (e.inicio !== "" && !ANIO.test(e.inicio)));
      if (incompleto >= 0) return `Completá el estudio ${incompleto + 1}: título o carrera, institución y estado (o quitalo).`;
      return null;
    }
    case "cursos": {
      const incompleto = d.cursos.findIndex((c) => !lleno(c.nombre) || (c.anio !== "" && !ANIO.test(c.anio)));
      if (incompleto >= 0) return `Completá el curso ${incompleto + 1}: al menos el nombre, y el año con 4 números (o quitalo).`;
      return null;
    }
    case "idiomas": {
      const incompleto = d.idiomas.findIndex((i) => !lleno(i.idioma) || !i.nivel);
      if (incompleto >= 0) return `Completá el idioma ${incompleto + 1} con su nivel (o quitalo).`;
      return null;
    }
    case "disponibilidad":
      if (d.licencia === "Sí" && !lleno(d.licenciaCategoria)) return "Contanos la categoría de tu licencia de conducir.";
      return null;
    case "situacion":
      if (!d.trabajaActualmente) return "Contanos si estás trabajando actualmente.";
      return null;
    case "experiencia": {
      if (!d.tieneExperiencia) return "Contanos si tenés experiencia laboral previa.";
      const trabajos = validarExperiencias(d);
      if (trabajos) return trabajos;
      if (!d.aniosExperiencia) return "Elegí cuántos años de experiencia tenés en tu profesión.";
      if (!d.lideroEquipos) return "Contanos si lideraste equipos de trabajo.";
      if (d.lideroEquipos === "Sí" && !d.cantidadACargo) return "Elegí cuántas personas tuviste a cargo.";
      if (!d.supervision) return "Contanos si tenés experiencia en supervisión o gerencia.";
      return null;
    }
    case "modalidad":
      if (!d.modalidad) return "Elegí la modalidad de trabajo que buscás.";
      if (!d.jornada) return "Elegí la jornada que buscás.";
      return null;
    case "perfil": {
      const largo = d.perfil.trim().length;
      if (largo < PERFIL_MIN) return `Contanos un poco más sobre vos: faltan ${PERFIL_MIN - largo} caracteres.`;
      return null;
    }
    default:
      return null;
  }
}

/** La lista de trabajos, cuando dijo que tiene experiencia. */
export function validarExperiencias(d: DatosCv): string | null {
  if (d.tieneExperiencia !== "Sí") return null;
  if (d.experiencias.length === 0) return "Agregá al menos un trabajo.";
  // Las fechas son opcionales («Indefinido»): solo se revisa que no estén al revés.
  const i = d.experiencias.findIndex((x) => !lleno(x.empresa) || !lleno(x.puesto));
  if (i >= 0) return `Completá la empresa y el puesto del trabajo ${i + 1}.`;
  const j = d.experiencias.findIndex((x) => !x.actual && x.desde && x.hasta && comparable(x.hasta, "fin") < comparable(x.desde, "inicio"));
  if (j >= 0) return `En el trabajo ${j + 1}, el egreso es anterior al ingreso.`;
  return null;
}

/** El primer paso con algo por corregir, o null si el CV está completo. */
export function primerPasoIncompleto(d: DatosCv, hoy = new Date()): { paso: PasoCv; indice: number; error: string } | null {
  for (let i = 0; i < PASOS_CV.length; i++) {
    const error = validarPaso(PASOS_CV[i].id, d, hoy);
    if (error) return { paso: PASOS_CV[i].id, indice: i, error };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Textos para mostrar (revisión, PDF y admin).

/** Nombre del PDF sin acentos ni espacios: «CV-Juan-Perez.pdf». */
export function nombreArchivoCv(datos: Pick<DatosCv, "nombre" | "apellido">) {
  const base = `${datos.nombre} ${datos.apellido}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `CV-${base || "ServiRed"}.pdf`;
}

export function nombreCompleto(d: Pick<DatosCv, "nombre" | "apellido">) {
  return `${d.nombre.trim()} ${d.apellido.trim()}`.trim();
}

export const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "2021-03" → "mar 2021". */
export function mesLegible(valor: string) {
  if (ANIO.test(valor)) return valor;
  if (!MES.test(valor)) return "";
  const [anio, m] = valor.split("-").map(Number);
  return `${MESES[m - 1]} ${anio}`;
}

export function periodoExperiencia(x: Experiencia) {
  const desde = mesLegible(x.desde);
  const hasta = x.actual ? "actualidad" : mesLegible(x.hasta);
  if (desde && hasta) return `${desde} – ${hasta}`;
  if (desde) return `desde ${desde}`;
  if (hasta) return x.actual ? "trabajo actual" : `hasta ${hasta}`;
  return "";
}

/** "Excel avanzado · Word intermedio": solo las que usa. */
export function herramientasLegibles(d: DatosCv) {
  return HERRAMIENTAS.filter((h) => d.herramientas[h]).map((h) => `${h} ${d.herramientas[h].toLowerCase()}`);
}
