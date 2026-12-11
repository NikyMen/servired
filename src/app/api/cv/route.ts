import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, pendienteDeAlta } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizarCv, primerPasoIncompleto } from "@/lib/curriculum";

async function cuenta() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "Entrá para armar tu CV." }, { status: 401 }) };
  const pendiente = pendienteDeAlta(user);
  if (pendiente) return { error: NextResponse.json({ error: pendiente }, { status: 403 }) };
  return { user };
}

/** Id de una pantalla de CvForm («nacimiento», «cursosPregunta»…). */
const PANTALLA = /^[a-zA-Z]{1,40}$/;

async function leerCuerpo(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { datos?: unknown; pantalla?: unknown } | null;
  if (!body) return null;
  const pantalla = typeof body.pantalla === "string" && PANTALLA.test(body.pantalla) ? body.pantalla : null;
  return { datos: normalizarCv(body.datos), pantalla };
}

/**
 * GET /api/cv: cuándo se guardó por última vez. El formulario lo mira al
 * abrir: si el celular le mostró una copia vieja de la página (volver atrás
 * reusa la que tenía en memoria), recarga para no pisar lo que ya avanzó.
 */
export async function GET() {
  const { user, error } = await cuenta();
  if (error) return error;
  const fila = await prisma.curriculum.findUnique({ where: { userId: user.id }, select: { updatedAt: true } });
  return NextResponse.json({ actualizado: fila?.updatedAt.toISOString() ?? null }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * PUT /api/cv: guarda el borrador a medida que avanza, con la pantalla donde
 * está, para retomar ahí si sale y vuelve. No valida: un paso a medias
 * también se guarda, así un corte de luz no hace perder lo escrito.
 */
export async function PUT(req: NextRequest) {
  const { user, error } = await cuenta();
  if (error) return error;
  const cuerpo = await leerCuerpo(req);
  if (!cuerpo) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  const { datos, pantalla } = cuerpo;
  datos.email = user.email;
  const json = JSON.stringify(datos);
  const cambios = { datos: json, ...(pantalla ? { pantalla } : {}) };
  await prisma.curriculum.upsert({ where: { userId: user.id }, create: { userId: user.id, ...cambios }, update: cambios });
  return NextResponse.json({ ok: true });
}

/**
 * POST /api/cv: «Finalizar». Valida todo el CV y, si está completo, deja a la
 * persona en la lista de «Aceptan dependencia» de administración.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await cuenta();
  if (error) return error;
  const cuerpo = await leerCuerpo(req);
  if (!cuerpo) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  const { datos } = cuerpo;
  datos.email = user.email;
  const falta = primerPasoIncompleto(datos);
  if (falta) return NextResponse.json({ error: falta.error, paso: falta.indice + 1 }, { status: 422 });
  const json = JSON.stringify(datos);
  const ahora = new Date();
  const ya = await prisma.user.findUnique({ where: { id: user.id }, select: { ofertasDependencia: true } });
  await prisma.$transaction([
    prisma.curriculum.upsert({ where: { userId: user.id }, create: { userId: user.id, datos: json, completedAt: ahora }, update: { datos: json, completedAt: ahora } }),
    // Armar el CV es pedir ofertas: entra a la lista (con la fecha de cuando se anotó, si ya estaba).
    ...(ya?.ofertasDependencia ? [] : [prisma.user.update({ where: { id: user.id }, data: { ofertasDependencia: true, ofertasDependenciaAt: ahora } })]),
  ]);
  return NextResponse.json({ ok: true });
}
