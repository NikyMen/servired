import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { aniosDeExperiencia, formatDate, formatMonthYear, rotuloAnios } from "@/lib/format";
import { idDePerfil } from "@/lib/perfil-enlace";
import { getSessionUser } from "@/lib/auth";
import { Avatar, MatriculadoBadge, Rating, UrgenciasBadge, VerifiedBadge } from "@/components/ui";
import { ContratarBox } from "@/components/ContratarBox";
import { ContratarSheet } from "@/components/ContratarSheet";
import { StarIcon, MapPinIcon, WhatsAppIcon } from "@/components/icons";
import { MapView } from "@/components/MapView";
import { RADIO_ZONA_M } from "@/lib/geo";
import { MuestraTrabajos } from "@/components/MuestraTrabajos";
import { CompartirPerfil } from "@/components/CompartirPerfil";
import { fotoChica } from "@/lib/imagen";
import { tieneBeneficio } from "@/lib/beneficios";
import { ESTADOS_TRABAJO_TERMINADO } from "@/lib/trabajo";

export const dynamic = "force-dynamic";

/**
 * El perfil público. Con `dueño` se trae aunque no esté visible (pendiente,
 * con cambios pedidos u oculto): es la vista previa de «cómo me ven los
 * clientes», que antes le daba un 404 al propio profesional.
 */
async function getPro(id: string, dueño = false) {
  return prisma.professional.findFirst({
    where: dueño ? { id } : { id, profileStatus: "approved", OR: [{ userId: null }, { user: { accountStatus: "approved", perfilOculto: false } }] },
    include: {
      user: { select: { accountStatus: true, perfilOculto: true } },
      category: true,
      services: { where: { status: "activo" }, orderBy: { createdAt: "asc" } },
      workSamples: { orderBy: { createdAt: "desc" }, include: { images: { orderBy: { position: "asc" } } } },
      // Solo para nombrar los rubros de la insignia: el documento nunca sale de acá.
      credentials: { where: { status: "approved" }, select: { category: { select: { name: true } } } },
      // Terminados por el oferente, calificados o no: la calificación suma, pero
      // un trabajo hecho cuenta aunque el cliente todavía no haya opinado.
      bookings: {
        where: { status: { in: ESTADOS_TRABAJO_TERMINADO } },
        orderBy: { updatedAt: "desc" },
        include: {
          user: { select: { name: true, avatarColor: true } },
          service: { select: { title: true, description: true } },
          // La calificación de quien contrató: es lo que se muestra del trabajo, no el monto.
          reviews: { select: { rating: true, comment: true, imageUrl: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
    },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const id = await idDePerfil((await params).id);
  const pro = await getPro(id);
  // Sin perfil público (o la vista previa del dueño) no se indexa.
  return pro ? { title: `${pro.name} — ${pro.headline}` } : { title: "Profesional", robots: { index: false, follow: false } };
}

export default async function ProfesionalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const id = await idDePerfil((await params).id);
  const [publico, viewer] = await Promise.all([getPro(id), getSessionUser()]);
  const pro = publico ?? (viewer?.professionalId === id ? await getPro(id, true) : null);
  if (!pro) notFound();
  const vistaPrevia = !publico;
  // El teléfono y el WhatsApp se muestran solo con un plan pago (Premium o
  // más); en Gratis el contacto va por el chat de ServiRed.
  const whatsapp = tieneBeneficio(pro, "whatsapp") && (pro.phone?.replace(/\D/g, "").length ?? 0) >= 8 ? pro.phone : null;
  const video = tieneBeneficio(pro, "video") ? pro.videoUrl : null;
  // Denunciar queda a nombre de alguien, y nadie se denuncia a sí mismo.
  const puedeDenunciar = Boolean(viewer?.canInteract) && pro.userId !== viewer?.id;

  return (
    <div className="space-y-6">
      <Link href="/" className="text-sm font-medium text-cliente hover:underline">
        ← Volver a la búsqueda
      </Link>

      {vistaPrevia && (
        <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <strong>Vista previa: solo la ves vos.</strong> {motivoNoVisible(pro)} Así te van a ver los clientes cuando esté visible.
        </p>
      )}

      {/* Encabezado del perfil */}
      <section className="glass glass-solid overflow-hidden rounded-2xl">
        {/* Portada: si no subió ninguna, un degradé del color de su lado. */}
        <div className="relative h-32 sm:h-44">
          {pro.coverUrl ? (
            <img src={fotoChica(pro.coverUrl, 1080)} alt="" className="size-full object-cover" />
          ) : (
            <div className="size-full bg-gradient-to-br from-emerald-600 via-emerald-500 to-teal-600" />
          )}
        </div>

        <div className="p-4 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {/* La foto pisa la portada; el nombre no, que arriba está la imagen. */}
            <div className="flex items-end gap-4">
              <span className="-mt-16 inline-flex rounded-full ring-4 ring-white/90 sm:-mt-20">
                <Avatar name={pro.name} color={pro.avatarColor} src={pro.avatarUrl} size={88} />
              </span>
              <div className="min-w-0 flex-1 pb-1 sm:hidden">
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold text-slate-900">{pro.businessName || pro.name}</h1>
                  {pro.verified && <VerifiedBadge />}
                </div>
                {pro.matriculado && <MatriculadoBadge detalle={rubrosMatricula(pro.credentials)} className="mt-1" />}
                {pro.urgencias24 && <UrgenciasBadge className="mt-1" />}
                <p className="text-sm text-slate-500">
                  {pro.headline} · {pro.category.icon} {pro.category.name}
                </p>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="hidden items-center gap-2 sm:flex">
                <h1 className="text-2xl font-bold text-slate-900">{pro.businessName || pro.name}</h1>
                {pro.verified && <VerifiedBadge className="[&>svg]:h-6 [&>svg]:w-6" />}
                {pro.matriculado && <MatriculadoBadge detalle={rubrosMatricula(pro.credentials)} />}
                {pro.urgencias24 && <UrgenciasBadge />}
              </div>
              <p className="hidden text-slate-500 sm:block">
                {pro.headline} · {pro.category.icon} {pro.category.name} · {pro.providerType === "profesional" ? "Profesional" : "Oficio"}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500 sm:mt-1">
                <Rating value={pro.rating} count={pro.reviewsCount} />
                <span className="flex items-center gap-1">
                  <MapPinIcon width={15} height={15} className="text-slate-400" />
                  {pro.zone}
                </span>
                <span>En ServiRed desde {formatMonthYear(pro.createdAt)}</span>
                {pro.yearsExperience > 0 && (
                  <span title={`${rotuloAnios(pro.providerType)} declarados por la persona. ServiRed no los verifica.`}>
                    {aniosDeExperiencia(pro.yearsExperience, pro.providerType)}
                  </span>
                )}
              </div>
            </div>
            {/* Compartir: el perfil es la carta de presentación, así que el
                botón va arriba, al lado del nombre. */}
            <div className="flex shrink-0 flex-wrap gap-2">
              {whatsapp && (
                <a href={`/profesionales/${pro.id}/whatsapp`} rel="nofollow" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#1ebe5b]">
                  <WhatsAppIcon width={18} height={18} aria-hidden="true" />
                  <span>WhatsApp <span className="font-medium">· {whatsapp}</span></span>
                </a>
              )}
              <CompartirPerfil
                ruta={`/profesionales/${pro.id}`}
                titulo={pro.businessName || pro.name}
                texto={`${pro.headline} · ${pro.category.name} en ${pro.zone} — mirá su perfil en ServiRed`}
              />
            </div>
          </div>
          {pro.bio && (
            <p className="mt-4 border-t border-white/60 pt-4 text-sm text-slate-600 sm:text-base">
              {pro.bio}
            </p>
          )}
          {video && (
            <div className="mt-4 border-t border-white/60 pt-4">
              <h2 className="mb-2 text-sm font-semibold text-slate-700">Video de presentación</h2>
              <video src={video} controls preload="metadata" playsInline className="max-h-[70vh] w-full rounded-xl bg-black" />
            </div>
          )}
          {pro.latitude != null && pro.longitude != null && <div className="mt-4"><MapView className="h-64" points={[{ id: pro.id, type: "profesional", title: pro.businessName || pro.name, oficio: pro.headline, subtitle: `Zona de trabajo · ${pro.zone}`, latitude: pro.latitude, longitude: pro.longitude, radioM: RADIO_ZONA_M }]} /><p className="mt-1.5 text-xs text-slate-500">Zona donde trabaja, unas 3 cuadras a la redonda.</p></div>}
        </div>
      </section>

      <section className="glass glass-solid grid gap-3 rounded-2xl p-4 sm:grid-cols-3 sm:p-5" aria-label="Resumen del perfil">
        <div className="rounded-xl bg-amber-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-amber-700">Calificaciones y opiniones</p><div className="mt-1 flex items-end gap-2"><strong className="text-3xl text-slate-900">{pro.rating.toFixed(1)}</strong><Rating value={pro.rating} count={pro.reviewsCount} /></div></div>
        <div className="rounded-xl bg-emerald-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Hechos en ServiRed</p><strong className="mt-1 block text-3xl text-slate-900">{pro.bookings.length}</strong></div>
        <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Muestra</p><strong className="mt-1 block text-2xl text-slate-800">{pro.workSamples.length}</strong></div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {/* Servicios */}
          <section className="glass glass-solid rounded-2xl p-4 sm:p-6">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Servicios</h2>
            <ul className="divide-y divide-white/60">
              {pro.services.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="font-medium text-slate-900">{s.title}</p>
                    <p className="text-sm text-slate-500">{s.description}</p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-pro-dark">Presupuesto a convenir</p>
                </li>
              ))}
            </ul>
          </section>

          {/* Historial público de trabajos: conecta cliente, profesional y la calificación que dejó el cliente. */}
          {pro.bookings.length > 0 && (
            <section className="glass glass-solid rounded-2xl p-4 sm:p-6">
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold tracking-[0.16em] text-pro uppercase">Experiencia comprobable</p>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">Trabajos realizados</h2>
                </div>
                <span className="rounded-full bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-pro-dark ring-1 ring-emerald-400/25 ring-inset backdrop-blur-sm">
                  {pro.bookings.length} terminado{pro.bookings.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {pro.bookings.map((booking) => {
                  const opinion = booking.reviews[0] ?? null;
                  const estrellas = opinion?.rating ?? null;
                  return (
                    <article key={booking.id} className="glass glass-thin rounded-2xl border-emerald-300/35 bg-emerald-400/8 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-900">
                            {booking.service?.title ?? "Servicio personalizado"}
                          </h3>
                          <p className="mt-1 text-sm leading-5 text-slate-600">
                            {booking.workSummary ?? booking.service?.description ?? "Trabajo coordinado por ServiRed."}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[10px] font-semibold tracking-wide text-slate-400 uppercase">Calificación</p>
                          {estrellas != null ? (
                            <div className="mt-0.5 flex items-center justify-end gap-0.5 text-amber-400" role="img" aria-label={`${estrellas} de 5 estrellas`}>
                              {Array.from({ length: 5 }).map((_, i) => (
                                <StarIcon key={i} width={15} height={15} filled={i < estrellas} className={i < estrellas ? "" : "text-slate-200"} />
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400">Sin calificar</p>
                          )}
                        </div>
                      </div>
                      {/* La opinión de quien contrató va con el trabajo: qué se hizo, el comentario y la foto juntos. */}
                      {opinion && (opinion.comment || opinion.imageUrl) && (
                        <div className="mt-3 rounded-xl bg-white/70 p-3">
                          {opinion.comment && <p className="text-sm leading-5 text-slate-700">“{opinion.comment}”</p>}
                          {opinion.imageUrl && (
                            <a href={opinion.imageUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block">
                              <img src={fotoChica(opinion.imageUrl, 640)} decoding="async" alt={`Foto del trabajo que subió ${booking.user.name ?? booking.clientName}`} loading="lazy" className="max-h-56 w-full rounded-lg object-cover" />
                            </a>
                          )}
                          <p className="mt-1.5 text-[11px] text-slate-400">{formatDate(opinion.createdAt)}</p>
                        </div>
                      )}
                      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-emerald-100 pt-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <Avatar name={booking.user.name ?? booking.clientName} color={booking.user.avatarColor} size={22} />
                          Contrató {booking.user.name ?? booking.clientName}
                        </span>
                        <span>·</span>
                        <span>Realizó {pro.name}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Trabajos particulares: los sube el propio profesional, de trabajos
              hechos fuera de ServiRed. Van en su propia sección y con el aviso a
              la vista: no hubo contratación. Sin ninguna marca de calificación. */}
          {pro.workSamples.length > 0 && (
            <section className="glass glass-solid rounded-2xl p-4 sm:p-6">
              <div className="mb-4">
                <p className="text-xs font-semibold tracking-[0.16em] text-slate-400 uppercase">
                  Muestra del profesional
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">Muestra</h2>
              </div>
              <p className="mb-4 text-sm text-slate-500">Trabajos seleccionados por {pro.name} para mostrar su experiencia.</p>
              <MuestraTrabajos
                muestras={pro.workSamples.map((m) => ({ id: m.id, title: m.title, description: m.description, address: m.address, images: m.images.map((img) => ({ id: img.id, url: img.url })) }))}
                puedeDenunciar={puedeDenunciar}
                volverA={`/profesionales/${pro.id}`}
              />
            </section>
          )}

        </div>

        {/* Contratación (desktop: tarjeta fija al costado) */}
        <aside className="hidden lg:block">
          <div className="sticky top-20">
            <ContratarBox
              professionalId={pro.id}
              services={pro.services.map((s) => ({
                id: s.id,
                title: s.title,
                priceFrom: s.priceFrom,
              }))}
            />
          </div>
        </aside>
      </div>

      {/* Contratación (móvil: barra fija + bottom sheet) */}
      <ContratarSheet
        professionalId={pro.id}
        proName={pro.name}
        services={pro.services.map((s) => ({
          id: s.id,
          title: s.title,
          priceFrom: s.priceFrom,
        }))}
      />
    </div>
  );
}

/** Por qué el perfil todavía no es público, en palabras del profesional. */
function motivoNoVisible(pro: { profileStatus: string; user: { accountStatus: string; perfilOculto: boolean } | null }) {
  if (pro.profileStatus === "pending") return "Tu perfil está en revisión: aparece en ServiRed cuando administración lo aprueba.";
  if (pro.profileStatus === "changes_requested") return "Administración te pidió cambios en la verificación; entrá a Ofrezco para verlos.";
  if (pro.profileStatus === "rejected") return "Tu verificación fue rechazada, así que el perfil no se publica.";
  if (pro.user?.perfilOculto) return "Administración ocultó tu perfil; escribinos por soporte si creés que es un error.";
  return "Tu cuenta todavía no está habilitada.";
}

/** Los rubros de las matrículas aprobadas, sin repetir: "Plomería, Gas". */
function rubrosMatricula(credenciales: { category: { name: string } | null }[]) {
  const nombres = [...new Set(credenciales.map((c) => c.category?.name).filter((n): n is string => Boolean(n)))];
  return nombres.length ? nombres.join(", ") : undefined;
}
