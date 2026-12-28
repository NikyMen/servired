import { formatDate } from "@/lib/format";
import type { listarCandidatos } from "@/lib/curriculum-server";
import { AdminRrhh, type UsuarioRrhhFila } from "@/components/AdminRrhh";

type Candidato = Awaited<ReturnType<typeof listarCandidatos>>[number];

/**
 * «Aceptan dependencia»: quienes quieren ofertas en relación de dependencia,
 * con su CV debajo del nombre para verlo o bajarlo, de a uno o todos juntos. La usan administración y
 * RRHH; las cuentas de RRHH (`usuariosRrhh`) solo las administra el admin.
 */
export function AdminEmpleo({ candidatos, usuariosRrhh }: { candidatos: Candidato[]; usuariosRrhh: UsuarioRrhhFila[] | null }) {
  const conCv = candidatos.filter((c) => c.curriculum?.completedAt).length;
  return (
    <div className="space-y-5">
      <div className="adm-card adm-card-pad flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          <strong className="text-slate-900">{conCv}</strong> de {candidatos.length} con el CV terminado. El PDF sale de lo que cada persona completó en «Crear mi CV»; si además subió el suyo, se baja aparte.
        </p>
        {conCv > 0 ? (
          <a href="/api/admin/cv/todos" className="adm-btn">Descargar todos los CV ({conCv})</a>
        ) : (
          <span className="adm-btn adm-btn-ghost pointer-events-none opacity-60">Todavía no hay CV para descargar</span>
        )}
      </div>

      {candidatos.length === 0 ? (
        <div className="adm-card adm-card-pad text-sm text-slate-500">Todavía nadie pidió ofertas en relación de dependencia. Se anotan al terminar «Crear mi CV» desde Mi perfil, o tildando la pregunta al registrarse o en el alta de oferente.</div>
      ) : (
        <div className="adm-card overflow-x-auto">
          <table className="adm-table min-w-[960px]">
            <thead>
              <tr><th>Persona</th><th>Contacto</th><th>Oferente</th><th>Rubros</th><th>Localidad</th><th>Desde</th></tr>
            </thead>
            <tbody>
              {candidatos.map((persona) => {
                const telefono = persona.kycCase?.phone || persona.professional?.phone || null;
                const rubros = persona.professional?.categoryLinks.map((link) => link.category.name).join(", ");
                const cv = persona.curriculum;
                return (
                  <tr key={persona.id}>
                    <td>
                      <p className="font-semibold text-slate-900">{persona.name}</p>
                      {persona.professional?.headline && <p className="text-xs text-slate-500">{persona.professional.headline}</p>}
                      {cv?.completedAt ? (
                        <div className="mt-2 space-y-1">
                          <div className="flex flex-wrap gap-1.5">
                            <a href={`/api/admin/cv/${persona.id}?ver=1`} target="_blank" rel="noopener noreferrer" className="adm-btn adm-btn-sm">Ver CV</a>
                            <a href={`/api/admin/cv/${persona.id}`} className="adm-btn adm-btn-ghost adm-btn-sm">Descargar</a>
                          </div>
                          {cv.adjunto && <a href={`/api/admin/cv/${persona.id}/adjunto`} className="block text-xs text-indigo-700 hover:underline">+ su CV propio{cv.adjuntoNombre ? ` (${cv.adjuntoNombre})` : ""}</a>}
                          <p className="text-[11px] text-slate-400">Actualizado el {formatDate(cv.updatedAt)}</p>
                        </div>
                      ) : (
                        <span className={`adm-badge mt-2 ${cv ? "adm-badge-warn" : ""}`}>{cv ? "CV a medio armar" : "Sin CV"}</span>
                      )}
                    </td>
                    <td>
                      <a href={`mailto:${persona.email}`} className="block text-indigo-700 hover:underline">{persona.email}</a>
                      {telefono ? <span className="text-xs text-slate-600">{telefono}</span> : <span className="text-xs text-slate-400">Sin teléfono todavía</span>}
                    </td>
                    <td>
                      {persona.professional ? (
                        <span className={`adm-badge ${persona.professional.profileStatus === "approved" ? "adm-badge-ok" : "adm-badge-warn"}`}>
                          {persona.professional.providerType === "profesional" ? "Profesional" : "Oficio"} · {persona.professional.profileStatus === "approved" ? "aprobado" : persona.professional.profileStatus === "pending" ? "en revisión" : persona.professional.profileStatus}
                        </span>
                      ) : (
                        <span className="adm-badge">Busco</span>
                      )}
                    </td>
                    <td className="max-w-[16rem] text-slate-600">{rubros || "—"}</td>
                    <td className="text-slate-600">{persona.locality ? `${persona.locality.name}, ${persona.locality.province}` : "—"}</td>
                    <td className="text-slate-500">{persona.ofertasDependenciaAt ? formatDate(persona.ofertasDependenciaAt) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {usuariosRrhh && <AdminRrhh usuarios={usuariosRrhh} />}
    </div>
  );
}
