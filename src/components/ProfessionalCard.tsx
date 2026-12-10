import Link from "next/link";
import type { ProCard } from "@/lib/types";
import { Avatar, MatriculadoBadge, Rating, UrgenciasBadge, VerifiedBadge } from "@/components/ui";
import { MapPinIcon } from "@/components/icons";

export function ProfessionalCard({ pro }: { pro: ProCard }) {
  return (
    <Link
      href={`/profesionales/${pro.id}`}
      prefetch={false}
      className={`glass glass-card group flex flex-col rounded-[1.5rem] p-4 ${pro.destacado ? "ring-2 ring-amber-300/70" : ""}`}
    >
      {pro.destacado && <span className="mb-2 self-start rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">★ Destacado</span>}
      <div className="flex items-center gap-3">
        <Avatar name={pro.name} color={pro.avatarColor} src={pro.avatarUrl} size={48} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className="truncate font-semibold text-slate-900 transition-colors group-hover:text-[var(--accent-dark)]">
              {pro.name}
            </h3>
            {pro.verified && <VerifiedBadge />}
            {pro.matriculado && <MatriculadoBadge />}
          </div>
          <p className="truncate text-sm text-slate-500">
            {pro.category.icon} {pro.headline}
          </p>
          {pro.urgencias24 && <UrgenciasBadge className="mt-1" />}
        </div>
      </div>

      {/* La zona se corta con "…" en vez de partirse en dos renglones y
          estirar la píldora de puntaje. */}
      <div className="mt-3 flex items-center justify-between gap-2 text-sm">
        <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 font-bold whitespace-nowrap text-amber-800"><Rating value={pro.rating} count={pro.reviewsCount} /></span>
        <span className="flex min-w-0 items-center gap-1 text-slate-500" title={pro.zone}>
          <MapPinIcon width={14} height={14} className="shrink-0 text-slate-400" />
          <span className="truncate">{pro.distancia ? `${pro.localidad ?? pro.zone} • ${pro.distancia}` : pro.zone}</span>
        </span>
      </div>

      {/* Sin contador de trabajos: en la tarjeta quedan puntaje y comentarios;
          las muestras de trabajos se ven dentro del perfil. */}
      <p className="mt-3 line-clamp-2 min-h-10 text-sm leading-5 text-slate-600">
        {pro.bio || `Servicios de ${pro.headline} en ${pro.zone}.`}
      </p>
    </Link>
  );
}
