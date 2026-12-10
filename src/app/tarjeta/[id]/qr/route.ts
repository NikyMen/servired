import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { tieneBeneficio } from "@/lib/beneficios";
import { qrDePerfil } from "@/lib/tarjeta";

export const dynamic = "force-dynamic";

/** El QR del perfil para descargar e imprimir (planes pagos). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pro = await prisma.professional.findFirst({ where: { id, profileStatus: "approved" }, select: { id: true, nivelPlan: true, planHasta: true } });
  if (!pro || !tieneBeneficio(pro, "tarjeta")) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(await qrDePerfil(pro.id), {
    headers: { "Content-Type": "image/svg+xml", "Content-Disposition": `attachment; filename="servired-qr.svg"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
  });
}
