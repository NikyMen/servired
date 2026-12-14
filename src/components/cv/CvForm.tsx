"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import {
  ANIOS_EXPERIENCIA, CATEGORIAS_LICENCIA, DNI_VALIDO, ESTADOS_ESTUDIO, HERRAMIENTAS, IDIOMAS_COMUNES, JORNADAS, MAX_ITEMS, MODALIDADES,
  MESES, NIVELES_EDUCATIVOS, NIVELES_HERRAMIENTA, NIVELES_IDIOMA, PASOS_CV, PERFIL_MAX, PERFIL_MIN, PERSONAS_A_CARGO, SEXOS, SI_NO, VIAJAR,
  cursoVacio, dniLegible, edad, estudioVacio, soloNumerosDni, experienciaVacia, herramientasLegibles, idiomaVacio, nombreArchivoCv, nombreCompleto, periodoExperiencia,
  primerPasoIncompleto, validarExperiencias, validarPaso,
  type DatosCv, type Experiencia, type PasoCv, type SiNo,
} from "@/lib/curriculum";

const FIELD = "glass-field mt-1 w-full px-3 py-3 text-base";
const ACENTO_SEL = "border-[rgb(var(--accent-rgb))] bg-[rgb(var(--accent-rgb)/0.1)] text-[var(--accent-dark)]";

type Adjunto = { nombre: string; size: number } | null;
/** Respuestas de pantalla que no son un dato del CV («¿Hiciste cursos?»). */
type Respuestas = { cursos: SiNo; idiomas: SiNo; adjunto: SiNo };

type Pantalla = {
  id: string;
  paso: PasoCv;
  pregunta: string;
  ayuda?: string;
  /** Datos que contesta: si todos vinieron de la cuenta y están bien, la pantalla se saltea. */
  campos?: (keyof DatosCv)[];
  visible?: (d: DatosCv, r: Respuestas) => boolean;
  valida?: (d: DatosCv, r: Respuestas) => string | null;
  /** Sin contestar, el botón dice «Saltear». */
  vacia?: (d: DatosCv, r: Respuestas) => boolean;
};

const lleno = (v: string) => v.trim().length > 0;

/**
 * Una pregunta por pantalla, en el orden del documento «armado de cv» del
 * cliente. Las de opciones avanzan solas al tocar; las de escribir tienen
 * «Continuar». Cada pantalla pertenece a uno de los 13 pasos del documento.
 */
const PANTALLAS: Pantalla[] = [
  { id: "foto", paso: "foto", pregunta: "Tu foto de perfil", ayuda: "Es opcional. Sin foto, el CV va con tus iniciales." },
  { id: "nombre", paso: "personales", pregunta: "¿Cómo te llamás?", campos: ["nombre", "apellido"], valida: (d) => (lleno(d.nombre) && lleno(d.apellido) ? null : "Completá tu nombre y tu apellido.") },
  { id: "dni", paso: "personales", pregunta: "¿Cuál es tu número de DNI?", campos: ["dni"], valida: (d) => (DNI_VALIDO.test(d.dni) ? null : "Escribí tu DNI completo: 7 u 8 números.") },
  { id: "nacimiento", paso: "personales", pregunta: "¿Cuándo naciste?", campos: ["nacimiento"], valida: (d) => { const anios = edad(d.nacimiento); return anios == null ? "Elegí tu fecha de nacimiento." : anios < 16 ? "Para postularte tenés que tener al menos 16 años." : null; } },
  { id: "sexo", paso: "personales", pregunta: "¿Con qué sexo te identificás?", ayuda: "Opcional.", vacia: (d) => !d.sexo },
  { id: "contacto", paso: "personales", pregunta: "¿Cómo te contactan?", campos: ["telefono", "direccion", "localidad"], valida: (d) => validarPaso("personales", d) },
  { id: "nivel", paso: "formacion", pregunta: "¿Cuál es el nivel educativo más alto que alcanzaste?", campos: ["nivelEducativo"], valida: (d) => (d.nivelEducativo ? null : "Tocá tu nivel educativo.") },
  { id: "estudios", paso: "formacion", pregunta: "¿Qué título o carrera tenés?", ayuda: "Terminada o en curso. Si no tenés una para cargar, salteá.", vacia: (d) => d.estudios.length === 0, valida: (d) => validarPaso("formacion", d) },
  { id: "cursosPregunta", paso: "cursos", pregunta: "¿Hiciste cursos o capacitaciones relacionadas con tu trabajo?", campos: ["cursos"], valida: (_d, r) => (r.cursos ? null : "Tocá Sí o No.") },
  { id: "cursos", paso: "cursos", pregunta: "¿Qué cursos hiciste?", campos: ["cursos"], visible: (_d, r) => r.cursos === "Sí", valida: (d) => (d.cursos.length ? validarPaso("cursos", d) : "Agregá al menos un curso, o volvé y tocá No.") },
  { id: "herramientas", paso: "herramientas", pregunta: "¿Qué herramientas informáticas usás?", ayuda: "Tocá tu nivel en las que uses. Las que no, dejalas sin marcar.", vacia: (d) => herramientasLegibles(d).length === 0 && !lleno(d.software) },
  { id: "idiomasPregunta", paso: "idiomas", pregunta: "¿Hablás otro idioma además del español?", valida: (_d, r) => (r.idiomas ? null : "Tocá Sí o No.") },
  { id: "idiomas", paso: "idiomas", pregunta: "¿Qué idiomas hablás?", visible: (_d, r) => r.idiomas === "Sí", valida: (d) => (d.idiomas.length ? validarPaso("idiomas", d) : "Agregá al menos un idioma, o volvé y tocá No.") },
  { id: "viajar", paso: "disponibilidad", pregunta: "¿Tenés disponibilidad para viajar?", vacia: (d) => !d.viajar },
  { id: "licencia", paso: "disponibilidad", pregunta: "¿Tenés licencia de conducir?", vacia: (d) => !d.licencia, valida: (d) => validarPaso("disponibilidad", d) },
  { id: "vehiculo", paso: "disponibilidad", pregunta: "¿Tenés vehículo propio?", vacia: (d) => !d.vehiculo },
  { id: "trabaja", paso: "situacion", pregunta: "¿Estás trabajando actualmente?", campos: ["trabajaActualmente"], valida: (d) => validarPaso("situacion", d) },
  { id: "experienciaPregunta", paso: "experiencia", pregunta: "¿Tenés experiencia laboral previa?", campos: ["tieneExperiencia"], valida: (d) => (d.tieneExperiencia ? null : "Tocá Sí o No.") },
  { id: "experiencias", paso: "experiencia", pregunta: "Tus últimos trabajos y el actual", ayuda: "Empezá por el más nuevo. Trabajar por tu cuenta también cuenta.", campos: ["experiencias"], visible: (d) => d.tieneExperiencia === "Sí", valida: (d) => validarExperiencias(d) },
  { id: "anios", paso: "experiencia", pregunta: "¿Cuántos años de experiencia tenés en tu profesión?", campos: ["aniosExperiencia"], valida: (d) => (d.aniosExperiencia ? null : "Tocá una opción.") },
  { id: "lidero", paso: "experiencia", pregunta: "¿Lideraste equipos de trabajo?", campos: ["lideroEquipos"], valida: (d) => (!d.lideroEquipos ? "Tocá Sí o No." : d.lideroEquipos === "Sí" && !d.cantidadACargo ? "Tocá cuántas personas tuviste a cargo." : null) },
  { id: "supervision", paso: "experiencia", pregunta: "¿Tenés experiencia en puestos de supervisión o gerencia?", campos: ["supervision"], valida: (d) => validarPaso("experiencia", d) },
  { id: "modalidad", paso: "modalidad", pregunta: "¿Qué modalidad de trabajo buscás?", campos: ["modalidad"], valida: (d) => (d.modalidad ? null : "Tocá una opción.") },
  { id: "jornada", paso: "modalidad", pregunta: "¿Qué tipo de jornada buscás?", campos: ["jornada"], valida: (d) => validarPaso("modalidad", d) },
  { id: "perfil", paso: "perfil", pregunta: "Contanos brevemente sobre vos", ayuda: "Resumí tu experiencia, fortalezas, conocimientos y objetivos profesionales.", campos: ["perfil"], valida: (d) => validarPaso("perfil", d) },
  { id: "adjunto", paso: "adjunto", pregunta: "¿Querés sumar tu propio CV?", ayuda: "Opcional · formato PDF", vacia: (_d, r) => r.adjunto !== "Sí" },
  { id: "revision", paso: "revision", pregunta: "Revisá antes de terminar" },
];

const IDEAS_PERFIL = [
  "Soy responsable y puntual.",
  "Me gusta trabajar en equipo.",
  "Aprendo rápido.",
  "Tengo buen trato con la gente.",
  "Busco un trabajo estable para crecer.",
];

const pasoDe = (id: PasoCv) => PASOS_CV.findIndex((p) => p.id === id);

/**
 * «Crear mi CV». Si la cuenta ya tiene datos (KYC, perfil de oferente,
 * matrículas), arranca con todo eso cargado y saltea esas preguntas: pregunta
 * solo lo que falta. Todo se ve y se edita en la revisión del final.
 */
export function CvForm({
  inicial,
  cargados,
  nuevo,
  completo,
  pantallaGuardada,
  actualizado,
  adjuntoInicial,
  avatarUrl,
  nombreCuenta,
  esPro,
  volverA,
}: {
  inicial: DatosCv;
  cargados: (keyof DatosCv)[];
  nuevo: boolean;
  completo: boolean;
  /** Dónde quedó el borrador la última vez. */
  pantallaGuardada: string | null;
  /** Cuándo se guardó por última vez (null: todavía no hay borrador). */
  actualizado: string | null;
  adjuntoInicial: Adjunto;
  avatarUrl: string | null;
  nombreCuenta: string;
  /** Oferente aprobado: la foto se guarda en su perfil de Ofrezco. */
  esPro: boolean;
  volverA: string;
}) {
  // Las de Sí/No que no son un dato del CV: si ya pasó por la pregunta y la
  // lista quedó vacía, contestó que no.
  const indiceGuardada = PANTALLAS.findIndex((p) => p.id === pantallaGuardada);
  const yaPaso = (id: string) => completo || indiceGuardada > PANTALLAS.findIndex((p) => p.id === id);
  const respuestasIniciales: Respuestas = {
    cursos: inicial.cursos.length || pantallaGuardada === "cursos" ? "Sí" : yaPaso("cursosPregunta") ? "No" : "",
    idiomas: inicial.idiomas.length || pantallaGuardada === "idiomas" ? "Sí" : yaPaso("idiomasPregunta") ? "No" : "",
    adjunto: adjuntoInicial ? "Sí" : yaPaso("adjunto") ? "No" : "",
  };

  // Lo que ya vino de la cuenta y está bien no se vuelve a preguntar.
  const saltadas = useMemo(() => {
    const set = new Set<string>();
    if (!nuevo) return set;
    for (const p of PANTALLAS) {
      if (p.id === "foto") { if (avatarUrl) set.add(p.id); continue; }
      if (p.campos?.length && p.campos.every((c) => cargados.includes(c)) && !p.valida?.(inicial, respuestasIniciales)) set.add(p.id);
    }
    return set;
    // Se calcula una sola vez, con lo que trajo la cuenta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [d, setD] = useState<DatosCv>(inicial);
  const [r, setR] = useState<Respuestas>(respuestasIniciales);
  const [foto, setFoto] = useState<string | null>(avatarUrl);
  const [actual, setActual] = useState<string>(() => {
    if (completo) return "revision";
    if (!nuevo) {
      // Retoma en la pantalla donde salió, si todavía corresponde mostrarla.
      const guardada = PANTALLAS.find((p) => p.id === pantallaGuardada);
      if (guardada && (!guardada.visible || guardada.visible(inicial, respuestasIniciales))) return guardada.id;
      const falta = primerPasoIncompleto(inicial);
      return falta ? PANTALLAS.find((p) => p.paso === falta.paso)?.id ?? "foto" : "revision";
    }
    return PANTALLAS.find((p) => !set(p.id) && (!p.visible || p.visible(inicial, respuestasIniciales)))?.id ?? "revision";
    function set(id: string) { return saltadas.has(id); }
  });
  /** Vino desde «Editar» de la revisión: al terminar ese paso vuelve a la revisión. */
  const [editando, setEditando] = useState<PasoCv | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listo, setListo] = useState(false);
  const [adjunto, setAdjunto] = useState<Adjunto>(adjuntoInicial);
  const [subiendo, setSubiendo] = useState(false);
  const arriba = useRef<HTMLDivElement>(null);
  const inicio = useRef(actual).current;

  // El borrador se guarda solo: un ratito después de cada cambio y al salir
  // (cerrar, cambiar de app o irse con un link), con la pantalla donde está.
  // Un CV ya terminado no: sus cambios van con «Guardar cambios», que valida.
  const borrador = useRef(JSON.stringify({ datos: inicial, pantalla: actual }));
  const guardado = useRef(borrador.current);
  const verificado = useRef(false);
  const cerrado = useRef(completo);

  function guardarBorrador(salida = false) {
    const cuerpo = borrador.current;
    if (cerrado.current || !verificado.current || cuerpo === guardado.current) return;
    guardado.current = cuerpo;
    const fallo = () => { if (guardado.current === cuerpo) guardado.current = ""; };
    void fetch("/api/cv", { method: "PUT", headers: { "Content-Type": "application/json" }, body: cuerpo, keepalive: salida })
      .then((res) => { if (!res.ok) fallo(); })
      .catch(fallo);
  }

  useEffect(() => {
    borrador.current = JSON.stringify({ datos: d, pantalla: editando ? "revision" : actual });
    const espera = window.setTimeout(() => guardarBorrador(), 600);
    return () => window.clearTimeout(espera);
    // guardarBorrador solo lee refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, actual, editando]);

  useEffect(() => {
    let vivo = true;
    // Volver atrás en el celular puede mostrar la copia de la página que
    // quedó en memoria, con un borrador viejo: si en el servidor hay uno más
    // nuevo, recarga (una sola vez) en vez de pisarlo.
    fetch("/api/cv", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ actualizado?: string | null }>) : null))
      .then((data) => {
        if (!vivo) return;
        const recargo = Number(sessionStorage.getItem("cv-recarga") ?? 0);
        if (data && (data.actualizado ?? null) !== actualizado && Date.now() - recargo > 10_000) {
          sessionStorage.setItem("cv-recarga", String(Date.now()));
          return window.location.reload();
        }
        verificado.current = true;
        guardarBorrador();
      })
      .catch(() => { if (vivo) verificado.current = true; });
    const alOcultar = () => { if (document.visibilityState === "hidden") guardarBorrador(true); };
    const alSalir = () => guardarBorrador(true);
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", alSalir);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", alSalir);
      guardarBorrador(true);
    };
    // Una sola vez, al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pantalla = PANTALLAS.find((p) => p.id === actual) ?? PANTALLAS[0];
  const visibles = (dd: DatosCv, rr: Respuestas) => PANTALLAS.filter((p) => !p.visible || p.visible(dd, rr));
  const enCamino = visibles(d, r).filter((p) => !saltadas.has(p.id) || p.id === actual);
  const avance = Math.max(1, enCamino.findIndex((p) => p.id === actual) + 1);
  const indicePaso = pasoDe(pantalla.paso);
  const yaCargado = nuevo && saltadas.size > 0 && enCamino[0]?.id === actual;
  const retomado = !nuevo && !completo && Boolean(pantallaGuardada) && inicio === pantallaGuardada && actual === inicio;

  function ir(id: string) {
    setError(null);
    setActual(id);
    arriba.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /** Valida la pantalla y pasa a la próxima que haga falta contestar. */
  function avanzar(dd: DatosCv = d, rr: Respuestas = r) {
    const problema = pantalla.valida?.(dd, rr);
    if (problema) return setError(problema);
    const lista = visibles(dd, rr);
    let i = lista.findIndex((p) => p.id === actual) + 1;
    while (i < lista.length - 1 && !editando && saltadas.has(lista[i].id)) i++;
    const proxima = lista[Math.min(i, lista.length - 1)];
    if (editando && proxima.paso !== editando) {
      setEditando(null);
      return ir("revision");
    }
    ir(proxima.id);
  }

  function retroceder() {
    const lista = visibles(d, r);
    let i = lista.findIndex((p) => p.id === actual) - 1;
    while (i > 0 && !editando && saltadas.has(lista[i].id)) i--;
    if (i >= 0 && !(saltadas.has(lista[i].id) && !editando)) ir(lista[i].id);
  }

  /** Tocar una opción: guarda y, si no hay nada más que completar acá, avanza solo. */
  function elegir(cambio: Partial<DatosCv>, rCambio: Partial<Respuestas> = {}, seguir = true) {
    const dd = { ...d, ...cambio };
    const rr = { ...r, ...rCambio };
    setD(dd);
    setR(rr);
    setError(null);
    if (seguir) window.setTimeout(() => avanzar(dd, rr), 180);
  }

  const set = <K extends keyof DatosCv>(clave: K, valor: DatosCv[K]) => {
    setD((prev) => ({ ...prev, [clave]: valor }));
    setError(null);
  };

  function editarItem<K extends "estudios" | "cursos" | "idiomas" | "experiencias">(clave: K, i: number, cambio: Partial<DatosCv[K][number]>) {
    setD((prev) => ({ ...prev, [clave]: (prev[clave] as DatosCv[K][number][]).map((item, j) => (j === i ? { ...item, ...cambio } : item)) }));
    setError(null);
  }

  async function cambiarFoto(archivo: File | undefined) {
    if (!archivo) return;
    setSubiendo(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", archivo);
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const subida = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(subida.error ?? "No pudimos subir la foto.");
      const res = esPro
        ? await fetch("/api/pro/perfil", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ avatarUrl: subida.url }) })
        : await fetch("/api/perfil", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nombreCuenta, avatarUrl: subida.url }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No pudimos guardar la foto.");
      setFoto(subida.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos cambiar la foto.");
    } finally {
      setSubiendo(false);
    }
  }

  async function subirAdjunto(archivo: File | undefined) {
    if (!archivo) return;
    setSubiendo(true);
    setError(null);
    const form = new FormData();
    form.set("archivo", archivo);
    const res = await fetch("/api/cv/adjunto", { method: "POST", body: form }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; adjunto?: Adjunto } | null;
    setSubiendo(false);
    if (!res?.ok || !data?.adjunto) return setError(data?.error ?? "No pudimos subir el archivo.");
    setAdjunto(data.adjunto);
  }

  async function quitarAdjunto() {
    setSubiendo(true);
    await fetch("/api/cv/adjunto", { method: "DELETE" }).catch(() => null);
    setSubiendo(false);
    setAdjunto(null);
  }

  async function finalizar() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/cv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ datos: d }) }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; paso?: number } | null;
    setBusy(false);
    if (!res?.ok) {
      const paso = data?.paso ? PASOS_CV[data.paso - 1]?.id : null;
      const destino = paso ? PANTALLAS.find((p) => p.paso === paso && (!p.visible || p.visible(d, r)) && p.valida?.(d, r)) ?? PANTALLAS.find((p) => p.paso === paso) : null;
      if (destino) { setEditando(destino.paso); setActual(destino.id); }
      return setError(data?.error ?? "No pudimos guardar tu CV. Probá de nuevo.");
    }
    cerrado.current = true;
    setListo(true);
    arriba.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    // El PDF se baja solo: es el premio de haber terminado. La tarjeta de la
    // pantalla final lo vuelve a bajar si el navegador lo frenó.
    descargarPdf();
  }

  function descargarPdf() {
    const enlace = document.createElement("a");
    enlace.href = "/api/cv/pdf";
    enlace.download = nombreArchivoCv(d);
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
  }

  if (listo) {
    return (
      <div ref={arriba} className="relative mx-auto max-w-xl scroll-mt-24">
        <Confeti />
        <div className="glass glass-solid relative space-y-5 rounded-3xl p-6 text-center sm:p-8">
          <div className="cv-festejo mx-auto grid size-20 place-items-center rounded-full bg-[rgb(var(--accent-rgb)/0.12)] text-4xl" aria-hidden>🎉</div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">¡Tu CV quedó listo{d.nombre.trim() ? `, ${d.nombre.trim()}` : ""}!</h1>
            <p className="text-slate-600">Ya se está descargando en PDF. Administración también lo ve y te va a acercar por privado las ofertas de trabajo que te sirvan.</p>
          </div>
          <button type="button" onClick={descargarPdf} className="flex w-full items-center gap-3 rounded-2xl bg-white/85 p-4 text-left ring-1 ring-slate-200 transition hover:ring-[rgb(var(--accent-rgb))]">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-red-50 text-2xl" aria-hidden>📄</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-900">{nombreArchivoCv(d)}</span>
              <span className="block text-xs text-slate-500">PDF listo para mandar, imprimir o compartir</span>
            </span>
            <span className="shrink-0 text-sm font-semibold text-[var(--accent-dark)]">Bajar ⤓</span>
          </button>
          <p className="text-xs text-slate-500">¿No se descargó? Tocá la tarjeta. Lo podés editar cuando quieras desde tu perfil.</p>
          <Link href={volverA} className="glass-btn block px-5 py-3">Volver a mi perfil</Link>
        </div>
      </div>
    );
  }

  const respondida = pantalla.vacia ? !pantalla.vacia(d, r) : true;
  const opcional = Boolean(pantalla.vacia);

  return (
    <div ref={arriba} className="mx-auto max-w-xl scroll-mt-24 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link href={volverA} className="text-sm font-semibold text-slate-500 hover:text-slate-700">← Mi perfil</Link>
        <span className="rounded-full bg-[rgb(var(--accent-rgb)/0.1)] px-3 py-1 text-xs font-bold text-[var(--accent-dark)]">
          Paso {indicePaso + 1} de {PASOS_CV.length} · {PASOS_CV[indicePaso].titulo}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/60" role="progressbar" aria-valuemin={1} aria-valuemax={enCamino.length} aria-valuenow={avance} aria-label="Avance del CV">
        <div className="h-full rounded-full bg-[var(--accent)] transition-all duration-300" style={{ width: `${(avance / enCamino.length) * 100}%` }} />
      </div>

      {retomado && (
        <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">
          💾 Seguís donde lo dejaste. Lo que vas respondiendo se guarda solo.
        </p>
      )}

      {yaCargado && (
        <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">
          ✨ Ya completamos con los datos de tu cuenta lo que teníamos. Te preguntamos solo lo que falta; al final podés revisar todo.
        </p>
      )}

      <section className="glass glass-solid space-y-5 rounded-3xl p-5 sm:p-6">
        <div>
          <h1 className="text-xl leading-tight font-bold text-slate-900 sm:text-2xl">{pantalla.pregunta}</h1>
          {pantalla.ayuda && <p className="mt-1 text-sm text-slate-500">{pantalla.ayuda}</p>}
        </div>

        {actual === "foto" && (
          <div className="flex flex-col items-center gap-4">
            <Avatar name={nombreCompleto(d) || nombreCuenta} color="#2563eb" src={foto} size={112} />
            <label className={`glass-btn glass-btn-ghost cursor-pointer px-5 py-3 ${subiendo ? "pointer-events-none opacity-60" : ""}`}>
              📷 {subiendo ? "Subiendo…" : foto ? "Cambiar la foto" : "Sacar o elegir una foto"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void cambiarFoto(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </div>
        )}

        {actual === "nombre" && (
          <div className="space-y-3">
            <Campo label="Nombre"><input value={d.nombre} onChange={(e) => set("nombre", e.target.value)} maxLength={60} autoComplete="given-name" className={FIELD} /></Campo>
            <Campo label="Apellido"><input value={d.apellido} onChange={(e) => set("apellido", e.target.value)} maxLength={60} autoComplete="family-name" className={FIELD} /></Campo>
          </div>
        )}

        {actual === "dni" && (
          <Campo label="DNI" ayuda="Escribí solo los números: los puntos se ponen solos.">
            <input value={dniLegible(d.dni)} onChange={(e) => set("dni", soloNumerosDni(e.target.value))} inputMode="numeric" autoComplete="off" placeholder="Ej: 30.123.456" className={FIELD} />
          </Campo>
        )}

        {actual === "nacimiento" && (
          <Campo label="Fecha de nacimiento" ayuda={edad(d.nacimiento) != null ? `Tenés ${edad(d.nacimiento)} años.` : undefined}>
            <input type="date" value={d.nacimiento} onChange={(e) => set("nacimiento", e.target.value)} max={new Date().toISOString().slice(0, 10)} className={FIELD} />
          </Campo>
        )}

        {actual === "sexo" && <Opciones opciones={SEXOS} valor={d.sexo} onElegir={(v) => elegir({ sexo: v })} />}

        {actual === "contacto" && (
          <div className="space-y-3">
            <Campo label="Teléfono celular"><input value={d.telefono} onChange={(e) => set("telefono", e.target.value)} maxLength={30} inputMode="tel" autoComplete="tel" placeholder="Ej: 379 4123456" className={FIELD} /></Campo>
            <Campo label="Dirección"><input value={d.direccion} onChange={(e) => set("direccion", e.target.value)} maxLength={120} autoComplete="street-address" className={FIELD} /></Campo>
            <Campo label="Localidad"><input value={d.localidad} onChange={(e) => set("localidad", e.target.value)} maxLength={120} className={FIELD} /></Campo>
            <Campo label="Correo electrónico" ayuda="Es el de tu cuenta."><input value={d.email} readOnly className={`${FIELD} opacity-70`} /></Campo>
          </div>
        )}

        {actual === "nivel" && <Opciones opciones={NIVELES_EDUCATIVOS} valor={d.nivelEducativo} onElegir={(v) => elegir({ nivelEducativo: v })} />}

        {actual === "estudios" && (
          <Lista items={d.estudios} quitar={(i) => set("estudios", d.estudios.filter((_, j) => j !== i))} agregar={() => set("estudios", [...d.estudios, estudioVacio()])} textoAgregar={d.estudios.length ? "Agregar otro estudio" : "Agregar un estudio"}
            render={(e, i) => (
              <div className="space-y-3">
                <Campo label="Título o carrera"><input value={e.titulo} onChange={(ev) => editarItem("estudios", i, { titulo: ev.target.value })} maxLength={120} placeholder="Ej: Técnico electromecánico" className={FIELD} /></Campo>
                <Campo label="Institución"><input value={e.institucion} onChange={(ev) => editarItem("estudios", i, { institucion: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                <Campo label="Año de inicio" opcional><AnioSelect valor={e.inicio} onCambiar={(v) => editarItem("estudios", i, { inicio: v })} /></Campo>
                <Chips titulo="Estado" opciones={ESTADOS_ESTUDIO} valor={e.estado} onElegir={(v) => editarItem("estudios", i, { estado: v })} />
              </div>
            )}
          />
        )}

        {actual === "cursosPregunta" && <Opciones opciones={SI_NO} valor={r.cursos} columnas onElegir={(v) => elegir({ cursos: v === "Sí" ? (d.cursos.length ? d.cursos : [cursoVacio()]) : [] }, { cursos: v as SiNo })} />}

        {actual === "cursos" && (
          <Lista items={d.cursos} quitar={(i) => set("cursos", d.cursos.filter((_, j) => j !== i))} agregar={() => set("cursos", [...d.cursos, cursoVacio()])} textoAgregar="Agregar otro curso"
            render={(c, i) => (
              <div className="space-y-3">
                <Campo label="Nombre del curso"><input value={c.nombre} onChange={(ev) => editarItem("cursos", i, { nombre: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                <Campo label="Institución" opcional><input value={c.institucion} onChange={(ev) => editarItem("cursos", i, { institucion: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                <Campo label="Año de realización" opcional><AnioSelect valor={c.anio} onCambiar={(v) => editarItem("cursos", i, { anio: v })} /></Campo>
              </div>
            )}
          />
        )}

        {actual === "herramientas" && (
          <div className="space-y-4">
            {HERRAMIENTAS.map((h) => (
              <Chips key={h} titulo={h} opciones={NIVELES_HERRAMIENTA} valor={d.herramientas[h]} desmarcable onElegir={(v) => set("herramientas", { ...d.herramientas, [h]: v })} />
            ))}
            <Campo label="¿Usás algún software específico de tu trabajo?" opcional ayuda="Ej: SAP, Tango, Bejerman, AutoCAD, SolidWorks, Photoshop, CRM, ERP.">
              <input value={d.software} onChange={(e) => set("software", e.target.value)} maxLength={300} className={FIELD} />
            </Campo>
          </div>
        )}

        {actual === "idiomasPregunta" && <Opciones opciones={SI_NO} valor={r.idiomas} columnas onElegir={(v) => elegir({ idiomas: v === "Sí" ? (d.idiomas.length ? d.idiomas : [idiomaVacio()]) : [] }, { idiomas: v as SiNo })} />}

        {actual === "idiomas" && (
          <Lista items={d.idiomas} quitar={(i) => set("idiomas", d.idiomas.filter((_, j) => j !== i))} agregar={() => set("idiomas", [...d.idiomas, idiomaVacio()])} textoAgregar="Agregar otro idioma"
            render={(idioma, i) => {
              const comun = (IDIOMAS_COMUNES as readonly string[]).includes(idioma.idioma);
              const otro = !comun && idioma.idioma !== "";
              return (
                <div className="space-y-3">
                  <Chips titulo="Idioma" opciones={[...IDIOMAS_COMUNES, "Otro"]} valor={comun ? idioma.idioma : otro ? "Otro" : ""} onElegir={(v) => editarItem("idiomas", i, { idioma: v === "Otro" ? " " : v })} />
                  {otro && <Campo label="¿Cuál?"><input value={idioma.idioma.trimStart()} onChange={(ev) => editarItem("idiomas", i, { idioma: ev.target.value || " " })} maxLength={40} autoFocus className={FIELD} /></Campo>}
                  <Chips titulo="Nivel" opciones={NIVELES_IDIOMA} valor={idioma.nivel} onElegir={(v) => editarItem("idiomas", i, { nivel: v })} />
                </div>
              );
            }}
          />
        )}

        {actual === "viajar" && <Opciones opciones={VIAJAR} valor={d.viajar} onElegir={(v) => elegir({ viajar: v })} />}

        {actual === "licencia" && (
          <div className="space-y-4">
            <Opciones opciones={SI_NO} valor={d.licencia} columnas onElegir={(v) => elegir({ licencia: v as SiNo, licenciaCategoria: v === "Sí" ? d.licenciaCategoria : "" }, {}, v === "No")} />
            {d.licencia === "Sí" && (
              <ChipsVarios titulo="¿Qué categoría?" opciones={CATEGORIAS_LICENCIA} valor={d.licenciaCategoria} onCambiar={(v) => set("licenciaCategoria", v)} />
            )}
          </div>
        )}

        {actual === "vehiculo" && <Opciones opciones={SI_NO} valor={d.vehiculo} columnas onElegir={(v) => elegir({ vehiculo: v as SiNo })} />}

        {actual === "trabaja" && <Opciones opciones={SI_NO} valor={d.trabajaActualmente} columnas onElegir={(v) => elegir({ trabajaActualmente: v as SiNo })} />}

        {actual === "experienciaPregunta" && <Opciones opciones={SI_NO} valor={d.tieneExperiencia} columnas onElegir={(v) => elegir({ tieneExperiencia: v as SiNo, experiencias: v === "Sí" && d.experiencias.length === 0 ? [experienciaVacia()] : d.experiencias })} />}

        {actual === "experiencias" && (
          <Lista items={d.experiencias} quitar={(i) => set("experiencias", d.experiencias.filter((_, j) => j !== i))} agregar={() => set("experiencias", [...d.experiencias, experienciaVacia()])} textoAgregar="Agregar otra experiencia laboral"
            render={(x, i) => <Trabajo x={x} cambiar={(cambio) => editarItem("experiencias", i, cambio)} />}
          />
        )}

        {actual === "anios" && <Opciones opciones={ANIOS_EXPERIENCIA} valor={d.aniosExperiencia} onElegir={(v) => elegir({ aniosExperiencia: v })} />}

        {actual === "lidero" && (
          <div className="space-y-4">
            <Opciones opciones={SI_NO} valor={d.lideroEquipos} columnas onElegir={(v) => elegir({ lideroEquipos: v as SiNo, cantidadACargo: v === "Sí" ? d.cantidadACargo : "" }, {}, v === "No")} />
            {d.lideroEquipos === "Sí" && <Chips titulo="¿Cuántas personas tuviste a cargo?" opciones={PERSONAS_A_CARGO} valor={d.cantidadACargo} onElegir={(v) => elegir({ cantidadACargo: v })} />}
          </div>
        )}

        {actual === "supervision" && <Opciones opciones={SI_NO} valor={d.supervision} columnas onElegir={(v) => elegir({ supervision: v as SiNo })} />}

        {actual === "modalidad" && <Opciones opciones={MODALIDADES} valor={d.modalidad} onElegir={(v) => elegir({ modalidad: v })} />}

        {actual === "jornada" && <Opciones opciones={JORNADAS} valor={d.jornada} onElegir={(v) => elegir({ jornada: v })} />}

        {actual === "perfil" && (
          <div className="space-y-3">
            <textarea value={d.perfil} onChange={(e) => set("perfil", e.target.value)} maxLength={PERFIL_MAX} rows={6} aria-label="Sobre vos" className={`${FIELD} resize-none`} />
            <p className={`text-xs ${d.perfil.trim().length < PERFIL_MIN ? "text-slate-500" : "text-emerald-700"}`}>
              {d.perfil.trim().length < PERFIL_MIN ? `Te faltan ${PERFIL_MIN - d.perfil.trim().length} caracteres.` : "¡Bien!"} ({d.perfil.trim().length}/{PERFIL_MAX})
            </p>
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-500">Ideas para sumar con un toque</p>
              <div className="flex flex-wrap gap-2">
                {IDEAS_PERFIL.filter((idea) => !d.perfil.includes(idea)).map((idea) => (
                  <button key={idea} type="button" onClick={() => set("perfil", `${d.perfil.trim()} ${idea}`.trim().slice(0, PERFIL_MAX))} className="rounded-full border border-slate-200 bg-white/80 px-3 py-1.5 text-sm text-slate-700 hover:border-slate-300">
                    + {idea}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {actual === "adjunto" && (
          <div className="space-y-4">
            <Opciones opciones={SI_NO} etiquetas={{ Sí: "Sí, subir archivo", No: "No, seguir" }} valor={r.adjunto} columnas onElegir={(v) => elegir({}, { adjunto: v as SiNo }, v === "No")} />
            {r.adjunto === "Sí" && (
              <div className="space-y-3">
                {adjunto && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/80 p-3 text-sm ring-1 ring-slate-200">
                    <span className="min-w-0 truncate">📄 <strong>{adjunto.nombre}</strong></span>
                    <button type="button" onClick={quitarAdjunto} disabled={subiendo} className="shrink-0 text-xs font-semibold text-red-600">Quitar</button>
                  </div>
                )}
                <label className={`glass-btn glass-btn-ghost flex cursor-pointer justify-center px-5 py-3 ${subiendo ? "pointer-events-none opacity-60" : ""}`}>
                  📎 {subiendo ? "Subiendo…" : adjunto ? "Cambiar el archivo" : "Elegir el archivo"}
                  <input type="file" accept=".pdf,application/pdf" className="sr-only" onChange={(e) => { void subirAdjunto(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                <p className="text-center text-xs text-slate-500">En PDF, de hasta 5 MB.</p>
              </div>
            )}
          </div>
        )}

        {actual === "revision" && <Revision d={d} r={r} adjunto={adjunto} foto={foto} editar={(paso) => { const destino = PANTALLAS.find((p) => p.paso === paso && (!p.visible || p.visible(d, r))); if (destino) { setEditando(paso); ir(destino.id); } }} />}

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <div className="flex items-center justify-between gap-3 pt-1">
          {actual !== enCamino[0]?.id ? (
            <button type="button" onClick={retroceder} className="px-2 py-3 text-sm font-semibold text-slate-500 hover:text-slate-700">← Atrás</button>
          ) : <span />}
          {actual === "adjunto" && r.adjunto !== "Sí" ? null : actual === "revision" ? (
            <button type="button" onClick={finalizar} disabled={busy} className="glass-btn px-6 py-3 disabled:opacity-60">{busy ? "Guardando…" : completo ? "Guardar cambios" : "Finalizar postulación"}</button>
          ) : (
            <button type="button" onClick={() => avanzar()} disabled={subiendo} className={`px-6 py-3 disabled:opacity-60 ${opcional && !respondida ? "glass-btn glass-btn-ghost" : "glass-btn"}`}>
              {actual === "foto" ? (foto ? "Seguir con esta foto" : "Saltear") : opcional && !respondida ? "Saltear" : editando ? "Listo" : "Continuar"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

const COLORES_CONFETI = ["#2563eb", "#059669", "#f59e0b", "#ef4444", "#a855f7", "#14b8a6"];

/** Papelitos que caen una vez al terminar. Con «reducir movimiento» no aparecen. */
function Confeti() {
  const [papelitos] = useState(() =>
    Array.from({ length: 36 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.6,
      duracion: 1.8 + Math.random() * 1.4,
      color: COLORES_CONFETI[i % COLORES_CONFETI.length],
      ancho: 6 + Math.random() * 6,
      giro: Math.random() > 0.5 ? 1 : -1,
    })),
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden>
      {papelitos.map((p, i) => (
        <span key={i} className="cv-confeti absolute top-0 block rounded-[2px]"
          style={{ left: `${p.left}%`, width: p.ancho, height: p.ancho * 0.45, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.duracion}s`, ["--giro" as string]: p.giro }} />
      ))}
    </div>
  );
}

function Campo({ label, ayuda, opcional, children }: { label: string; ayuda?: string; opcional?: boolean; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      {opcional && <span className="font-normal text-slate-500"> (opcional)</span>}
      {children}
      {ayuda && <span className="mt-1 block text-xs font-normal text-slate-500">{ayuda}</span>}
    </label>
  );
}

/** Opciones grandes, una abajo de la otra: se tocan con el pulgar y avanzan solas. */
function Opciones({ opciones, valor, onElegir, columnas, etiquetas }: { opciones: readonly string[]; valor: string; onElegir: (v: string) => void; columnas?: boolean; /** Texto del botón cuando no es el valor que se guarda. */ etiquetas?: Record<string, string> }) {
  return (
    <div className={`grid gap-2.5 ${columnas ? "grid-cols-2" : ""}`}>
      {opciones.map((op) => {
        const sel = valor === op;
        return (
          <button key={op} type="button" aria-pressed={sel} onClick={() => onElegir(op)}
            className={`flex min-h-14 items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3 text-left text-base font-semibold transition-colors ${sel ? ACENTO_SEL : "border-slate-200 bg-white/80 text-slate-700 hover:border-slate-300"}`}>
            <span>{etiquetas?.[op] ?? op}</span>
            {sel && <span aria-hidden>✓</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Chips chicos para elegir una opción dentro de una pantalla con más cosas. */
function Chips({ titulo, opciones, valor, onElegir, desmarcable }: { titulo: string; opciones: readonly string[]; valor: string; onElegir: (v: string) => void; desmarcable?: boolean }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-slate-700">{titulo}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((op) => {
          const sel = valor === op;
          return (
            <button key={op} type="button" aria-pressed={sel} onClick={() => onElegir(sel && desmarcable ? "" : op)}
              className={`rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors ${sel ? ACENTO_SEL : "border-slate-200 bg-white/80 text-slate-600 hover:border-slate-300"}`}>
              {op}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Varias a la vez (categorías de licencia): se guardan separadas por coma. */
function ChipsVarios({ titulo, opciones, valor, onCambiar }: { titulo: string; opciones: readonly string[]; valor: string; onCambiar: (v: string) => void }) {
  const elegidas = valor.split(",").map((v) => v.trim()).filter(Boolean);
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-slate-700">{titulo} <span className="font-normal text-slate-500">(podés tocar varias)</span></legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((op) => {
          const sel = elegidas.includes(op);
          return (
            <button key={op} type="button" aria-pressed={sel} onClick={() => onCambiar((sel ? elegidas.filter((e) => e !== op) : [...elegidas, op]).join(", "))}
              className={`rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors ${sel ? ACENTO_SEL : "border-slate-200 bg-white/80 text-slate-600 hover:border-slate-300"}`}>
              {op}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Lista<T>({ items, render, agregar, quitar, textoAgregar }: { items: T[]; render: (item: T, i: number) => React.ReactNode; agregar: () => void; quitar: (i: number) => void; textoAgregar: string }) {
  return (
    <div className="space-y-3">
      {items.map((item, i) => (
        <div key={i} className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200">
          {items.length > 1 || i > 0 ? (
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold tracking-wide text-slate-400 uppercase">{i + 1}</span>
              <button type="button" onClick={() => quitar(i)} className="text-xs font-semibold text-red-600">Quitar</button>
            </div>
          ) : (
            <div className="mb-1 flex justify-end"><button type="button" onClick={() => quitar(i)} className="text-xs font-semibold text-red-600">Quitar</button></div>
          )}
          {render(item, i)}
        </div>
      ))}
      {items.length < MAX_ITEMS && <button type="button" onClick={agregar} className="glass-btn glass-btn-ghost w-full px-4 py-3 text-sm">+ {textoAgregar}</button>}
    </div>
  );
}

/** Un trabajo: los campos del documento, con «¿Es tu trabajo actual?» y «¿Personas a cargo?» para tocar. */
function Trabajo({ x, cambiar }: { x: Experiencia; cambiar: (cambio: Partial<Experiencia>) => void }) {
  return (
    <div className="space-y-3">
      <Campo label="Empresa"><input value={x.empresa} onChange={(e) => cambiar({ empresa: e.target.value })} maxLength={120} className={FIELD} /></Campo>
      <Campo label="Puesto ocupado"><input value={x.puesto} onChange={(e) => cambiar({ puesto: e.target.value })} maxLength={120} className={FIELD} /></Campo>
      <Chips titulo="¿Es tu trabajo actual?" opciones={SI_NO} valor={x.actual ? "Sí" : "No"} onElegir={(v) => cambiar({ actual: v === "Sí", hasta: v === "Sí" ? "" : x.hasta })} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FechaSelect titulo="Ingreso" valor={x.desde} onCambiar={(v) => cambiar({ desde: v })} />
        {x.actual ? (
          <div>
            <p className="text-sm font-semibold text-slate-700">Egreso</p>
            <p className="mt-1 rounded-xl bg-white/60 px-3 py-3 text-base text-slate-500 ring-1 ring-slate-200">Hasta hoy</p>
          </div>
        ) : (
          <FechaSelect titulo="Egreso" valor={x.hasta} onCambiar={(v) => cambiar({ hasta: v })} />
        )}
      </div>
      <Campo label="Tus principales responsabilidades" opcional>
        <textarea value={x.tareas} onChange={(e) => cambiar({ tareas: e.target.value })} maxLength={600} rows={3} className={`${FIELD} resize-none`} />
      </Campo>
      <Chips titulo="¿Tuviste personas a cargo?" opciones={SI_NO} valor={x.aCargo} onElegir={(v) => cambiar({ aCargo: v as SiNo, aCargoDetalle: v === "Sí" ? x.aCargoDetalle : "" })} />
      {x.aCargo === "Sí" && <Campo label="Breve descripción" opcional><input value={x.aCargoDetalle} onChange={(e) => cambiar({ aCargoDetalle: e.target.value })} maxLength={300} placeholder="Ej: un equipo de 4 técnicos" className={FIELD} /></Campo>}
    </div>
  );
}

const ESTE_ANIO = new Date().getFullYear();
const ANIOS_LISTA = Array.from({ length: 61 }, (_, i) => String(ESTE_ANIO - i));

/** Un año de una lista que arranca en «Indefinido»: en el celular abre la ruedita. */
function AnioSelect({ valor, onCambiar }: { valor: string; onCambiar: (v: string) => void }) {
  return (
    <select value={valor} onChange={(e) => onCambiar(e.target.value)} className={FIELD}>
      <option value="">Indefinido</option>
      {ANIOS_LISTA.map((a) => <option key={a} value={a}>{a}</option>)}
    </select>
  );
}

/**
 * Fecha de un trabajo: año y, si quiere, el mes. Las dos arrancan en
 * «Indefinido» y ninguna es obligatoria. Se guarda «AAAA» o «AAAA-MM».
 */
function FechaSelect({ titulo, valor, onCambiar }: { titulo: string; valor: string; onCambiar: (v: string) => void }) {
  const [anio = "", mes = ""] = valor.split("-");
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-slate-700">{titulo} <span className="font-normal text-slate-500">(opcional)</span></legend>
      <div className="grid grid-cols-[1.2fr_1fr] gap-2">
        <select aria-label={`${titulo}: año`} value={anio} onChange={(e) => onCambiar(e.target.value ? (mes ? `${e.target.value}-${mes}` : e.target.value) : "")} className={FIELD}>
          <option value="">Indefinido</option>
          {ANIOS_LISTA.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select aria-label={`${titulo}: mes`} value={mes} disabled={!anio} onChange={(e) => onCambiar(e.target.value ? `${anio}-${e.target.value}` : anio)} className={`${FIELD} disabled:opacity-50`}>
          <option value="">Mes</option>
          {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}
        </select>
      </div>
    </fieldset>
  );
}

function Revision({ d, r, adjunto, foto, editar }: { d: DatosCv; r: Respuestas; adjunto: Adjunto; foto: string | null; editar: (paso: PasoCv) => void }) {
  const anios = edad(d.nacimiento);
  const herramientas = herramientasLegibles(d);
  const resumen: Record<Exclude<PasoCv, "revision">, string> = {
    foto: foto ? "Con tu foto de perfil" : "Sin foto (va con tus iniciales)",
    personales: [nombreCompleto(d), d.dni && `DNI ${dniLegible(d.dni)}`, anios != null ? `${anios} años` : "", d.telefono, d.localidad].filter(Boolean).join(" · "),
    formacion: [d.nivelEducativo, ...d.estudios.map((e) => `${e.titulo} (${e.estado.toLowerCase()})`)].filter(Boolean).join(" · "),
    cursos: d.cursos.map((c) => c.nombre).join(" · ") || (r.cursos === "No" ? "Sin cursos" : "Sin cargar"),
    herramientas: [...herramientas, d.software.trim()].filter(Boolean).join(" · ") || "Sin cargar",
    idiomas: d.idiomas.map((i) => `${i.idioma.trim()} ${i.nivel.toLowerCase()}`).join(" · ") || (r.idiomas === "No" ? "Solo español" : "Sin cargar"),
    disponibilidad: [d.viajar && `Viajar: ${d.viajar}`, d.licencia && `Licencia: ${d.licencia}${d.licencia === "Sí" && d.licenciaCategoria ? ` (${d.licenciaCategoria})` : ""}`, d.vehiculo && `Vehículo: ${d.vehiculo}`].filter(Boolean).join(" · ") || "Sin cargar",
    situacion: d.trabajaActualmente ? (d.trabajaActualmente === "Sí" ? "Trabajando actualmente" : "Sin trabajo actualmente") : "",
    experiencia: [d.tieneExperiencia === "Sí" ? d.experiencias.map((x) => `${x.puesto} · ${x.empresa}${periodoExperiencia(x) ? ` (${periodoExperiencia(x)})` : ""}`).join(" · ") : d.tieneExperiencia === "No" ? "Sin experiencia previa" : "", d.aniosExperiencia].filter(Boolean).join(" · "),
    modalidad: [d.modalidad && `Modalidad: ${d.modalidad}`, d.jornada && `Jornada: ${d.jornada}`].filter(Boolean).join(" · "),
    perfil: d.perfil.trim().slice(0, 120) + (d.perfil.trim().length > 120 ? "…" : ""),
    adjunto: adjunto ? adjunto.nombre : "Sin archivo (es opcional)",
  };
  return (
    <ul className="space-y-2">
      {PASOS_CV.filter((p) => p.id !== "revision").map((p) => {
        const problema = validarPaso(p.id, d);
        return (
          <li key={p.id}>
            <button type="button" onClick={() => editar(p.id)} className="flex w-full items-start justify-between gap-3 rounded-2xl bg-white/70 p-3 text-left text-sm ring-1 ring-slate-200 hover:ring-slate-300">
              <span className="min-w-0">
                <span className="block font-semibold text-slate-900">{problema ? "⚠️" : "✅"} {p.titulo}</span>
                <span className={`mt-0.5 block break-words ${problema ? "text-red-700" : "text-slate-600"}`}>{problema ?? (resumen[p.id as Exclude<PasoCv, "revision">] || "—")}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-[var(--accent-dark)]">Editar</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
