import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tieneBeneficio } from "@/lib/beneficios";
import { saludoPerfil, waLink } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/**
 * «Escribir por WhatsApp» del perfil (planes pagos). Pasa por acá y no va
 * directo a wa.me para contar el contacto en las métricas del profesional.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pro = await prisma.professional.findFirst({
    where: { id, profileStatus: "approved", OR: [{ userId: null }, { user: { accountStatus: "approved", perfilOculto: false } }] },
    select: { id: true, name: true, phone: true, nivelPlan: true, planHasta: true },
  });
  if (!pro?.phone || pro.phone.replace(/\D/g, "").length < 8 || !tieneBeneficio(pro, "whatsapp")) {
    return NextResponse.redirect(new URL(`/profesionales/${id}`, req.url));
  }
  await prisma.contactoWhatsapp.create({ data: { professionalId: pro.id } });
  return NextResponse.redirect(waLink(pro.phone, saludoPerfil(pro.name.split(" ")[0])));
}
