import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { tieneBeneficio } from "@/lib/beneficios";
import { qrDePerfil } from "@/lib/tarjeta";
import { Avatar, VerifiedBadge } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { ImprimirBoton } from "@/components/ImprimirBoton";
import { CompartirPerfil } from "@/components/CompartirPerfil";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Tarjeta digital", robots: { index: false, follow: false } };

/**
 * Tarjeta digital del profesional (planes pagos): sus datos, el WhatsApp y un
 * QR a su perfil. Se comparte como link o se imprime.
 */
export default async function TarjetaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [pro, viewer] = await Promise.all([
    prisma.professional.findFirst({
      where: { id, profileStatus: "approved", OR: [{ userId: null }, { user: { accountStatus: "approved", perfilOculto: false } }] },
      include: { category: true },
    }),
    getSessionUser(),
  ]);
  if (!pro) notFound();
  const esDueño = viewer?.professionalId === pro.id;
  if (!tieneBeneficio(pro, "tarjeta")) {
    if (!esDueño) notFound();
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-slate-900">La tarjeta digital es de los planes pagos</h1>
        <p className="mt-2 text-sm text-slate-600">Con Premium tenés tu tarjeta con QR para compartir e imprimir.</p>
        <Link href="/planes" className="glass-btn mt-6 inline-flex min-h-11 items-center px-5 text-sm">Ver los planes</Link>
      </main>
    );
  }

  const qr = await qrDePerfil(pro.id);
  const nombre = pro.businessName || pro.name;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 px-4 py-10 print:min-h-0 print:py-0">
      <article className="w-full overflow-hidden rounded-3xl bg-white shadow-xl ring-1 ring-slate-200 print:shadow-none">
        <div className="h-24" style={{ background: `linear-gradient(135deg, ${pro.avatarColor}, #0f172a)` }} />
        <div className="-mt-12 flex flex-col items-center px-6 pb-6 text-center">
          <span className="inline-flex rounded-full ring-4 ring-white"><Avatar name={pro.name} color={pro.avatarColor} src={pro.avatarUrl} size={96} /></span>
          <div className="mt-3 flex items-center gap-1.5">
            <h1 className="text-2xl font-bold text-slate-900">{nombre}</h1>
            {pro.verified && <VerifiedBadge />}
          </div>
          {pro.businessName && <p className="text-sm text-slate-600">{pro.name}</p>}
          <p className="mt-1 font-semibold" style={{ color: pro.avatarColor }}>{pro.headline}</p>
          <p className="text-sm text-slate-500">{pro.category.icon} {pro.category.name} · {pro.zone}</p>
          {pro.phone && (
            <a href={`/profesionales/${pro.id}/whatsapp`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#25D366] px-5 text-sm font-bold text-white print:bg-transparent print:text-slate-900">
              WhatsApp · {pro.phone}
            </a>
          )}
          <div className="mt-5 w-44 [&>svg]:h-auto [&>svg]:w-full" aria-label="Código QR al perfil en ServiRed" role="img" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-2 text-xs text-slate-500">Escaneá para ver mi perfil, mis trabajos y mis reseñas</p>
          <div className="mt-4"><Logo accent="pro" height={24} /></div>
        </div>
      </article>

      <div className="flex flex-wrap justify-center gap-3 print:hidden">
        <CompartirPerfil ruta={`/tarjeta/${pro.id}`} titulo={nombre} texto={`${pro.headline} · ${pro.category.name} en ${pro.zone}`} />
        <ImprimirBoton />
        {esDueño && <a href={`/tarjeta/${pro.id}/qr`} className="glass-btn glass-btn-ghost inline-flex min-h-11 items-center px-4 text-sm">Descargar QR</a>}
        <Link href={`/profesionales/${pro.id}`} className="glass-btn glass-btn-ghost inline-flex min-h-11 items-center px-4 text-sm">Ver perfil</Link>
      </div>
    </main>
  );
}
