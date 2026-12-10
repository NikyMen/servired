import { NextResponse } from "next/server";
import { interactionAccess } from "@/lib/auth";
import { cancelarSuscripcion } from "@/lib/suscripciones";

export async function POST() {
  const access = await interactionAccess();
  if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
  if (!access.user.professionalId) return NextResponse.json({ error: "No tenés un plan pago." }, { status: 403 });
  const result = await cancelarSuscripcion(access.user.professionalId);
  if ("error" in result) return NextResponse.json(result, { status: 400 });
  return NextResponse.json(result);
}
