"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createSession, destroySession, getSessionUser, hashPassword, verifyPassword } from "@/lib/auth";
import { CORREOS_DISTINTOS, mismoCorreo } from "@/lib/correo";
import { getTermsVersion } from "@/lib/site-text";
import { resolverLocalidad } from "@/lib/localidades";
import { issueEmailVerification } from "@/lib/email-verification";
import { setPendingVerification } from "@/lib/pending-verification";
import { consumePasswordReset, issuePasswordReset } from "@/lib/password-reset";
import { FRENO_LOGIN_EMAIL, FRENO_LOGIN_IP, frenoLogin, ipCliente, mensajeFrenado } from "@/lib/intentos";

/** `values` repone lo escrito después de un error (React 19 vacía el form). Nunca lleva la contraseña. */
export type AuthState = { error?: string; field?: string; values?: Record<string, string> } | undefined;

/**
 * Solo se acepta volver a una ruta interna.
 * Sin este filtro, /entrar?next=https://sitio-trucho.com redirigiría afuera
 * después de un login válido (open redirect). "//host" también sale del dominio.
 */
function safeNext(next: unknown): string | null {
  if (typeof next !== "string" || !next) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  return next;
}

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!email || !password) {
    return { error: "Completá email y contraseña." };
  }

  // Freno de fuerza bruta: 5 fallos por cuenta y 20 por IP cada 15 minutos.
  // Se chequea antes de mirar la contraseña, así frenado no se puede adivinar.
  const claveEmail = `login:email:${email}`;
  const claveIp = `login:ip:${ipCliente(await headers())}`;
  const espera = frenoLogin.frenado(claveEmail, FRENO_LOGIN_EMAIL) ?? frenoLogin.frenado(claveIp, FRENO_LOGIN_IP);
  if (espera) return { error: mensajeFrenado(espera), values: { email } };

  const user = await prisma.user.findUnique({ where: { email } });

  // Mismo mensaje exista o no la cuenta: si dijéramos "ese email no existe"
  // estaríamos regalando qué direcciones están registradas.
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    frenoLogin.fallo(claveEmail, FRENO_LOGIN_EMAIL);
    frenoLogin.fallo(claveIp, FRENO_LOGIN_IP);
    return { error: "Email o contraseña incorrectos." };
  }
  frenoLogin.limpiar(claveEmail);

  // Cuenta sin verificar: no se entra. Se reanuda el alta a medio hacer (código
  // por email) y la persona sigue como invitado hasta que confirma el código.
  if (!user.emailVerifiedAt) {
    if (next) (await cookies()).set("servired_after_verify", next, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 });
    await issueEmailVerification(user.id);
    await setPendingVerification(user.id);
    redirect(`/onboarding${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  }

  // Suspendida no entra. Hasta ahora nada escribía ese estado, así que el
  // login nunca había tenido que contemplarlo; desde que se puede banear por
  // una denuncia, dejarla entrar sería suspenderla de mentira.
  if (user.accountStatus === "suspended") {
    return { error: "Tu cuenta está suspendida. Escribinos si creés que fue un error." };
  }

  const accountStatus = user.emailVerifiedAt && user.accountStatus !== "suspended" ? "approved" : user.accountStatus;
  if (accountStatus !== user.accountStatus) await prisma.user.update({ where: { id: user.id }, data: { accountStatus } });
  await createSession(user.id);
  redirect(accountStatus === "approved" ? (next ?? "/") : `/onboarding${next ? `?next=${encodeURIComponent(next)}` : ""}`);
}

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const localityId = String(formData.get("localityId") ?? "");
  const next = safeNext(formData.get("next"));
  // Solo aparece al registrarse para ofrecer (oficio o profesional).
  const ofertasDependencia = formData.get("ofertasDependencia") === "on";
  // Lo que se repone si algo falla. La contraseña no: no vuelve al navegador.
  const values = { name, email, localityId, ofertasDependencia: ofertasDependencia ? "on" : "" };

  if (name.length < 3 || name.split(/\s+/).length < 2) return { error: "Ingresá nombre y apellido.", field: "name", values };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Ese email no parece válido.", field: "email", values };
  }
  // Se pide dos veces: con un error de tipeo el código no llega nunca.
  if (!mismoCorreo(email, String(formData.get("email2") ?? ""))) return { error: CORREOS_DISTINTOS, field: "email2", values };
  if (password.length < 8) {
    return { error: "La contraseña necesita al menos 8 caracteres.", field: "password", values };
  }
  const localidad = await resolverLocalidad(localityId, null);
  if (!localidad) return { error: "Elegí tu localidad de la lista.", field: "localityId", values };
  if (formData.get("acceptTerms") !== "on") return { error: "Para crear la cuenta tenés que aceptar los términos y condiciones.", field: "acceptTerms", values };

  const passwordHash = await hashPassword(password);

  // Ojo: acá NO se crea sesión. El alta queda "pendiente" (User en
  // email_pending + cookie firmada de vida corta) y la persona sigue navegando
  // como invitada. La sesión se crea recién cuando confirma el código en
  // /onboarding — ver src/lib/pending-verification.ts y el endpoint de verify.
  const pendingUserId = await createPendingUser({ email, passwordHash, name, localityId: localidad.id, termsVersion: await getTermsVersion(), ofertasDependencia });
  if (typeof pendingUserId !== "string") return { ...pendingUserId, values };

  if (next) (await cookies()).set("servired_after_verify", next, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 });
  await issueEmailVerification(pendingUserId);
  await setPendingVerification(pendingUserId);
  redirect(`/onboarding${next ? `?next=${encodeURIComponent(next)}` : ""}`);
}

/**
 * Crea el User a medio hacer, o devuelve un AuthState con el error.
 * Si ya hay una fila con ese email pero nunca se verificó, no tiene dueño
 * todavía: se retoma con los datos nuevos en vez de rebotar.
 */
async function createPendingUser({ email, passwordHash, name, localityId, termsVersion, ofertasDependencia }: { email: string; passwordHash: string; name: string; localityId: string; termsVersion: number; ofertasDependencia: boolean }): Promise<string | AuthState> {
  // Aceptó los términos y eligió localidad en el formulario: queda registrado desde el alta.
  const alta = { localityId, termsVersion, termsAcceptedAt: new Date(), ofertasDependencia, ofertasDependenciaAt: ofertasDependencia ? new Date() : null };
  try {
    const user = await prisma.user.create({
      data: { email, passwordHash, name, role: "cliente", avatarColor: "#2563eb", accountStatus: "email_pending", ...alta },
    });
    return user.id;
  } catch (e) {
    // P2002 = choque de unique (dos altas del mismo email a la vez, o una previa).
    if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== "P2002") throw e;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && !existing.emailVerifiedAt) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { name, passwordHash, role: "cliente", accountStatus: "email_pending", ...alta },
      });
      return existing.id;
    }
    return { error: "Ya existe una cuenta con ese email. Probá entrar.", field: "email" };
  }
}

/**
 * Pide el enlace para elegir una contraseña nueva.
 *
 * Siempre termina en la misma pantalla, exista o no la cuenta: igual que el
 * mensaje genérico del login, para no regalar qué emails están registrados.
 */
export async function requestPasswordResetAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Escribí un email válido.", field: "email" };
  }
  const result = await issuePasswordReset(email);
  if (!result.ok) return { error: result.error };
  redirect("/recuperar-clave?enviado=1");
}

/** Cambia la contraseña con el token del correo y deja la sesión abierta. */
export async function resetPasswordAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const repetida = String(formData.get("password2") ?? "");
  if (password.length < 8) {
    return { error: "La contraseña necesita al menos 8 caracteres.", field: "password" };
  }
  // Se escribe dos veces porque acá no hay forma de volver atrás: si se cuela un
  // error de tipeo, la persona queda afuera y tiene que pedir otro enlace.
  if (password !== repetida) {
    return { error: "Las dos contraseñas no coinciden. Escribilas de nuevo.", field: "password2" };
  }
  const result = await consumePasswordReset(token, password);
  if (!result.ok) return { error: result.error };
  await createSession(result.userId);
  redirect("/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/entrar");
}

export type CompletarAltaState = { error?: string; ok?: boolean } | undefined;

/**
 * Pantalla de aceptación: términos vigentes y, si falta, la localidad. La usan
 * las altas por Google/Facebook, las cuentas viejas y cualquiera cuando se
 * publica una versión nueva. No revalida desde acá: `getSessionUser` quedó
 * cacheado con el usuario de antes en este request, así que el cliente hace
 * `router.refresh()` y el layout se vuelve a armar con el dato nuevo.
 */
export async function completarAltaAction(_prev: CompletarAltaState, formData: FormData): Promise<CompletarAltaState> {
  const user = await getSessionUser();
  if (!user) return { error: "Entrá para continuar." };
  const vigente = await getTermsVersion();
  if (!user.termsOk) {
    if (formData.get("acceptTerms") !== "on") return { error: "Para seguir tenés que aceptar los términos y condiciones." };
    // Si administración publicó otra versión mientras la persona leía, no se le
    // registra una que no vio.
    if (Number(formData.get("version")) !== vigente) return { error: "Los términos cambiaron mientras los leías. Recargá la página y revisalos de nuevo." };
  }
  let localityId = user.localityId;
  if (!localityId) {
    const localidad = await resolverLocalidad(String(formData.get("localityId") ?? ""), null);
    if (!localidad) return { error: "Elegí tu localidad de la lista." };
    localityId = localidad.id;
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { localityId, ...(user.termsOk ? {} : { termsVersion: vigente, termsAcceptedAt: new Date() }) },
  });
  return { ok: true };
}
