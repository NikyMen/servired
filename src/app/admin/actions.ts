"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { FRENO_ADMIN_IP, frenoLogin, ipCliente, mensajeFrenado } from "@/lib/intentos";
import {
  createAdminSession,
  createRrhhSession,
  destroyAdminSession,
  isAdminConfigured,
} from "@/lib/admin";
import { hashPassword, verifyPassword } from "@/lib/password";
import { getConfiguracion, guardarConfiguracion, type Configuracion } from "@/lib/configuracion";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { saveUpload } from "@/lib/uploads";
import { slugify } from "@/lib/format";
import { CATEGORY_KIND } from "@/lib/categorias";
import { removeUpload } from "@/lib/uploads";
import { notificar } from "@/lib/notificaciones";
import { guardarSoporte } from "@/lib/soporte";
import { guardarTextoLegal } from "@/lib/site-text";
import { revisarCredencial, type DecisionCredencial } from "@/lib/matriculas";
import { ENCUADRE_NEUTRO, esSlotDePlaca } from "@/lib/publicidad";
import { cambiarLocalidadActiva, crearLocalidad, moverLocalidad } from "@/lib/localidades";
import { guardarOrdenPerfiles, moverPerfil, type MovimientoPerfil } from "@/lib/orden-perfiles";
import type { OrdenPerfilesInput } from "@/lib/orden-perfiles-utils";
import { deleteAccount } from "@/lib/baja-cuenta";
import { guardarPlanes, restaurarPlanes } from "@/lib/planes";
import type { PlanesConfig } from "@/lib/planes-config";
import { enLineaAhora, type EnLinea } from "@/lib/estadisticas";

export type AdminAuthState = { error?: string } | undefined;

export async function loginAdminAction(
  _previous: AdminAuthState,
  formData: FormData,
): Promise<AdminAuthState> {
  if (!isAdminConfigured()) {
    return { error: "Configurá ADMIN_EMAIL, ADMIN_PASSWORD y ADMIN_SESSION_SECRET en .env.local." };
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const configuredEmail = process.env.ADMIN_EMAIL!.trim().toLowerCase();

  // /admin ve DNI y CUIL: 5 fallos por IP cada 15 minutos y a esperar.
  const clave = `admin:ip:${ipCliente(await headers())}`;
  const espera = frenoLogin.frenado(clave, FRENO_ADMIN_IP);
  if (espera) return { error: mensajeFrenado(espera) };

  if (email === configuredEmail && password === process.env.ADMIN_PASSWORD) {
    frenoLogin.limpiar(clave);
    await createAdminSession();
    redirect("/admin");
  }

  // Recursos Humanos entra por la misma pantalla con su cuenta, y cae directo
  // en lo único que puede ver.
  const rrhh = email && email !== configuredEmail ? await prisma.usuarioRrhh.findUnique({ where: { email } }) : null;
  if (rrhh && (await verifyPassword(password, rrhh.passwordHash))) {
    frenoLogin.limpiar(clave);
    await prisma.usuarioRrhh.update({ where: { id: rrhh.id }, data: { lastLoginAt: new Date() } });
    await createRrhhSession(rrhh.id);
    redirect("/admin?tab=empleo");
  }

  frenoLogin.fallo(clave, FRENO_ADMIN_IP);
  return { error: "Email o contraseña incorrectos." };
}

export type UsuarioRrhhState = { ok?: string; error?: string } | undefined;

/** Alta de una cuenta de Recursos Humanos, desde «Aceptan dependencia». */
export async function crearUsuarioRrhhAction(_prev: UsuarioRrhhState, formData: FormData): Promise<UsuarioRrhhState> {
  await requireAdmin();
  const name = text(formData, "name").slice(0, 80);
  const email = text(formData, "email").toLowerCase().slice(0, 120);
  const password = String(formData.get("password") ?? "");
  if (name.length < 2) return { error: "Escribí el nombre de la persona o del área." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Revisá el email." };
  if (email === (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase()) return { error: "Ese email ya es el de administración." };
  if (password.length < 10) return { error: "La contraseña tiene que tener al menos 10 caracteres." };
  if (await prisma.usuarioRrhh.findUnique({ where: { email } })) return { error: "Ya hay una cuenta de RRHH con ese email." };
  await prisma.usuarioRrhh.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  revalidatePath("/admin");
  return { ok: `Listo: ${name} entra por /admin/entrar con ${email} y la contraseña que cargaste.` };
}

/** Baja de una cuenta de RRHH: su sesión deja de valer en el próximo pedido. */
export async function eliminarUsuarioRrhhAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  if (id) await prisma.usuarioRrhh.deleteMany({ where: { id } });
  revalidatePath("/admin");
}

/**
 * Guarda un texto legal. Una fila por clave, con upsert, igual que las placas
 * de publicidad: la página lo lee por esa clave y cae al texto por defecto si
 * todavía no existe.
 */
export async function saveSiteTextAction(formData: FormData) {
  await requireAdmin();
  const slug = text(formData, "slug");
  const title = text(formData, "title").slice(0, 160);
  const body = String(formData.get("body") ?? "").trim().slice(0, 40000);
  if (!slug || !title || body.length < 20) return;
  // Versión nueva solo si se tildó: todas las cuentas vuelven a aceptar.
  await guardarTextoLegal({ slug, title, body, nuevaVersion: formData.get("nuevaVersion") === "on" });
  revalidatePath("/admin");
  revalidatePath(`/${slug}`);
  // La pantalla de aceptación está en los layouts de todo el sitio.
  revalidatePath("/", "layout");
}

export type ReportDecision = "dismiss" | "remove" | "ban";

/**
 * Resuelve una denuncia. La decisión viene bindeada como primer argumento:
 * un `<button name value>` dentro del form anda en desarrollo pero no en el
 * build de producción con React 19 (mismo caso que la revisión de KYC).
 */
export async function resolveReportAction(decision: ReportDecision, formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  const resolution = text(formData, "resolution").slice(0, 500);
  if (!id) return;

  const report = await prisma.report.findUnique({ where: { id }, select: { id: true, status: true, targetType: true, targetId: true, reporterId: true, accusedId: true } });
  if (!report || report.status !== "pending") return;

  if (decision === "remove" || decision === "ban") {
    if (report.targetType === "work_sample_image") {
      const image = await prisma.workSampleImage.findUnique({ where: { id: report.targetId }, select: { url: true, sampleId: true } });
      if (image) {
        await prisma.workSampleImage.delete({ where: { id: report.targetId } });
        await removeUpload(image.url);
        // Una muestra sin imágenes no es una muestra de nada.
        const quedan = await prisma.workSampleImage.count({ where: { sampleId: image.sampleId } });
        if (quedan === 0) await prisma.workSample.delete({ where: { id: image.sampleId } }).catch(() => {});
      }
    } else if (report.targetType === "work_photo") {
      // En un chat no hay nada que bajar: la decisión es sobre la cuenta.
      const photo = await prisma.workPhoto.findUnique({ where: { id: report.targetId }, select: { url: true } });
      if (photo) {
        await prisma.workPhoto.delete({ where: { id: report.targetId } });
        await removeUpload(photo.url);
      }
    }
  }

  if (decision === "ban") {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: report.accusedId }, data: { accountStatus: "suspended" } });
      // Se le cierran las sesiones abiertas: suspender y dejarla adentro no
      // suspende nada. Para esto sirve tener el token de sesión en la base.
      await tx.session.deleteMany({ where: { userId: report.accusedId } });
      await tx.professional.updateMany({ where: { userId: report.accusedId }, data: { profileStatus: "rejected", verified: false } });
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.report.update({
      where: { id },
      data: { status: decision === "dismiss" ? "dismissed" : "actioned", resolution: resolution || null, resolvedAt: new Date() },
    });
    await notificar(tx, report.reporterId, {
      kind: "denuncia",
      title: "Revisamos tu denuncia",
      body: report.targetType === "conversation"
        ? decision === "dismiss" ? "Miramos la conversación y por ahora no tomamos medidas." : "Tomamos medidas sobre la cuenta que denunciaste. Gracias por avisar."
        : decision === "dismiss" ? "Miramos la imagen y por ahora queda publicada." : "Dimos de baja la imagen que denunciaste. Gracias por avisar.",
      url: "/",
      groupKey: `report:${report.id}`,
    });
  });

  revalidatePath("/admin");
  revalidatePath("/");
}

/** Deshace una suspensión, por si la decisión fue un error. */
export async function unbanUserAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  if (!id) return;
  const user = await prisma.user.findUnique({ where: { id }, select: { emailVerifiedAt: true } });
  if (!user) return;
  await prisma.user.update({ where: { id }, data: { accountStatus: user.emailVerifiedAt ? "approved" : "email_pending" } });
  revalidatePath("/admin");
  revalidatePath("/");
}

/**
 * Oculta o vuelve a mostrar el perfil de Ofrezco o las solicitudes de un
 * usuario. Cada botón es su propio form con campos ocultos (React 19 no manda
 * el name/value del botón a un Server Action).
 */
export async function ocultarUsuarioAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  const que = text(formData, "que");
  if (!id || (que !== "perfil" && que !== "solicitudes")) return;
  const ocultar = text(formData, "ocultar") === "si";
  await prisma.user.update({ where: { id }, data: que === "perfil" ? { perfilOculto: ocultar } : { solicitudesOcultas: ocultar } });
  revalidatePath("/admin");
  revalidatePath("/");
}

export type EliminarUsuarioState = { error?: string } | undefined;

/**
 * Borra una cuenta para siempre desde Usuarios. Pide de nuevo la contraseña de
 * administración: la cookie sola no alcanza para algo que no se deshace. A
 * diferencia de la baja que pide la propia persona, no frena por trabajos en
 * curso ni pagos pendientes: la cascada se lleva todo.
 */
export async function eliminarUsuarioAction(_previous: EliminarUsuarioState, formData: FormData): Promise<EliminarUsuarioState> {
  await requireAdmin();
  const id = text(formData, "id");
  const password = String(formData.get("password") ?? "");
  if (!id) return { error: "Falta la cuenta." };
  if (!password) return { error: "Escribí la contraseña de administración." };

  // Mismo freno que el login de /admin, con su propia clave.
  const clave = `admin-eliminar:ip:${ipCliente(await headers())}`;
  const espera = frenoLogin.frenado(clave, FRENO_ADMIN_IP);
  if (espera) return { error: mensajeFrenado(espera) };
  if (!mismaClave(password, process.env.ADMIN_PASSWORD ?? "")) {
    frenoLogin.fallo(clave, FRENO_ADMIN_IP);
    return { error: "Contraseña incorrecta." };
  }
  frenoLogin.limpiar(clave);

  const result = await deleteAccount(id, { forzar: true });
  if (!result.ok) return { error: result.error };
  console.info(`[admin] cuenta ${id} eliminada por ${process.env.ADMIN_EMAIL || "admin"}`);
  revalidatePath("/admin");
  revalidatePath("/");
  return undefined;
}

/** Compara en tiempo constante: los hashes igualan el largo. */
function mismaClave(a: string, b: string) {
  if (!b) return false;
  const hash = (valor: string) => createHash("sha256").update(valor).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export async function logoutAdminAction() {
  await destroyAdminSession();
  redirect("/admin/entrar");
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

/**
 * Guarda una placa. La imagen llega ya recortada por el panel con la
 * proporción del tipo; con una nueva, el encuadre viejo (acercar, mover,
 * estirar) vuelve a neutro y se borra el archivo anterior. Sin imagen nueva
 * queda lo que había.
 */
export async function saveAdAction(formData: FormData) {
  await requireAdmin();
  const slot = text(formData, "slot");
  const title = text(formData, "title");
  // Solo slots del catálogo: "ayuda" y cualquier otro texto quedan afuera.
  if (!esSlotDePlaca(slot)) return;

  const existing = await prisma.ad.findUnique({ where: { slot } });
  let imageUrl = existing?.imageUrl ?? null;
  const file = formData.get("image");
  const nueva = file instanceof File && file.size > 0;
  if (nueva) imageUrl = (await saveUpload(file, { imagesOnly: true })).url;

  const areaCode = text(formData, "whatsappAreaCode").replace(/\D/g, "");
  const number = text(formData, "whatsappNumber").replace(/\D/g, "");
  const whatsappPhone = areaCode.length === 4 && number.length === 6 ? `${areaCode}${number}` : null;
  const whatsappMessage = text(formData, "whatsappMessage") || null;
  const tipo = text(formData, "tipo") === "profesional" ? "profesional" : "oficio";
  const data = { title, imageUrl, whatsappPhone, whatsappMessage, tipo, enabled: formData.get("enabled") === "on", ...(nueva ? ENCUADRE_NEUTRO : {}) };

  await prisma.ad.upsert({ where: { slot }, create: { slot, ...data }, update: data });
  if (nueva && existing?.imageUrl && existing.imageUrl !== imageUrl) await removeUpload(existing.imageUrl);
  revalidatePath("/");
  revalidatePath("/admin");
}

/** Lo que hace a una placa: todo menos el slot, que es el lugar donde vive. Al moverla, viaja entera. */
const PLACA_VACIA = { title: "", imageUrl: null as string | null, whatsappPhone: null as string | null, whatsappMessage: null as string | null, tipo: "oficio", enabled: true, ...ENCUADRE_NEUTRO };
type ContenidoPlaca = typeof PLACA_VACIA;

function contenidoDePlaca(ad: { title: string; imageUrl: string | null; whatsappPhone: string | null; whatsappMessage: string | null; tipo: string; enabled: boolean; imageScale: number; imageX: number; imageY: number; imageStretchX: number; imageStretchY: number } | null): ContenidoPlaca {
  if (!ad) return { ...PLACA_VACIA };
  return { title: ad.title, imageUrl: ad.imageUrl, whatsappPhone: ad.whatsappPhone, whatsappMessage: ad.whatsappMessage, tipo: ad.tipo, enabled: ad.enabled, imageScale: ad.imageScale, imageX: ad.imageX, imageY: ad.imageY, imageStretchX: ad.imageStretchX, imageStretchY: ad.imageStretchY };
}

/**
 * Cambia de lugar una placa: la de `from` pasa a `to` y la que estaba en `to`
 * vuelve a `from`. Lo que se intercambia es el contenido, no el campo `slot`:
 * `slot` es único, y moverlo obligaría a un paso intermedio que puede chocar.
 * Así el cambio entra en una sola transacción y da igual si alguno de los dos
 * lugares está vacío: el que recibe se crea y el que queda libre se vacía.
 * Los dos slots vienen bindeados al botón porque un `<button name value>` no
 * llega en el build de producción con React 19.
 */
export async function swapAdsAction(from: string, to: string) {
  await requireAdmin();
  if (from === to || !esSlotDePlaca(from) || !esSlotDePlaca(to)) return;
  const [a, b] = await Promise.all([
    prisma.ad.findUnique({ where: { slot: from } }),
    prisma.ad.findUnique({ where: { slot: to } }),
  ]);
  // Dos lugares vacíos: no hay nada que mover.
  if (!a && !b) return;
  const paraFrom = contenidoDePlaca(b);
  const paraTo = contenidoDePlaca(a);
  await prisma.$transaction([
    prisma.ad.upsert({ where: { slot: from }, create: { slot: from, ...paraFrom }, update: paraFrom }),
    prisma.ad.upsert({ where: { slot: to }, create: { slot: to, ...paraTo }, update: paraTo }),
  ]);
  revalidatePath("/");
  revalidatePath("/admin");
}

export type SoporteState = { error?: string; ok?: boolean; values: { phone: string; message: string; enabled: boolean } } | undefined;

/**
 * WhatsApp del botón "Necesito ayuda". A diferencia de las placas, un número
 * mal cargado se avisa y no se guarda. Devuelve lo enviado porque React 19
 * vacía el formulario después de cada acción y el error tiene que dejar lo escrito.
 */
export async function saveSoporteAction(_previous: SoporteState, formData: FormData): Promise<SoporteState> {
  await requireAdmin();
  const values = { phone: text(formData, "phone"), message: text(formData, "message"), enabled: formData.get("enabled") === "on" };
  const result = await guardarSoporte(values);
  if ("error" in result) return { error: result.error, values };
  // El botón está en los layouts de todo el sitio.
  revalidatePath("/", "layout");
  return { ok: true, values };
}

export type ConfiguracionState = { ok?: boolean; values: Configuracion } | undefined;

/** «Configuración»: opciones del sitio que se prenden y se apagan. */
export async function guardarConfiguracionAction(_previous: ConfiguracionState, formData: FormData): Promise<ConfiguracionState> {
  await requireAdmin();
  await guardarConfiguracion({ videoValidacion: formData.get("videoValidacion") === "on" });
  const { updatedAt: _editado, ...values } = await getConfiguracion();
  // El alta de oferente lee la opción al armar la página.
  revalidatePath("/admin");
  revalidatePath("/pro");
  return { ok: true, values };
}

export type LocalidadValues = { name: string; province: string; latitude: string; longitude: string };
export type LocalidadState = { error?: string; ok?: boolean; values: LocalidadValues } | undefined;

/** Alta de una localidad con su punto. Devuelve lo enviado por el mismo motivo que el soporte. */
export async function createLocalityAction(_previous: LocalidadState, formData: FormData): Promise<LocalidadState> {
  await requireAdmin();
  const values = { name: text(formData, "name"), province: text(formData, "province"), latitude: text(formData, "latitude"), longitude: text(formData, "longitude") };
  // Un campo vacío tiene que fallar, y Number("") da 0, que es un número válido.
  const result = await crearLocalidad({ name: values.name, province: values.province, latitude: values.latitude ? Number(values.latitude) : Number.NaN, longitude: values.longitude ? Number(values.longitude) : Number.NaN });
  if ("error" in result) return { error: result.error, values };
  revalidatePath("/admin");
  return { ok: true, values: { name: "", province: values.province, latitude: "", longitude: "" } };
}

export type PuntoState = { error?: string; ok?: boolean } | undefined;

/** Corrige el punto de una localidad (los de la lista base son aproximados). */
export async function moveLocalityAction(_previous: PuntoState, formData: FormData): Promise<PuntoState> {
  await requireAdmin();
  const id = text(formData, "id");
  if (!id) return { error: "Falta la localidad." };
  const result = await moverLocalidad(id, Number(text(formData, "latitude") || Number.NaN), Number(text(formData, "longitude") || Number.NaN));
  if ("error" in result) return { error: result.error };
  revalidatePath("/admin");
  return { ok: true };
}

/** Activar o desactivar. El estado nuevo viaja en un hidden: un solo botón por form, sin name/value. */
export async function toggleLocalityAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  if (!id) return;
  await cambiarLocalidadActiva(id, text(formData, "active") === "1");
  revalidatePath("/admin");
}

const MOVIMIENTOS_PERFIL: MovimientoPerfil[] = ["fijar", "soltar", "subir", "bajar", "primero"];

/** Orden de perfiles en la portada. El movimiento viaja en un hidden: un solo botón por form. */
export async function moverPerfilAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  const movimiento = text(formData, "movimiento") as MovimientoPerfil;
  if (!id || !MOVIMIENTOS_PERFIL.includes(movimiento)) return;
  await moverPerfil(id, movimiento);
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/mapa");
}

export async function guardarOrdenPerfilesAction(input: OrdenPerfilesInput) {
  await requireAdmin();
  try {
    const resultado = await guardarOrdenPerfiles(input);
    if (resultado.ok) {
      revalidatePath("/admin");
      revalidatePath("/");
      revalidatePath("/mapa");
    }
    return resultado;
  } catch {
    return { ok: false, error: "No pudimos guardar el orden. Tus cambios siguen acá; intentá nuevamente." } as const;
  }
}

export async function createCategoryAction(formData: FormData) {
  await requireAdmin();
  const name = text(formData, "name");
  const slug = slugify(text(formData, "slug") || name);
  const parentId = text(formData, "parentId") || null;
  if (!name || !slug) return;
  if (parentId) {
    const parent = await prisma.category.findUnique({ where: { id: parentId }, select: { parentId: true } });
    if (!parent || parent.parentId) return;
  }
  const kind = parentId ? (text(formData, "kind") === "profesional" ? "profesional" : "oficio") : CATEGORY_KIND;
  await prisma.category.create({ data: { name, slug, icon: text(formData, "icon") || "🛠️", parentId, kind } });
  revalidatePath("/");
  revalidatePath("/admin");
}

export async function updateCategoryAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  const current = id ? await prisma.category.findUnique({ where: { id }, select: { parentId: true } }) : null;
  const parentId = formData.has("parentId") ? text(formData, "parentId") || null : current?.parentId || null;
  if (!id || parentId === id) return;
  if (parentId) {
    const parent = await prisma.category.findUnique({ where: { id: parentId }, select: { parentId: true } });
    if (!parent || parent.parentId) return;
  }
  let ancestorId = parentId;
  while (ancestorId) {
    if (ancestorId === id) return;
    const ancestor = await prisma.category.findUnique({ where: { id: ancestorId }, select: { parentId: true } });
    ancestorId = ancestor?.parentId || null;
  }
  await prisma.category.update({
    where: { id },
    data: { name: text(formData, "name"), slug: slugify(text(formData, "slug") || text(formData, "name")), icon: text(formData, "icon") || "🛠️", parentId, kind: parentId ? (text(formData, "kind") === "profesional" ? "profesional" : "oficio") : CATEGORY_KIND },
  });
  revalidatePath("/");
  revalidatePath("/admin");
}

export async function deleteCategoryAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  if (!id) return;
  const used = await prisma.category.findUnique({ where: { id }, select: { _count: { select: { professionals: true, requests: true } } } });
  const children = await prisma.category.count({ where: { parentId: id } });
  if (!used || used._count.professionals || used._count.requests || children) return;
  await prisma.category.delete({ where: { id } });
  revalidatePath("/");
  revalidatePath("/admin");
}

/** Matrícula o certificado. La decisión viene bindeada, como en el KYC. */
export async function reviewCredentialAction(decision: DecisionCredencial, formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  if (!id || (decision !== "approve" && decision !== "reject")) return;
  await revisarCredencial(id, decision, text(formData, "reason"));
  revalidatePath("/admin");
  revalidatePath("/");
}

export type KycDecision = "approve" | "changes" | "reject";

export async function reviewKycAction(action: KycDecision, formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  const reason = text(formData, "reason").slice(0, 1000);
  if (!id || !["approve", "changes", "reject"].includes(action)) return;
  if ((action === "changes" || action === "reject") && reason.length < 5) return;
  const kyc = await prisma.kycCase.findUnique({ where: { id }, include: { user: { include: { professional: { include: { categoryLinks: true } } } } } });
  if (!kyc) return;
  const reviewer = process.env.ADMIN_EMAIL || "admin";
  await prisma.$transaction(async (tx) => {
    if (action === "approve") {
      if (kyc.user.professional) {
        const categoryIds = kyc.user.professional.categoryLinks.map((link) => link.categoryId);
        await tx.category.updateMany({ where: { id: { in: categoryIds }, approvalStatus: "pending", createdByUserId: kyc.userId }, data: { approvalStatus: "approved" } });
        // La fecha es la de la primera aceptación: re-aprobar tras editar el KYC no lo vuelve a subir.
        await tx.professional.update({ where: { id: kyc.user.professional.id }, data: { profileStatus: "approved", verified: true, approvedAt: kyc.user.professional.approvedAt ?? new Date() } });
      }
      await tx.kycCase.update({ where: { id }, data: { status: "approved", reviewReason: null, reviewedBy: reviewer, reviewedAt: new Date() } });
      if (kyc.user.accountStatus !== "suspended") await tx.user.update({ where: { id: kyc.userId }, data: { accountStatus: "approved" } });
    } else {
      const status = action === "changes" ? "changes_requested" : "rejected";
      await tx.kycCase.update({ where: { id }, data: { status, reviewReason: reason, reviewedBy: reviewer, reviewedAt: new Date() } });
      if (kyc.user.professional) await tx.professional.update({ where: { id: kyc.user.professional.id }, data: { profileStatus: status, verified: false } });
    }
    await notificar(tx, kyc.userId, {
      kind: "kyc",
      title: action === "approve" ? "Tu perfil quedó aprobado" : action === "changes" ? "Te pedimos cambios en la verificación" : "Rechazamos tu verificación",
      body: action === "approve" ? "Ya podés recibir trabajos en Ofrezco." : reason,
      url: "/pro",
      groupKey: `kyc:${kyc.id}`,
    });
  });
  revalidatePath("/admin");
  revalidatePath("/");
}

export type PlanesState = { error?: string; ok?: boolean; config?: PlanesConfig } | undefined;

/**
 * Guarda todo lo de /planes de una vez. El editor manda la configuración
 * entera como JSON; `guardarPlanes` la sanea y devuelve cómo quedó, para que
 * el panel muestre lo guardado y no lo tipeado.
 */
export async function savePlanesAction(json: string): Promise<PlanesState> {
  await requireAdmin();
  let crudo: unknown;
  try {
    crudo = JSON.parse(json);
  } catch {
    return { error: "No se pudo leer lo que mandaste. Recargá la página y probá de nuevo." };
  }
  const result = await guardarPlanes(crudo);
  if ("error" in result) return { error: result.error };
  revalidatePath("/planes");
  revalidatePath("/admin");
  return { ok: true, config: result.config };
}

/** Borra lo editado y vuelve a la maqueta original. */
export async function restorePlanesAction(): Promise<PlanesState> {
  await requireAdmin();
  await restaurarPlanes();
  revalidatePath("/planes");
  revalidatePath("/admin");
  return { ok: true };
}

/** Contador «en línea ahora» de Estadísticas: lo pide el panel cada 20 segundos. */
export async function enLineaAction(): Promise<EnLinea> {
  await requireAdmin();
  return enLineaAhora();
}

/** Borra una muestra de trabajos (por ejemplo, una foto inapropiada cargada en el alta) y sus archivos. */
export async function borrarMuestraAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  if (!id) return;
  const muestra = await prisma.workSample.findUnique({ where: { id }, include: { images: { select: { url: true } } } });
  if (!muestra) return;
  await prisma.workSample.delete({ where: { id } });
  await Promise.all(muestra.images.map((image) => removeUpload(image.url)));
  revalidatePath("/admin");
  revalidatePath(`/profesionales/${muestra.professionalId}`);
}
