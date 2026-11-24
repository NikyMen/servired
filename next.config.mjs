/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    minimumCacheTTL: 2592000, // 30 días: las fotos subidas no cambian nunca
  },
  // Caché del navegador para lo que no cambia. Las fotos subidas tienen nombre
  // único (nunca se pisan), así que pueden quedar un año; las de la portada,
  // una semana. Sin esto Next las servía con max-age=0 y el celular las volvía
  // a pedir en cada visita.
  async headers() {
    return [
      { source: "/uploads/:archivo", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/:archivo(servired-panel-entrada2.*|logo-.*|mercado-pago\.svg)", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    ];
  },
  experimental: {
    serverActions: {
      // El alta de profesional manda foto de perfil y portada por el propio
      // server action (todavía no hay sesión para pasar por /api/upload).
      // Con el default de 1 MB, cualquier foto sacada con el celular rebota.
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
