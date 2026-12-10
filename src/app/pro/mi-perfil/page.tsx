import { redirect } from "next/navigation";
import { PerfilForm } from "@/components/PerfilForm";
import { getSessionUser } from "@/lib/auth";
import { AvisosCorreo } from "@/components/AvisosCorreo";
import { Matriculas } from "@/components/pro/Matriculas";
import { listarCredenciales } from "@/lib/matriculas";
import { preferenciasAvisos } from "@/lib/avisos-correo";
import { prisma } from "@/lib/prisma";
import { TrabajosParticulares } from "@/components/pro/TrabajosParticulares";
import { ACTIVE_JOB_STATUSES } from "@/lib/workflow";
import { BajaCuentaAviso } from "@/components/BajaCuentaAviso";
import { MercadoPagoCard } from "@/components/pro/MercadoPagoCard";
import { comisionPorcentaje, estadoMercadoPago } from "@/lib/mercadopago";
import { TransferenciaCard } from "@/components/pro/TransferenciaCard";
import { datosTransferencia } from "@/lib/payments";
import { MiCvCard } from "@/components/MiCvCard";
import { estadoCv } from "@/lib/curriculum-server";
import { formatDate } from "@/lib/format";
import { capital } from "@/lib/ubicacion";
import { MiPlanCard, type MiPlan } from "@/components/pro/MiPlanCard";
import { HerramientasPlan } from "@/components/pro/HerramientasPlan";
import { nivelActivo } from "@/lib/beneficios";
import { metricasPerfil } from "@/lib/metricas-perfil";
import { planVigente, sincronizarPreapproval, suscripcionEnCurso, suscripcionesConfiguradas } from "@/lib/suscripciones";

/** Lo que muestra «Mi plan». Si vuelve de Mercado Pago, primero se trae el estado. */
async function miPlan(professionalId: string, vueltaDe?: string): Promise<MiPlan | null> {
  let esperando = false;
  if (vueltaDe) {
    const fila = await prisma.suscripcion.findFirst({ where: { id: vueltaDe, professionalId } });
    if (fila?.mpPreapprovalId && fila.status === "pendiente") {
      const sincronizada = await sincronizarPreapproval(fila.mpPreapprovalId).catch(() => null);
      esperando = (sincronizada?.status ?? "pendiente") === "pendiente";
    }
  }
  const [vigente, cobrando] = await Promise.all([planVigente(professionalId), suscripcionEnCurso(professionalId)]);
  if (!suscripcionesConfiguradas() && !vigente && !cobrando) return null;
  return {
    vigente: vigente && { planName: vigente.planName, paidUntil: vigente.paidUntil.toISOString(), amount: vigente.amount },
    cobrando: cobrando && { status: cobrando.status },
    esperando,
  };
}

export default async function MiPerfilProfesionalPage({ searchParams }: { searchParams: Promise<{ mp?: string; suscripcion?: string }> }) {
  const { mp, suscripcion } = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect("/entrar?next=/pro/mi-perfil");
  if (!user.canInteract) redirect("/onboarding");
  if (!user.professionalId) redirect("/pro");
  if (user.professionalStatus !== "approved") redirect("/pro");
  const pro = await prisma.professional.findUniqueOrThrow({ where: { id: user.professionalId }, include: { categoryLinks: true } });
  const [categories, workSamples, activeJobs, credenciales, mpEstado, cuenta, localidad, plan] = await Promise.all([
    prisma.category.findMany({ where: { approvalStatus: "approved", kind: pro.providerType, parentId: { not: null } }, orderBy: [{ parentId: "asc" }, { name: "asc" }], select: { id: true, name: true, icon: true, parentId: true, parent: { select: { name: true } } } }),
    prisma.workSample.findMany({ where: { professionalId: user.professionalId }, orderBy: { createdAt: "desc" }, include: { images: { orderBy: { position: "asc" } } } }),
    prisma.booking.count({ where: { professionalId: user.professionalId, status: { in: ACTIVE_JOB_STATUSES } } }),
    listarCredenciales(user.professionalId),
    estadoMercadoPago(user.professionalId),
    estadoCv(user.id),
    // Donde arranca el mapa de la zona si todavía no marcó una.
    user.localityId ? prisma.locality.findUnique({ where: { id: user.localityId }, select: { latitude: true, longitude: true } }).then((l) => l ?? capital()) : capital(),
    miPlan(user.professionalId, typeof suscripcion === "string" ? suscripcion : undefined),
  ]);
  // Después de miPlan: si volvió de Mercado Pago, el nivel ya quedó actualizado.
  const plano = await prisma.professional.findUniqueOrThrow({ where: { id: user.professionalId }, select: { nivelPlan: true, planHasta: true } });
  const nivel = nivelActivo(plano);
  const metricas = nivel >= 2 ? await metricasPerfil(user.professionalId) : null;
  // El rubro de una matrícula sale de los rubros del propio perfil.
  const rubros = categories.filter((c) => pro.categoryLinks.some((l) => l.categoryId === c.id)).map((c) => ({ id: c.id, name: c.name }));
  return <div className="mx-auto max-w-3xl space-y-6"><div><h1 className="text-2xl font-bold text-slate-900">Mi perfil</h1><p className="text-sm text-slate-500">Perfil de tipo {pro.providerType}. Cambiar el tipo o la identidad requiere una nueva verificación.</p>{activeJobs === 0 ? <a href="/pro?editarKyc=1" className="mt-2 inline-block text-sm font-semibold text-pro-dark hover:underline">Solicitar cambio de tipo o datos de identidad</a> : <p className="mt-2 text-xs text-amber-700">Terminá tus trabajos activos antes de solicitar ese cambio.</p>}</div>{plan && <MiPlanCard plan={plan} />}{nivel >= 1 && <HerramientasPlan proId={pro.id} nivel={nivel} telefono={pro.phone} videoUrl={pro.videoUrl} metricas={metricas} />}<div id="cobros" className="scroll-mt-24 space-y-4"><MercadoPagoCard estado={mpEstado} aviso={mp} comision={comisionPorcentaje()} /><TransferenciaCard guardado={datosTransferencia(pro)} handleViejo={pro.paymentHandle} nombreLegal={pro.name} /></div><PerfilForm categories={categories} centroZona={{ lat: localidad.latitude, lng: localidad.longitude }} perfil={{ name: pro.name, avatarUrl: pro.avatarUrl, businessName: pro.businessName, headline: pro.headline, bio: pro.bio, address: pro.address, zone: pro.zone, categoryId: pro.categoryId, categoryIds: pro.categoryLinks.map((link) => link.categoryId).filter((id) => categories.some((c) => c.id === id)), latitude: pro.latitude, longitude: pro.longitude, providerType: pro.providerType === "profesional" ? "profesional" : "oficio", phone: pro.phone, yearsExperience: pro.yearsExperience, urgencias24: pro.urgencias24 }} /><TrabajosParticulares fotos={workSamples} /><Matriculas items={credenciales.map(({ createdAt: _creada, mimeType: _tipo, ...item }) => item)} rubros={rubros} /><MiCvCard {...cuenta} actualizado={cuenta.actualizado ? formatDate(cuenta.actualizado) : null} esPro /><AvisosCorreo inicial={await preferenciasAvisos(user.id)} /><BajaCuentaAviso /></div>;
}
