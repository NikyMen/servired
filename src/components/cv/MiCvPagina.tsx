import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { cvParaEditar } from "@/lib/curriculum-server";
import { CvForm } from "@/components/cv/CvForm";

/**
 * «Crear mi CV». Vive en /mi-cv (Busco) y en /pro/mi-cv (Ofrezco): es el
 * mismo CV, pero cada lado vuelve a su propio Mi perfil y conserva su color.
 */
export async function MiCvPagina({ lado }: { lado: "cliente" | "pro" }) {
  const ruta = lado === "pro" ? "/pro/mi-cv" : "/mi-cv";
  const user = await getSessionUser();
  if (!user) redirect(`/entrar?next=${ruta}`);
  if (lado === "pro" && (!user.professionalId || user.professionalStatus !== "approved")) redirect("/mi-cv");
  const cv = await cvParaEditar(user.id);
  return (
    <CvForm
      inicial={cv.datos}
      cargados={cv.cargados}
      nuevo={cv.nuevo}
      completo={cv.completo}
      pantallaGuardada={cv.pantalla}
      actualizado={cv.actualizado}
      adjuntoInicial={cv.adjunto}
      avatarUrl={user.avatarUrl}
      nombreCuenta={user.name}
      esPro={Boolean(user.professionalId && user.professionalStatus === "approved")}
      volverA={lado === "pro" ? "/pro/mi-perfil" : "/mi-perfil"}
    />
  );
}
