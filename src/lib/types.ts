/** Los dos lados de la app: cliente busca (azul), pro ofrece (verde). */
export type Mode = "cliente" | "pro";

export type ProCard = {
  id: string;
  name: string;
  headline: string;
  category: { slug: string; name: string; icon: string };
  avatarColor: string;
  /** Foto de perfil, si subió una. */
  avatarUrl?: string | null;
  rating: number;
  reviewsCount: number;
  bio: string | null;
  zone: string;
  /** Con sesión: su localidad y la distancia ya formateada ("3,2 km"). */
  localidad?: string | null;
  distancia?: string | null;
  completedJobs: number;
  externalJobs: number;
  providerType: "profesional" | "oficio";
  verified: boolean;
  /** Matrícula o certificado aprobado. */
  matriculado?: boolean;
  /** Atiende urgencias las 24 hs. */
  urgencias24?: boolean;
  featured: boolean;
  /** Premium Plus vigente: lleva la etiqueta «Destacado». */
  destacado?: boolean;
  yearsExperience: number;
};
