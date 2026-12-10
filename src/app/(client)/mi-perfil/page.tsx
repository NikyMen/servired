import { redirect } from "next/navigation";
import { PerfilForm } from "@/components/PerfilForm";
import { getSessionUser } from "@/lib/auth";
import { AvisosCorreo } from "@/components/AvisosCorreo";
import { preferenciasAvisos } from "@/lib/avisos-correo";
import { BajaCuentaAviso } from "@/components/BajaCuentaAviso";
import { MiCvCard } from "@/components/MiCvCard";
import { estadoCv } from "@/lib/curriculum-server";
import { formatDate } from "@/lib/format";

export default async function MiPerfilPage() {
  const user = await getSessionUser();
  if (!user) redirect("/entrar?next=/mi-perfil");
  const cv = await estadoCv(user.id);
  return <div className="mx-auto max-w-2xl space-y-4"><div><h1 className="text-2xl font-bold text-slate-900">Mi perfil</h1><p className="text-sm text-slate-500">Actualizá tus datos personales.</p></div><PerfilForm perfil={{ name: user.name, avatarUrl: user.avatarUrl }} /><MiCvCard {...cv} actualizado={cv.actualizado ? formatDate(cv.actualizado) : null} esPro={false} /><AvisosCorreo inicial={await preferenciasAvisos(user.id)} /><BajaCuentaAviso /></div>;
}

