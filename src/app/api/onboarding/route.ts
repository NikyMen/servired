import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { UPLOAD_URL, saveUpload } from "@/lib/uploads";
import { leerMuestrasAlta } from "@/lib/muestras-alta";
import { dniFromCuil, encryptKyc, lookupKyc, normalizeDigits, removeKycDocument, saveKycDocument, validCuil, validPhone, videoChallengeExpiry } from "@/lib/kyc";
import { ACTIVE_JOB_STATUSES } from "@/lib/workflow";
import { rotuloAnios, slugify } from "@/lib/format";
import { resolverLocalidad, zonaDe } from "@/lib/localidades";
import { leerZona } from "@/lib/geo";
import { notificar } from "@/lib/notificaciones";
import { crearCredencial } from "@/lib/matriculas";
import { getConfiguracion } from "@/lib/configuracion";

function value(form: FormData, key: string) { return String(form.get(key) ?? "").trim(); }

export async function POST(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ error: "Entrá para completar el registro." }, { status: 401 });
  if (!session.emailVerified || session.accountStatus !== "approved") return NextResponse.json({ error: "Verificá tu email antes de ofrecer servicios." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "No pudimos leer el formulario." }, { status: 400 });

  // La casilla de términos es obligatoria en cada envío; el navegador no decide.
  if (value(form, "aceptaTerminos") !== "on") return NextResponse.json({ error: "Para enviar tenés que aceptar los términos y condiciones." }, { status: 422 });
  const providerType = value(form, "providerType") === "profesional" ? "profesional" : "oficio";
  const ofertasDependencia = value(form, "ofertasDependencia") === "on";
  const urgencias24 = value(form, "urgencias24") === "on";
  const legalName = value(form, "legalName");
  const phone = value(form, "phone");
  const birthDate = new Date(value(form, "birthDate"));
  const address = value(form, "address");
  const localityId = value(form, "localityId");
  const cuil = normalizeDigits(value(form, "cuil"));
  const headline = value(form, "headline");
  const bio = value(form, "bio");
  const yearsExperience = Math.trunc(Number(value(form, "yearsExperience") || 0));
  const categoryIds = [...new Set(form.getAll("categoryIds").map(String).filter(Boolean))];
  // Rubro propuesto por la persona cuando ninguno de la lista la representa.
  const customCategory = value(form, "customCategory").slice(0, 60);
  // Zona de trabajo opcional (unas 3 cuadras). Sin marcar, el mapa usa el punto de la localidad.
  const zona = leerZona(form.get("latitude"), form.get("longitude"));
  if (zona === undefined) return NextResponse.json({ error: "La zona marcada en el mapa no es válida." }, { status: 422 });

  const legalParts = legalName.split(/\s+/).map((part) => part.replace(/[^\p{L}]/gu, ""));
  if (legalParts.length < 2 || legalParts.some((part) => part.length < 2) || address.length < 5 || !validPhone(phone) || !Number.isFinite(birthDate.getTime()) || birthDate >= new Date()) return NextResponse.json({ error: "Completá correctamente nombre, apellido y datos personales." }, { status: 422 });
  // Cualquier localidad activa, o la que la persona ya tenía aunque después se haya desactivado.
  const localidad = await resolverLocalidad(localityId, session.localityId);
  if (!localidad) return NextResponse.json({ error: "Elegí una localidad de la lista." }, { status: 422 });
  // El expediente guarda la dirección como texto: se copian los de la localidad elegida.
  const country = "Argentina";
  const province = localidad.province;
  const locality = localidad.name;
  if (!validCuil(cuil)) return NextResponse.json({ error: "El CUIL no es válido." }, { status: 422 });
  const dni = dniFromCuil(cuil);
  if (headline.length < 3 || bio.length < 20 || bio.length > 1000) return NextResponse.json({ error: "Completá actividad y descripción." }, { status: 422 });
  if (!Number.isFinite(yearsExperience) || yearsExperience < 0 || yearsExperience > 60) return NextResponse.json({ error: `Los ${rotuloAnios(providerType).toLowerCase()} tienen que estar entre 0 y 60.` }, { status: 422 });
  if (customCategory && (customCategory.length < 3 || !slugify(customCategory))) return NextResponse.json({ error: "El rubro que escribiste es muy corto o no tiene letras." }, { status: 422 });
  if (!categoryIds.length && !customCategory) return NextResponse.json({ error: "Elegí al menos un rubro." }, { status: 422 });
  // Muestras de trabajos: opcionales. Las fotos ya están en /uploads.
  const lecturaMuestras = leerMuestrasAlta(form.get("muestras"), UPLOAD_URL);
  if ("error" in lecturaMuestras) return NextResponse.json({ error: lecturaMuestras.error }, { status: 422 });
  const muestras = lecturaMuestras.muestras;
  // Matrícula: opcional. Si viene, nace como credencial pendiente de revisión.
  const matriculaArchivo = form.get("matricula_archivo");
  const matricula = matriculaArchivo instanceof File && matriculaArchivo.size > 0 ? matriculaArchivo : null;
  const matriculaNumero = value(form, "matriculaNumero");
  if (matricula && (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(matricula.type) || matricula.size > 8 * 1024 * 1024)) return NextResponse.json({ error: "La matrícula tiene que ser una foto (JPG, PNG o WEBP) o un PDF de hasta 8 MB." }, { status: 422 });
  if (matriculaNumero.length > 60) return NextResponse.json({ error: "El número de matrícula puede tener hasta 60 caracteres." }, { status: 422 });

  const avatar = form.get("avatar");
  const hasNewAvatar = avatar instanceof File && avatar.size > 0;
  if (!hasNewAvatar && !session.avatarUrl) return NextResponse.json({ error: "La foto de perfil donde se vea tu cara es obligatoria." }, { status: 422 });
  const dniFront = form.get("dni_front");
  const dniBack = form.get("dni_back");
  if (!(dniFront instanceof File) || !dniFront.size || !(dniBack instanceof File) || !dniBack.size) return NextResponse.json({ error: "Subí las fotos del DNI de frente y de dorso." }, { status: 422 });
  // El video de identidad se puede apagar desde Configuración del admin. Manda
  // lo que diga el servidor ahora, no la pantalla que tenga abierta la persona.
  const { videoValidacion } = await getConfiguracion();
  const identityVideo = videoValidacion ? form.get("identity_video") : null;
  if (videoValidacion && (!(identityVideo instanceof File) || !identityVideo.size)) return NextResponse.json({ error: "Falta el video de identidad. Si no ves dónde grabarlo, recargá la página." }, { status: 422 });
  const videoChallenge = videoValidacion ? value(form, "videoChallenge") : null;
  const challengeExpiresAt = videoChallenge ? videoChallengeExpiry(session.id, videoChallenge, value(form, "videoChallengeToken")) : null;
  if (videoValidacion && !challengeExpiresAt) return NextResponse.json({ error: "La frase del video venció. Volvé a grabarlo." }, { status: 422 });

  if (session.professionalId && session.professionalStatus === "approved") {
    const activeJobs = await prisma.booking.count({ where: { professionalId: session.professionalId, status: { in: ACTIVE_JOB_STATUSES } } });
    if (activeJobs > 0) return NextResponse.json({ error: "Terminá tus trabajos activos antes de cambiar el tipo o la identidad del perfil." }, { status: 409 });
  }

  let savedDocuments: (Awaited<ReturnType<typeof saveKycDocument>> & { kind: string })[] = [];
  let committed = false;
  try {
    const validCategories = await prisma.category.findMany({ where: { id: { in: categoryIds }, kind: providerType, approvalStatus: "approved", parentId: { not: null } } });
    if (validCategories.length !== categoryIds.length) return NextResponse.json({ error: "Elegí rubros compatibles con el tipo de perfil." }, { status: 422 });

    const [duplicateIdentity, previousCase] = await Promise.all([
      prisma.kycCase.findFirst({
        where: { userId: { not: session.id }, OR: [{ cuilHash: lookupKyc(cuil) }, { dniHash: lookupKyc(dni) }] },
        select: { id: true },
      }),
      prisma.kycCase.findUnique({
        where: { userId: session.id },
        select: { documents: { select: { filename: true } } },
      }),
    ]);
    if (duplicateIdentity) return NextResponse.json({ error: "El CUIL o DNI ya está registrado." }, { status: 409 });

    const avatarUrl = hasNewAvatar ? (await saveUpload(avatar as File, { imagesOnly: true })).url : session.avatarUrl!;
    savedDocuments.push({ kind: "dni_front", ...(await saveKycDocument(dniFront, "image")) });
    savedDocuments.push({ kind: "dni_back", ...(await saveKycDocument(dniBack, "image")) });
    if (identityVideo instanceof File) savedDocuments.push({ kind: "identity_video", ...(await saveKycDocument(identityVideo, "video")) });

    const professionalId = await prisma.$transaction(async (tx) => {
      const kyc = await tx.kycCase.upsert({
        where: { userId: session.id },
        create: { userId: session.id, status: "pending", legalName, phone, birthDate, address, country, province, locality, cuilEncrypted: encryptKyc(cuil), cuilHash: lookupKyc(cuil), dniEncrypted: encryptKyc(dni), dniHash: lookupKyc(dni), profilePhotoConfirmed: true, videoChallenge, videoChallengeExpiresAt: challengeExpiresAt, submittedAt: new Date() },
        update: { status: "pending", legalName, phone, birthDate, address, country, province, locality, cuilEncrypted: encryptKyc(cuil), cuilHash: lookupKyc(cuil), dniEncrypted: encryptKyc(dni), dniHash: lookupKyc(dni), profilePhotoConfirmed: true, videoChallenge, videoChallengeExpiresAt: challengeExpiresAt, submittedAt: new Date(), reviewReason: null, reviewedAt: null, reviewedBy: null },
      });
      await tx.kycDocument.deleteMany({ where: { kycCaseId: kyc.id } });
      await tx.kycDocument.createMany({ data: savedDocuments.map((document) => ({ ...document, kycCaseId: kyc.id })) });

      /* El rubro escrito a mano nace pendiente y a nombre de quien lo propuso:
         administración lo aprueba junto con el KYC (`reviewKycAction`). Si el
         slug ya existe se reusa esa fila, para no llenar el catálogo de
         duplicados con distinta ortografía. */
      const linkedCategoryIds = validCategories.map((category) => category.id);
      if (customCategory) {
        const slug = slugify(customCategory);
        const otros = await tx.category.findUnique({ where: { slug: "otros-servicios" }, select: { id: true } });
        const category = await tx.category.findUnique({ where: { slug }, select: { id: true } })
          ?? await tx.category.create({ data: { name: customCategory, slug, icon: "🛠️", kind: providerType, parentId: otros?.id, approvalStatus: "pending", createdByUserId: session.id } });
        if (!linkedCategoryIds.includes(category.id)) linkedCategoryIds.push(category.id);
      }
      const professional = await tx.professional.upsert({
        where: { userId: session.id },
        create: { userId: session.id, name: legalName, headline, bio, zone: zonaDe(localidad), address, priceFrom: 0, categoryId: linkedCategoryIds[0], avatarUrl, avatarColor: "#059669", profileStatus: "pending", verified: false, providerType, phone, yearsExperience, urgencias24, latitude: zona?.lat ?? null, longitude: zona?.lng ?? null },
        update: { name: legalName, headline, bio, zone: zonaDe(localidad), address, categoryId: linkedCategoryIds[0], avatarUrl, profileStatus: "pending", verified: false, providerType, phone, yearsExperience, urgencias24, latitude: zona?.lat ?? null, longitude: zona?.lng ?? null },
      });
      await tx.professionalCategory.deleteMany({ where: { professionalId: professional.id } });
      await tx.professionalCategory.createMany({ data: linkedCategoryIds.map((categoryId, index) => ({ professionalId: professional.id, categoryId, isPrimary: index === 0 })) });
      /* Se suman a las que ya tuviera (un reenvío tras "pedir cambios"), sin
         pasar el tope de 24 de Mi perfil. No se ven en público hasta que el
         perfil esté aprobado: la página pública filtra por profileStatus. */
      if (muestras.length) {
        const yaTiene = await tx.workSample.count({ where: { professionalId: professional.id } });
        for (const muestra of muestras.slice(0, Math.max(0, 24 - yaTiene))) {
          await tx.workSample.create({ data: { professionalId: professional.id, title: muestra.title, description: muestra.description || null, images: { create: muestra.urls.map((url, position) => ({ url, position })) } } });
        }
      }
      await tx.user.update({ where: { id: session.id }, data: { name: legalName, avatarUrl, localityId: localidad.id, ofertasDependencia, ofertasDependenciaAt: ofertasDependencia ? new Date() : null } });
      // Mismo groupKey que la respuesta de administración: la aprobación lo reemplaza.
      await notificar(tx, session.id, {
        kind: "kyc",
        title: "Recibimos tu documentación",
        body: "Tu perfil aparece en ServiRed cuando administración lo aprueba. Te avisamos acá.",
        url: "/pro",
        groupKey: `kyc:${kyc.id}`,
      });
      return professional.id;
    });
    committed = true;
    /* Fuera de la transacción: guarda un archivo cifrado. Si falla, el alta
       igual queda enviada y la puede subir desde Mi perfil. */
    if (matricula) {
      const creada = await crearCredencial(professionalId, { kind: "matricula", number: matriculaNumero || null }, matricula).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }));
      if ("error" in creada) console.error("[onboarding] matrícula", creada.error);
    }
    await Promise.all(previousCase?.documents.map((document) => removeKycDocument(document.filename)) ?? []);
    return NextResponse.json({ ok: true, status: "pending" });
  } catch (error) {
    if (!committed) await Promise.all(savedDocuments.map((document) => removeKycDocument(document.filename)));
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "El CUIL o DNI ya está registrado." }, { status: 409 });
    console.error("[onboarding]", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "No pudimos enviar la verificación." }, { status: 500 });
  }
}
