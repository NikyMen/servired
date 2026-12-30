import path from "node:path";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { decryptKyc } from "@/lib/kyc";
import { cvVacio, experienciaVacia, leerCv, rangoDeAnios, soloNumerosDni, type DatosCv } from "@/lib/curriculum";
import { enlacePerfil } from "@/lib/perfil-enlace";
import { ESTADOS_TRABAJO_TERMINADO } from "@/lib/trabajo";
import { UPLOAD_URL } from "@/lib/uploads";
import type { CvParaPdf } from "@/lib/cv-pdf";

/**
 * El CV recién empezado sale de lo que ServiRed ya sabe de la persona, igual
 * que el perfil del oferente: nombre, teléfono, nacimiento y domicilio del
 * KYC; oficio, años y descripción del perfil de Ofrezco. Así quien ya hizo el
 * alta no vuelve a escribir lo mismo y el CV arranca «como el profesional».
 *
 * `cargados` son los datos que salieron de la cuenta y son confiables (el
 * KYC, el perfil aprobado): el formulario saltea esas preguntas y pregunta
 * solo lo que falta. El nombre de una cuenta sin KYC («María G.») no cuenta.
 */
export async function precargaCv(userId: string): Promise<{ datos: DatosCv; cargados: (keyof DatosCv)[] }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true, email: true,
      locality: { select: { name: true, province: true } },
      kycCase: { select: { legalName: true, phone: true, birthDate: true, address: true, dniEncrypted: true } },
      professional: {
        select: {
          headline: true, bio: true, businessName: true, yearsExperience: true, phone: true,
          credentials: { where: { status: "approved" }, select: { kind: true, number: true, issuer: true, category: { select: { name: true } } } },
        },
      },
    },
  });
  const datos = cvVacio();
  const cargados: (keyof DatosCv)[] = [];
  if (!user) return { datos, cargados };
  const [nombre, ...apellido] = (user.kycCase?.legalName || user.name).trim().split(/\s+/);
  datos.nombre = nombre ?? "";
  datos.apellido = apellido.join(" ");
  datos.email = user.email;
  datos.telefono = user.kycCase?.phone || user.professional?.phone || "";
  datos.nacimiento = user.kycCase ? user.kycCase.birthDate.toISOString().slice(0, 10) : "";
  datos.direccion = user.kycCase?.address ?? "";
  datos.dni = dniDelKyc(user.kycCase?.dniEncrypted);
  datos.localidad = user.locality ? `${user.locality.name}, ${user.locality.province}` : "";
  if (user.kycCase) cargados.push("nombre", "apellido", "nacimiento", "telefono", "direccion");
  if (datos.dni) cargados.push("dni");
  if (user.locality) cargados.push("localidad");
  const pro = user.professional;
  if (pro) {
    datos.perfil = (pro.bio ?? "").slice(0, 1000);
    if (datos.perfil.trim().length >= 50) cargados.push("perfil");
    if (pro.yearsExperience > 0) {
      datos.aniosExperiencia = rangoDeAnios(pro.yearsExperience);
      cargados.push("aniosExperiencia");
    }
    datos.tieneExperiencia = "Sí";
    cargados.push("tieneExperiencia");
    // Su trabajo de hoy, el de ServiRed: solo le falta la fecha de ingreso.
    datos.experiencias = [{ ...experienciaVacia(), empresa: pro.businessName || "Por cuenta propia", puesto: pro.headline, actual: true, tareas: (pro.bio ?? "").slice(0, 600) }];
    cargados.push("experiencias");
    // Matrículas y certificados aprobados por administración: ya son capacitaciones comprobadas.
    datos.cursos = pro.credentials.slice(0, 10).map((c) => ({
      nombre: `${c.kind === "matricula" ? "Matrícula" : "Certificado"}${c.category ? ` de ${c.category.name}` : ""}${c.number ? ` N° ${c.number}` : ""}`.slice(0, 120),
      institucion: (c.issuer ?? "").slice(0, 120),
      anio: "",
    }));
    if (datos.cursos.length) cargados.push("cursos");
  }
  return { datos, cargados };
}

/** El DNI que validó administración en el KYC, o vacío. */
function dniDelKyc(cifrado: string | null | undefined) {
  if (!cifrado) return "";
  try {
    return soloNumerosDni(decryptKyc(cifrado));
  } catch {
    return "";
  }
}

/** Los CV de antes del DNI lo toman del KYC, si la persona lo hizo. */
async function completarDni(datos: DatosCv, userId: string) {
  if (datos.dni) return;
  const kyc = await prisma.kycCase.findUnique({ where: { userId }, select: { dniEncrypted: true } });
  datos.dni = dniDelKyc(kyc?.dniEncrypted);
}

/** El CV guardado, o el precargado si todavía no empezó uno. */
export async function cvParaEditar(userId: string) {
  const fila = await prisma.curriculum.findUnique({ where: { userId } });
  if (!fila) {
    const { datos, cargados } = await precargaCv(userId);
    return { datos, cargados, nuevo: true, completo: false, adjunto: null, actualizado: null, pantalla: null };
  }
  const datos = leerCv(fila.datos);
  // El correo es el de la cuenta: si lo cambió, el CV lo sigue.
  const cuenta = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (cuenta) datos.email = cuenta.email;
  await completarDni(datos, userId);
  return {
    datos,
    cargados: [] as (keyof DatosCv)[],
    nuevo: false,
    completo: Boolean(fila.completedAt),
    adjunto: fila.adjunto ? { nombre: fila.adjuntoNombre ?? "CV", size: fila.adjuntoSize ?? 0 } : null,
    actualizado: fila.updatedAt.toISOString(),
    pantalla: fila.pantalla,
  };
}

/** Lo que muestra la tarjeta «Mi CV» del perfil. */
export async function estadoCv(userId: string) {
  const [fila, cuenta] = await Promise.all([
    prisma.curriculum.findUnique({ where: { userId }, select: { completedAt: true, updatedAt: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { ofertasDependencia: true } }),
  ]);
  return {
    estado: !fila ? ("sin" as const) : fila.completedAt ? ("completo" as const) : ("borrador" as const),
    actualizado: fila?.updatedAt.toISOString() ?? null,
    ofertas: cuenta?.ofertasDependencia ?? false,
  };
}

/** «Aceptan dependencia» de administración: quienes quieren ofertas, con su CV. */
export async function listarCandidatos() {
  return prisma.user.findMany({
    where: { ofertasDependencia: true },
    orderBy: { ofertasDependenciaAt: "desc" },
    select: {
      id: true, name: true, email: true, ofertasDependenciaAt: true, accountStatus: true,
      locality: { select: { name: true, province: true } },
      kycCase: { select: { phone: true } },
      professional: { select: { id: true, providerType: true, profileStatus: true, headline: true, phone: true, categoryLinks: { select: { category: { select: { name: true } } } } } },
      curriculum: { select: { completedAt: true, updatedAt: true, adjunto: true, adjuntoNombre: true } },
    },
  });
}

function appUrl() {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

/** La foto de perfil chica y en JPG, que es lo que entiende el PDF. */
async function fotoParaPdf(url: string | null | undefined) {
  if (!url || !UPLOAD_URL.test(url)) return null;
  try {
    const archivo = await readFile(path.join(process.cwd(), "public", "uploads", path.basename(url)));
    return await sharp(archivo).rotate().resize(240, 240, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer();
  } catch {
    return null;
  }
}

/**
 * Todo lo que lleva el PDF de cada persona. Solo los CV terminados: un
 * borrador a medias no se manda a una empresa. Si es oferente aprobado, suma
 * lo que mostró en ServiRed (oficio, rubros, calificación y trabajos).
 */
export async function cvsParaPdf(userIds: string[]): Promise<(CvParaPdf & { userId: string })[]> {
  const filas = await prisma.curriculum.findMany({
    where: { userId: { in: userIds }, completedAt: { not: null } },
    select: {
      userId: true, datos: true, updatedAt: true, adjuntoNombre: true,
      user: {
        select: {
          email: true, avatarUrl: true,
          professional: {
            select: {
              id: true, name: true, headline: true, providerType: true, profileStatus: true, avatarUrl: true, rating: true, reviewsCount: true, yearsExperience: true,
              categoryLinks: { select: { category: { select: { name: true } } } },
              _count: { select: { bookings: { where: { status: { in: ESTADOS_TRABAJO_TERMINADO } } }, workSamples: true } },
            },
          },
        },
      },
    },
  });
  const orden = new Map(userIds.map((id, i) => [id, i]));
  filas.sort((a, b) => (orden.get(a.userId) ?? 0) - (orden.get(b.userId) ?? 0));
  return Promise.all(filas.map(async (fila) => {
    const datos = leerCv(fila.datos);
    datos.email = fila.user.email;
    await completarDni(datos, fila.userId);
    const pro = fila.user.professional?.profileStatus === "approved" ? fila.user.professional : null;
    return {
      userId: fila.userId,
      datos,
      actualizado: fila.updatedAt,
      foto: await fotoParaPdf(fila.user.avatarUrl || fila.user.professional?.avatarUrl),
      adjunto: fila.adjuntoNombre,
      servired: pro
        ? {
            oficio: pro.headline,
            tipo: pro.providerType === "profesional" ? "Profesional" : "Oficio",
            rubros: pro.categoryLinks.map((link) => link.category.name),
            calificacion: pro.reviewsCount > 0 ? { promedio: pro.rating, opiniones: pro.reviewsCount } : null,
            trabajos: pro._count.bookings,
            muestras: pro._count.workSamples,
            perfilUrl: `${appUrl()}/profesionales/${await enlacePerfil(pro.id, pro.name)}`,
          }
        : null,
    };
  }));
}

export { nombreArchivoCv } from "@/lib/curriculum";
