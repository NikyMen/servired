import { NextRequest, NextResponse } from "next/server";
import { interactionAccess } from "@/lib/auth";
import { crearSuscripcion } from "@/lib/suscripciones";

/** Arranca la suscripción a un plan pago y devuelve el link de Mercado Pago. */
export async function POST(req: NextRequest) {
  const access = await interactionAccess();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  if (!access.user.professionalId || access.user.professionalStatus !== "approved") return NextResponse.json({ error: "Los planes son para perfiles de Ofrezco aprobados." }, { status: 403 });
  const body = await req.json().catch(() => null) as { planId?: unknown; email?: unknown } | null;
  const planId = typeof body?.planId === "string" ? body.planId : "";
  const email = typeof body?.email === "string" ? body.email : "";
  const result = await crearSuscripcion(access.user.professionalId, planId, email);
  if ("error" in result) return NextResponse.json(result, { status: 400 });
  return NextResponse.json(result);
}
