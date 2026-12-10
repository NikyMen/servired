"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import {
  ESTADOS_ESTUDIO, HERRAMIENTAS, JORNADAS, MAX_ITEMS, MODALIDADES, NIVELES_EDUCATIVOS, NIVELES_HERRAMIENTA, NIVELES_IDIOMA,
  PASOS_CV, PERFIL_MAX, PERFIL_MIN, SEXOS, SI_NO, VIAJAR,
  cursoVacio, edad, estudioVacio, experienciaVacia, herramientasLegibles, idiomaVacio, nombreCompleto, periodoExperiencia, validarPaso,
  type DatosCv, type PasoCv,
} from "@/lib/curriculum";

const FIELD = "glass-field mt-1 w-full px-3 py-2.5 text-sm";
const TOTAL = PASOS_CV.length;

type Adjunto = { nombre: string; size: number } | null;

/**
 * «Crear mi CV»: el mismo formato que el alta del oferente (un paso por
 * pantalla, «Paso N de M», Atrás y Continuar) con los pasos del documento del
 * cliente. Cada «Continuar» guarda el borrador en el servidor.
 */
export function CvForm({
  inicial,
  completo,
  adjuntoInicial,
  avatarUrl,
  nombreCuenta,
  volverA,
}: {
  inicial: DatosCv;
  completo: boolean;
  adjuntoInicial: Adjunto;
  avatarUrl: string | null;
  nombreCuenta: string;
  volverA: string;
}) {
  const [d, setD] = useState<DatosCv>(inicial);
  const [paso, setPaso] = useState(completo ? TOTAL : 1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listo, setListo] = useState(false);
  const [adjunto, setAdjunto] = useState<Adjunto>(adjuntoInicial);
  const [subiendo, setSubiendo] = useState(false);
  const arriba = useRef<HTMLDivElement>(null);
  const actual = PASOS_CV[paso - 1];

  const set = <K extends keyof DatosCv>(clave: K, valor: DatosCv[K]) => {
    setD((prev) => ({ ...prev, [clave]: valor }));
    setError(null);
  };

  /** Cambia un elemento de una lista (estudios, cursos, idiomas, experiencias). */
  function editarItem<K extends "estudios" | "cursos" | "idiomas" | "experiencias">(clave: K, i: number, cambio: Partial<DatosCv[K][number]>) {
    setD((prev) => ({ ...prev, [clave]: (prev[clave] as DatosCv[K][number][]).map((item, j) => (j === i ? { ...item, ...cambio } : item)) }));
    setError(null);
  }

  async function guardarBorrador(datos: DatosCv) {
    await fetch("/api/cv", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ datos }) }).catch(() => null);
  }

  function irA(n: number) {
    setError(null);
    setPaso(n);
    arriba.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function continuar() {
    const problema = validarPaso(actual.id, d);
    if (problema) return setError(problema);
    void guardarBorrador(d);
    irA(Math.min(TOTAL, paso + 1));
  }

  async function finalizar() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/cv", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ datos: d }) }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; paso?: number } | null;
    setBusy(false);
    if (!res?.ok) {
      if (data?.paso) setPaso(data.paso);
      return setError(data?.error ?? "No pudimos guardar tu CV. Probá de nuevo.");
    }
    setListo(true);
    arriba.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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

  if (listo) {
    return (
      <div ref={arriba} className="mx-auto max-w-3xl scroll-mt-24 space-y-5">
        <div className="glass glass-solid space-y-4 rounded-2xl p-6 text-center">
          <p className="text-4xl" aria-hidden>✅</p>
          <h1 className="text-2xl font-bold text-slate-900">¡Tu CV quedó listo!</h1>
          <p className="text-sm text-slate-600">Administración ya lo puede ver y te va a acercar por privado las ofertas de trabajo en relación de dependencia que te sirvan. Lo podés editar cuando quieras desde tu perfil.</p>
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <a href="/api/cv/pdf" className="glass-btn px-5 py-2.5 text-sm">Descargar mi CV (PDF)</a>
            <Link href={volverA} className="glass-btn glass-btn-ghost px-5 py-2.5 text-sm">Volver a mi perfil</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={arriba} className="mx-auto max-w-3xl scroll-mt-24 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{completo ? "Editar mi CV" : "Crear mi CV"}</h1>
          <p className="mt-1 text-sm text-slate-500">Para recibir ofertas laborales en relación de dependencia. Se guarda solo en cada paso: podés dejarlo y seguir después.</p>
        </div>
        <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">Paso {paso} de {TOTAL}</span>
      </div>

      <div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200/70" role="progressbar" aria-valuemin={1} aria-valuemax={TOTAL} aria-valuenow={paso} aria-label="Avance del CV">
          <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all" style={{ width: `${(paso / TOTAL) * 100}%` }} />
        </div>
        <p className="mt-1.5 text-xs font-semibold text-slate-500">{actual.titulo}{actual.obligatorio ? "" : " · opcional"}</p>
      </div>

      <div className="glass glass-solid space-y-5 rounded-2xl p-5 sm:p-6">
        {actual.id === "personales" && (
          <>
            <div className="flex items-center gap-3 rounded-xl bg-white/60 p-3">
              <Avatar name={nombreCompleto(d) || nombreCuenta} color="#2563eb" src={avatarUrl} size={56} />
              <p className="text-sm text-slate-600">{avatarUrl ? "Es la foto de tu perfil y va en el CV." : "Sin foto: el CV va con tus iniciales."} La cambiás desde <Link href={volverA} className="font-semibold text-blue-700 underline">Mi perfil</Link>.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo label="Nombre"><input value={d.nombre} onChange={(e) => set("nombre", e.target.value)} maxLength={60} autoComplete="given-name" className={FIELD} /></Campo>
              <Campo label="Apellido"><input value={d.apellido} onChange={(e) => set("apellido", e.target.value)} maxLength={60} autoComplete="family-name" className={FIELD} /></Campo>
              <Campo label="Fecha de nacimiento" ayuda={edad(d.nacimiento) != null ? `${edad(d.nacimiento)} años` : undefined}>
                <input type="date" value={d.nacimiento} onChange={(e) => set("nacimiento", e.target.value)} max={new Date().toISOString().slice(0, 10)} className={FIELD} />
              </Campo>
              <Campo label="Teléfono celular"><input value={d.telefono} onChange={(e) => set("telefono", e.target.value)} maxLength={30} inputMode="tel" autoComplete="tel" placeholder="Ej: 379 4123456" className={FIELD} /></Campo>
              <Campo label="Correo electrónico" ayuda="Es el de tu cuenta."><input value={d.email} readOnly className={`${FIELD} opacity-70`} /></Campo>
              <Campo label="Localidad"><input value={d.localidad} onChange={(e) => set("localidad", e.target.value)} maxLength={120} className={FIELD} /></Campo>
            </div>
            <Campo label="Dirección"><input value={d.direccion} onChange={(e) => set("direccion", e.target.value)} maxLength={120} autoComplete="street-address" className={FIELD} /></Campo>
            <Opciones legend="¿Con qué sexo te identificás?" opcional opciones={SEXOS} valor={d.sexo} onChange={(v) => set("sexo", v)} />
          </>
        )}

        {actual.id === "formacion" && (
          <>
            <Opciones legend="Nivel educativo más alto" opciones={NIVELES_EDUCATIVOS} valor={d.nivelEducativo} onChange={(v) => set("nivelEducativo", v)} />
            <Lista
              titulo="Estudios"
              ayuda="Título o carrera de cada estudio, terminado o no."
              items={d.estudios}
              agregar={() => set("estudios", [...d.estudios, estudioVacio()])}
              quitar={(i) => set("estudios", d.estudios.filter((_, j) => j !== i))}
              textoAgregar="Agregar otro estudio"
              render={(e, i) => (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Título o carrera"><input value={e.titulo} onChange={(ev) => editarItem("estudios", i, { titulo: ev.target.value })} maxLength={120} placeholder="Ej: Técnico electromecánico" className={FIELD} /></Campo>
                  <Campo label="Institución"><input value={e.institucion} onChange={(ev) => editarItem("estudios", i, { institucion: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                  <Campo label="Año de inicio" opcional><input value={e.inicio} onChange={(ev) => editarItem("estudios", i, { inicio: ev.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" placeholder="Ej: 2015" className={FIELD} /></Campo>
                  <Campo label="Estado">
                    <select value={e.estado} onChange={(ev) => editarItem("estudios", i, { estado: ev.target.value })} className={FIELD}>
                      <option value="">Elegí</option>
                      {ESTADOS_ESTUDIO.map((op) => <option key={op}>{op}</option>)}
                    </select>
                  </Campo>
                </div>
              )}
            />
          </>
        )}

        {actual.id === "cursos" && (
          <Lista
            titulo="Cursos y capacitaciones"
            ayuda="Cursos, talleres o certificaciones que sumen a tu búsqueda. Si no tenés, seguí de largo."
            items={d.cursos}
            agregar={() => set("cursos", [...d.cursos, cursoVacio()])}
            quitar={(i) => set("cursos", d.cursos.filter((_, j) => j !== i))}
            textoAgregar={d.cursos.length ? "Agregar otro curso" : "Agregar un curso"}
            render={(c, i) => (
              <div className="grid gap-3 sm:grid-cols-3">
                <Campo label="Nombre del curso"><input value={c.nombre} onChange={(ev) => editarItem("cursos", i, { nombre: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                <Campo label="Institución" opcional><input value={c.institucion} onChange={(ev) => editarItem("cursos", i, { institucion: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                <Campo label="Año" opcional><input value={c.anio} onChange={(ev) => editarItem("cursos", i, { anio: ev.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" placeholder="Ej: 2023" className={FIELD} /></Campo>
              </div>
            )}
          />
        )}

        {actual.id === "herramientas" && (
          <>
            {HERRAMIENTAS.map((h) => (
              <Opciones key={h} legend={h} opciones={NIVELES_HERRAMIENTA} valor={d.herramientas[h]} onChange={(v) => set("herramientas", { ...d.herramientas, [h]: v })} />
            ))}
            <Campo label="¿Usás algún software específico de tu trabajo?" opcional ayuda="Ej: SAP, Tango, Bejerman, AutoCAD, SolidWorks, Photoshop, algún CRM o ERP.">
              <textarea value={d.software} onChange={(e) => set("software", e.target.value)} maxLength={300} rows={2} className={`${FIELD} resize-none`} />
            </Campo>
          </>
        )}

        {actual.id === "idiomas" && (
          <Lista
            titulo="Idiomas"
            ayuda="Además del español. Si no hablás otro, seguí de largo."
            items={d.idiomas}
            agregar={() => set("idiomas", [...d.idiomas, idiomaVacio()])}
            quitar={(i) => set("idiomas", d.idiomas.filter((_, j) => j !== i))}
            textoAgregar={d.idiomas.length ? "Agregar otro idioma" : "Agregar un idioma"}
            render={(idioma, i) => (
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Idioma">
                  <input value={idioma.idioma} onChange={(ev) => editarItem("idiomas", i, { idioma: ev.target.value })} maxLength={40} list="cv-idiomas" placeholder="Ej: Inglés" className={FIELD} />
                </Campo>
                <Campo label="Nivel">
                  <select value={idioma.nivel} onChange={(ev) => editarItem("idiomas", i, { nivel: ev.target.value })} className={FIELD}>
                    <option value="">Elegí</option>
                    {NIVELES_IDIOMA.map((op) => <option key={op}>{op}</option>)}
                  </select>
                </Campo>
              </div>
            )}
          />
        )}

        {actual.id === "disponibilidad" && (
          <>
            <Opciones legend="¿Tenés disponibilidad para viajar?" opciones={VIAJAR} valor={d.viajar} onChange={(v) => set("viajar", v)} />
            <Opciones legend="¿Tenés licencia de conducir?" opciones={SI_NO} valor={d.licencia} onChange={(v) => set("licencia", v as DatosCv["licencia"])} />
            {d.licencia === "Sí" && <Campo label="¿Qué categoría?"><input value={d.licenciaCategoria} onChange={(e) => set("licenciaCategoria", e.target.value)} maxLength={20} placeholder="Ej: B1" className={FIELD} /></Campo>}
            <Opciones legend="¿Tenés vehículo propio?" opciones={SI_NO} valor={d.vehiculo} onChange={(v) => set("vehiculo", v as DatosCv["vehiculo"])} />
          </>
        )}

        {actual.id === "experiencia" && (
          <>
            <Opciones legend="¿Estás trabajando actualmente?" opciones={SI_NO} valor={d.trabajaActualmente} onChange={(v) => set("trabajaActualmente", v as DatosCv["trabajaActualmente"])} />
            <Opciones legend="¿Tenés experiencia laboral previa?" opciones={SI_NO} valor={d.tieneExperiencia} onChange={(v) => setD((prev) => ({ ...prev, tieneExperiencia: v as DatosCv["tieneExperiencia"], experiencias: v === "Sí" && prev.experiencias.length === 0 ? [experienciaVacia()] : prev.experiencias }))} />
            {d.tieneExperiencia === "Sí" && (
              <Lista
                titulo="Experiencia laboral"
                ayuda="De la más nueva a la más vieja. Tu trabajo por cuenta propia también cuenta."
                items={d.experiencias}
                agregar={() => set("experiencias", [...d.experiencias, experienciaVacia()])}
                quitar={(i) => set("experiencias", d.experiencias.filter((_, j) => j !== i))}
                textoAgregar="Agregar otra experiencia laboral"
                render={(x, i) => (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Campo label="Empresa"><input value={x.empresa} onChange={(ev) => editarItem("experiencias", i, { empresa: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                      <Campo label="Puesto"><input value={x.puesto} onChange={(ev) => editarItem("experiencias", i, { puesto: ev.target.value })} maxLength={120} className={FIELD} /></Campo>
                      <Campo label="Fecha de ingreso"><input type="month" value={x.desde} onChange={(ev) => editarItem("experiencias", i, { desde: ev.target.value })} placeholder="AAAA-MM" className={FIELD} /></Campo>
                      {!x.actual && <Campo label="Fecha de egreso"><input type="month" value={x.hasta} onChange={(ev) => editarItem("experiencias", i, { hasta: ev.target.value })} placeholder="AAAA-MM" className={FIELD} /></Campo>}
                    </div>
                    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={x.actual} onChange={(ev) => editarItem("experiencias", i, { actual: ev.target.checked, hasta: ev.target.checked ? "" : x.hasta })} className="size-4" />Es mi trabajo actual</label>
                    <Campo label="Principales responsabilidades" opcional>
                      <textarea value={x.tareas} onChange={(ev) => editarItem("experiencias", i, { tareas: ev.target.value })} maxLength={600} rows={3} className={`${FIELD} resize-none`} />
                    </Campo>
                  </div>
                )}
              />
            )}
            <Opciones legend="¿Tuviste personas a cargo?" opciones={SI_NO} valor={d.personasACargo} onChange={(v) => set("personasACargo", v as DatosCv["personasACargo"])} />
            {d.personasACargo === "Sí" && <Campo label="Contanos brevemente"><input value={d.personasACargoDetalle} onChange={(e) => set("personasACargoDetalle", e.target.value)} maxLength={300} placeholder="Ej: un equipo de 4 técnicos de mantenimiento" className={FIELD} /></Campo>}
            <div className="space-y-4 rounded-xl bg-white/50 p-4 ring-1 ring-slate-200">
              <p className="text-sm font-semibold text-slate-900">Unas preguntas más, para las búsquedas</p>
              <Campo label="¿Cuántos años de experiencia tenés en tu profesión?"><input value={d.aniosExperiencia} onChange={(e) => set("aniosExperiencia", e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" placeholder="0" className={`${FIELD} max-w-32`} /></Campo>
              <Opciones legend="¿Lideraste equipos de trabajo?" opciones={SI_NO} valor={d.lideroEquipos} onChange={(v) => set("lideroEquipos", v as DatosCv["lideroEquipos"])} />
              {d.lideroEquipos === "Sí" && <Campo label="¿Cuántas personas tuviste a cargo, como máximo?"><input value={d.cantidadACargo} onChange={(e) => set("cantidadACargo", e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" className={`${FIELD} max-w-32`} /></Campo>}
              <Opciones legend="¿Tenés experiencia en puestos de supervisión o gerencia?" opciones={SI_NO} valor={d.supervision} onChange={(v) => set("supervision", v as DatosCv["supervision"])} />
            </div>
          </>
        )}

        {actual.id === "modalidad" && (
          <>
            <Opciones legend="Modalidad de trabajo que buscás" opciones={MODALIDADES} valor={d.modalidad} onChange={(v) => set("modalidad", v)} />
            <Opciones legend="Jornada" opciones={JORNADAS} valor={d.jornada} onChange={(v) => set("jornada", v)} />
          </>
        )}

        {actual.id === "perfil" && (
          <Campo label="Contanos brevemente sobre vos" ayuda={`Resumí tu experiencia, fortalezas, conocimientos y objetivos profesionales. ${d.perfil.trim().length}/${PERFIL_MAX} (mínimo ${PERFIL_MIN}).`}>
            <textarea value={d.perfil} onChange={(e) => set("perfil", e.target.value)} maxLength={PERFIL_MAX} rows={7} className={`${FIELD} resize-none`} />
          </Campo>
        )}

        {actual.id === "adjunto" && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Con lo que completaste ya armamos tu CV en PDF. Si además tenés uno propio actualizado, subilo y administración lo ve junto al otro.</p>
            {adjunto ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/70 p-3 text-sm ring-1 ring-slate-200">
                <span>📄 <strong>{adjunto.nombre}</strong> <span className="text-slate-500">({Math.max(1, Math.round(adjunto.size / 1024))} KB)</span></span>
                <button type="button" onClick={quitarAdjunto} disabled={subiendo} className="glass-btn glass-btn-ghost px-3 py-1.5 text-xs disabled:opacity-60">Quitar</button>
              </div>
            ) : null}
            <label className="block text-sm font-medium">{adjunto ? "Reemplazarlo por otro" : "Tu CV"} <span className="font-normal text-slate-500">(PDF, DOC o DOCX, hasta 5 MB)</span>
              <input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={subiendo} onChange={(e) => { void subirAdjunto(e.target.files?.[0]); e.target.value = ""; }} className="mt-1 block w-full text-sm" />
            </label>
            {subiendo && <p role="status" className="text-sm text-slate-500">Guardando…</p>}
          </div>
        )}

        {actual.id === "revision" && <Revision d={d} adjunto={adjunto} irA={irA} />}

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <div className="flex gap-2">
            <Link href={volverA} className="glass-btn glass-btn-ghost px-4 py-2.5 text-sm">Volver a mi perfil</Link>
            {paso > 1 && <button type="button" onClick={() => { void guardarBorrador(d); irA(paso - 1); }} className="glass-btn glass-btn-ghost px-4 py-2.5 text-sm">Atrás</button>}
          </div>
          {paso < TOTAL ? (
            <button type="button" onClick={continuar} disabled={subiendo} className="glass-btn px-5 py-2.5 text-sm disabled:opacity-60">{actual.obligatorio ? "Continuar" : vacio(actual.id, d, adjunto) ? "Saltear este paso" : "Continuar"}</button>
          ) : (
            <button type="button" onClick={finalizar} disabled={busy} className="glass-btn px-5 py-2.5 text-sm disabled:opacity-60">{busy ? "Guardando…" : completo ? "Guardar cambios" : "Finalizar postulación"}</button>
          )}
        </div>
      </div>
      <datalist id="cv-idiomas">{["Inglés", "Portugués", "Italiano", "Francés", "Alemán", "Guaraní", "Lengua de señas"].map((i) => <option key={i} value={i} />)}</datalist>
    </div>
  );
}

/** Un paso opcional sin nada cargado: el botón dice «Saltear» en vez de «Continuar». */
function vacio(paso: PasoCv, d: DatosCv, adjunto: Adjunto) {
  if (paso === "cursos") return d.cursos.length === 0;
  if (paso === "idiomas") return d.idiomas.length === 0;
  if (paso === "herramientas") return HERRAMIENTAS.every((h) => !d.herramientas[h]) && !d.software.trim();
  if (paso === "disponibilidad") return !d.viajar && !d.licencia && !d.vehiculo;
  if (paso === "adjunto") return !adjunto;
  return false;
}

function Campo({ label, ayuda, opcional, children }: { label: string; ayuda?: string; opcional?: boolean; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium text-slate-800">
      {label}
      {opcional && <span className="font-normal text-slate-500"> (opcional)</span>}
      {children}
      {ayuda && <span className="mt-1 block text-xs font-normal text-slate-500">{ayuda}</span>}
    </label>
  );
}

/** Botones de una sola opción, como los del alta: más fáciles de tocar en el celular que un select. */
function Opciones({ legend, opciones, valor, onChange, opcional }: { legend: string; opciones: readonly string[]; valor: string; onChange: (valor: string) => void; opcional?: boolean }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-800">{legend}{opcional && <span className="font-normal text-slate-500"> (opcional)</span>}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {opciones.map((op) => (
          <button key={op} type="button" aria-pressed={valor === op} onClick={() => onChange(valor === op && opcional ? "" : op)} className={`rounded-xl border px-3 py-2 text-sm font-semibold ${valor === op ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 bg-white/70 text-slate-600"}`}>
            {op}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Lista<T>({ titulo, ayuda, items, render, agregar, quitar, textoAgregar }: { titulo: string; ayuda: string; items: T[]; render: (item: T, i: number) => React.ReactNode; agregar: () => void; quitar: (i: number) => void; textoAgregar: string }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{titulo}</h2>
        <p className="text-xs text-slate-500">{ayuda}</p>
      </div>
      {items.map((item, i) => (
        <div key={i} className="rounded-xl bg-white/60 p-3 ring-1 ring-slate-200">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{i + 1}</span>
            <button type="button" onClick={() => quitar(i)} className="text-xs font-semibold text-red-600 hover:underline">Quitar</button>
          </div>
          {render(item, i)}
        </div>
      ))}
      {items.length < MAX_ITEMS && <button type="button" onClick={agregar} className="glass-btn glass-btn-ghost px-4 py-2 text-sm">+ {textoAgregar}</button>}
    </section>
  );
}

function Revision({ d, adjunto, irA }: { d: DatosCv; adjunto: Adjunto; irA: (paso: number) => void }) {
  const anios = edad(d.nacimiento);
  const herramientas = herramientasLegibles(d);
  const secciones: { paso: PasoCv; resumen: string }[] = [
    { paso: "personales", resumen: [nombreCompleto(d), anios != null ? `${anios} años` : "", d.telefono, d.localidad].filter(Boolean).join(" · ") },
    { paso: "formacion", resumen: [d.nivelEducativo, ...d.estudios.map((e) => `${e.titulo} (${e.estado.toLowerCase()})`)].filter(Boolean).join(" · ") },
    { paso: "cursos", resumen: d.cursos.map((c) => c.nombre).join(" · ") || "Sin cursos" },
    { paso: "herramientas", resumen: [...herramientas, d.software.trim()].filter(Boolean).join(" · ") || "Sin cargar" },
    { paso: "idiomas", resumen: d.idiomas.map((i) => `${i.idioma} ${i.nivel.toLowerCase()}`).join(" · ") || "Sin otros idiomas" },
    { paso: "disponibilidad", resumen: [d.viajar && `Viajar: ${d.viajar}`, d.licencia && `Licencia: ${d.licencia}${d.licencia === "Sí" ? ` (${d.licenciaCategoria})` : ""}`, d.vehiculo && `Vehículo: ${d.vehiculo}`].filter(Boolean).join(" · ") || "Sin cargar" },
    { paso: "experiencia", resumen: d.tieneExperiencia === "Sí" ? d.experiencias.map((x) => `${x.puesto} · ${x.empresa} (${periodoExperiencia(x)})`).join(" · ") : d.tieneExperiencia === "No" ? "Sin experiencia previa" : "" },
    { paso: "modalidad", resumen: [d.modalidad, d.jornada && `jornada ${d.jornada.toLowerCase()}`].filter(Boolean).join(" · ") },
    { paso: "perfil", resumen: d.perfil.trim().slice(0, 140) + (d.perfil.trim().length > 140 ? "…" : "") },
    { paso: "adjunto", resumen: adjunto ? adjunto.nombre : "Sin CV propio (no hace falta)" },
  ];
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold text-slate-900">Revisá antes de terminar</h2>
      <ul className="space-y-2">
        {secciones.map((s) => {
          const indice = PASOS_CV.findIndex((p) => p.id === s.paso);
          const problema = validarPaso(s.paso, d);
          return (
            <li key={s.paso} className="flex items-start justify-between gap-3 rounded-xl bg-white/70 p-3 text-sm ring-1 ring-slate-200">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{problema ? "⚠️" : "✅"} {PASOS_CV[indice].titulo}</p>
                <p className={`mt-0.5 break-words ${problema ? "text-red-700" : "text-slate-600"}`}>{problema ?? (s.resumen || "—")}</p>
              </div>
              <button type="button" onClick={() => irA(indice + 1)} className="shrink-0 text-xs font-semibold text-blue-700 hover:underline">Editar</button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
