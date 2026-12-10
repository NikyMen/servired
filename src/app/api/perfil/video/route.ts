import { NextRequest, NextResponse } from "next/server";
import { interactionAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tieneBeneficio } from "@/lib/beneficios";
import { UploadError, removeUpload, saveVideo } from "@/lib/uploads";

export const runtime = "nodejs";

async function perfilConVideo() {
  const access = await interactionAccess();
  if ("error" in access) return { error: NextResponse.json({ error: access.error }, { status: access.status }) };
  if (!access.user.professionalId) return { error: NextResponse.json({ error: "Necesitás un perfil de Ofrezco." }, { status: 403 }) };
  const pro = await prisma.professional.findUnique({ where: { id: access.user.professionalId }, select: { id: true, videoUrl: true, nivelPlan: true, planHasta: true } });
  if (!pro) return { error: NextResponse.json({ error: "No encontramos tu perfil." }, { status: 404 }) };
  return { pro };
}

/** Sube (o reemplaza) el video de presentación. Es de Premium Plus. */
export async function POST(req: NextRequest) {
  const { pro, error } = await perfilConVideo();
  if (error) return error;
  if (!tieneBeneficio(pro, "video")) return NextResponse.json({ error: "El video de presentación es del plan Premium Plus." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Falta el video." }, { status: 422 });
  try {
    const saved = await saveVideo(file);
    await prisma.professional.update({ where: { id: pro.id }, data: { videoUrl: saved.url } });
    await removeUpload(pro.videoUrl);
    return NextResponse.json({ url: saved.url }, { status: 201 });
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

/** Lo saca. Se puede aunque ya no tenga el plan. */
export async function DELETE() {
  const { pro, error } = await perfilConVideo();
  if (error) return error;
  await prisma.professional.update({ where: { id: pro.id }, data: { videoUrl: null } });
  await removeUpload(pro.videoUrl);
  return NextResponse.json({ ok: true });
}
