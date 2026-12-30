# ServiRed

Marketplace de servicios que conecta personas con **profesionales verificados**
(plomería, electricidad, limpieza, jardinería, y más), con cuentas, contratación
y mensajería funcionales de punta a punta.

**Código de color**: 🔵 **azul** = quien **busca** un servicio (cliente) ·
🟢 **verde** = quien **ofrece** un servicio (profesional). El fondo de la página
se tiñe del color del lado en el que estás, y el interruptor del encabezado
cruza de uno al otro con una cortina de color.

## Stack

- **Next.js 15** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS 4**
- **Prisma** + **SQLite** (base de datos local, sin configuración externa)
- **PNPM** como gestor de paquetes
- Sesiones propias, OAuth Google/Facebook con `arctic`, correo SMTP con
  `nodemailer` y DeepSeek vía `fetch`.

## Puesta en marcha

```bash
pnpm install        # instala dependencias (genera el cliente de Prisma)
pnpm setup          # crea la base de datos SQLite y carga datos de ejemplo
pnpm migrate:servired # migra datos existentes sin borrarlos
pnpm dev            # levanta el servidor en http://localhost:3000
```

> **Deploy de las propuestas a 5 días (una sola vez):** después de subir ese
> cambio, `pnpm exec tsx prisma/extender-propuestas.ts` alarga las propuestas
> que quedaron pendientes con el plazo viejo de 72 h. Correrlo de nuevo no
> cambia nada.

> **Deploy de las localidades (una sola vez):** después del `prisma db push`,
> `pnpm exec tsx prisma/asignar-localidad-pros.ts` deja en Corrientes Capital a
> los profesionales que se dieron de alta cuando era la única opción. La lista
> de localidades se carga sola la primera vez que se pide.

> **Deploy de las fotos livianas (una sola vez):** las fotos nuevas se guardan
> achicadas a 2000 px. `pnpm exec tsx prisma/achicar-fotos.ts` achica en el
> lugar las que ya estaban en `public/uploads` (mismo nombre, misma URL).
> Correrlo de nuevo no cambia nada.

> **Deploy del enlace legible del perfil:** correr `prisma db push` antes de
> levantar el build nuevo (agrega la tabla `PerfilEnlace`). Los enlaces se crean
> solos al descargar cada CV; los viejos con id siguen andando.

> **Avisos por correo:** con SMTP configurado, cada mensaje, los presupuestos y
> las solicitudes del rubro salen en el momento. Si el aviso inmediato de un
> mensaje falla, el crontab lo reintenta como recordatorio después de 12 horas
> (ver `CRON_SECRET` en `.env.example`).

> `pnpm setup` = `prisma db push` + `prisma db seed`.
> Si cambiás el esquema (`prisma/schema.prisma`), corré `pnpm db:push` **y
> reiniciá el dev server**: el cliente de Prisma se carga al arrancar el proceso.

### Variables de entorno

| Archivo      | Qué va                    | ¿Git?               |
| ------------ | ------------------------- | ------------------- |
| `.env`       | `DATABASE_URL`, sin secretos | Sí, está trackeado |
| `.env.local` | OAuth, SMTP, KYC, administración e IA | **No**, lo ignora `.gitignore` |

**Google y Facebook en producción:** `APP_URL` con el dominio real,
`OAUTH_STATE_SECRET` y las claves de los dos proveedores en `.env.local`; en las
consolas de Google y de Meta, las URL de retorno `APP_URL/api/auth/callback/google`
y `APP_URL/api/auth/callback/facebook`, y la app de Facebook en modo Live con
permiso de email. Quien entra por primera vez así acepta los términos y elige su
localidad en la pantalla "Completá tu alta".

Copiá `.env.example` como referencia. **La API key va en `.env.local`**: `.env`
está trackeado por git y terminaría publicada.

### Correo

Dos servicios distintos, a propósito:

| | Casilla | Servicio | Para qué |
| --- | --- | --- | --- |
| Manda | `no-reply@servired.ar` | Brevo (300/día gratis) | Código de verificación, restablecer contraseña, avisos |
| Recibe | `consultas@servired.ar` | Zoho Mail (plan Forever Free) | Las consultas de la gente |

El plan gratis de Zoho **no da SMTP**, así que no sirve para que la app mande;
y mandar las tandas desde la casilla de consultas le bajaría la reputación con
cada rebote. Por eso van separados: `EMAIL_FROM` sale por Brevo y
`EMAIL_REPLY_TO` lleva las respuestas a Zoho.

**DNS (en Hostinger, que es donde están los nameservers de `servired.ar`):**

1. **Zoho primero** — verificar el dominio con el TXT que pida y cargar sus
   registros MX. Sin MX la casilla no recibe nada.
2. **Brevo después** — verificar el dominio y cargar su DKIM.
3. **Un solo SPF con los dos.** Este es el paso donde se rompe todo: si quedan
   dos registros TXT de SPF separados, el dominio es inválido y **todo** cae en
   spam, incluidos los códigos de verificación. Tiene que ser una sola línea:

   ```
   v=spf1 include:zoho.com include:spf.brevo.com ~all
   ```

   Los DKIM sí van por separado: cada uno usa un nombre distinto y no se pisan.

**`APP_URL` se queda en `servired.consultoriadigital.io`**, no en
`servired.ar`: los correos llevan enlaces (`/verificar-email`, `/nueva-clave`,
`/avisos-correo`) y `src/middleware.ts` hace que `servired.ar` sirva solo la
landing de preinscripción y redirija el resto. Con `APP_URL` mal, nadie puede
verificar la cuenta ni cambiar la contraseña. El `From` sí puede ser
`@servired.ar`: el remitente no tiene que vivir donde vive la app.

Después de tocar el `.env.local` del VPS: `pm2 restart servired --update-env`
— sin `--update-env` pm2 se queda con las variables viejas.

## Vista previa de planes

`/planes` presenta cuatro planes tentativos para oferentes: Gratis, Contacto,
Impulso y Negocio. Clientes y herramientas esenciales continúan gratis. Incluye
comparación de beneficios, selección de ejemplo y precios mensuales/anuales en
ARS (anual: diez mensualidades, abonadas juntas). Precios y beneficios son una
propuesta para validar, no tarifas publicadas ni funciones ya habilitadas.

Todo lo que muestra (textos, planes, precios, íconos, pago anual, tabla
comparativa y preguntas) se edita en `/admin` → **Planes** y se guarda como JSON
en `SiteText` (clave `planes`); sin guardar nada, va la maqueta original.

Disponible con `pnpm dev`, sin enlaces en la navegación. En producción devuelve
404 salvo que administración tilde **Publicar** en esa pestaña (o el servidor
tenga `PLANES_PREVIEW_ENABLED=true`); sin publicar, el admin logueado la ve
igual para revisar. Sin publicar no se indexa. No modifica perfiles, permisos
ni Mercado Pago, y no genera suscripciones o cobros.

## Estadísticas

`/admin` → **Estadísticas** muestra el tráfico del sitio por período (hoy, 7,
30 o 90 días). Los datos los manda `AnalyticsTracker` a `/api/metricas`
(visitas anónimas, sin IP ni datos personales). La ciudad de cada visita sale
de una base GeoIP local: bajar la "IP to City Lite" de https://db-ip.com
(.mmdb, gratis, CC BY 4.0), y apuntar `GEOIP_DB` a ese archivo. Sin la base,
la pestaña funciona igual y avisa que falta la ubicación.

## Cuentas

El panel administrativo está en `/admin` y permite gestionar KYC, denuncias, usuarios, trabajos, anuncios, categorías, términos y condiciones y preinscripciones. Requiere `ADMIN_EMAIL`, `ADMIN_PASSWORD`
y `ADMIN_SESSION_SECRET` en `.env.local`.

En **Orden de perfiles**, arrastrá desde el asa para mover perfiles dentro de
Prioridad manual o entre esa lista y Orden automático (mouse o toque). También
podés buscar, usar flechas, ingresar una posición, deshacer y descartar cambios.
**Guardar orden** publica todos los movimientos juntos en la portada y el mapa,
sin modificar la relevancia de búsquedas ni la visibilidad de perfiles ocultos.
Si otro administrador cambió el orden, se avisa antes de sobrescribirlo.

Autenticación y aprobación:

- Contraseñas con **scrypt** (`node:crypto`), con sal por usuario.
- Sesiones con **token opaco en la base** y cookie `httpOnly` — se pueden revocar
  de verdad, a diferencia de un JWT.
- Google y Facebook con `state`; Google además usa PKCE.
- El registro por email usa código y enlace de un solo uso con vencimiento.
- Una cuenta con email verificado puede usar Busco sin KYC.
- Para usar Ofrezco se exigen foto de cara, CUIL, DNI frente/dorso, video guiado,
  datos profesionales y aprobación administrativa. En el video se lee **una frase**
  armada al azar y firmada, que administración ve al lado de la grabación.
- El oficio se elige de una lista; "Otra" propone un rubro nuevo que queda pendiente
  y se aprueba junto con el KYC.
- El cobro es **un solo dato**: 22 dígitos se validan como CVU o CBU, y cualquier
  otra cosa se guarda como alias.
- Se puede restablecer la contraseña por correo (token de un uso, 30 minutos) y dar
  de baja la cuenta, que es un **borrado definitivo**.
- `src/lib/auth.ts` expone `getSessionUser()` e `interactionAccess()`.

Los perfiles profesionales admiten varios rubros y aparecen en búsquedas solo
cuando cuenta, KYC y perfil están aprobados.

### Cuentas de demo (clave para todas: `servired123`)

| Email                  | Rol                            |
| ---------------------- | ------------------------------ |
| `maria@servired.test`  | Cliente (contrata)             |
| `martin@servired.test` | Profesional — electricista     |
| `carlos@servired.test` | Profesional — plomero          |
| `julieta.r@servired.test` | Cliente que publicó una solicitud |

Cada profesional del seed tiene su cuenta (`nombre@servired.test`), y cada
solicitud de ejemplo tiene un autor real para que "Responder" funcione.

## Búsqueda inteligente

`src/lib/search.ts` rankea en memoria en vez de usar `LIKE` de SQLite, que no
ignora acentos ni tolera errores de tipeo. Entiende:

- **Acentos**: `plomería` = `plomeria`.
- **Sinónimos del rubro**: `se me tapó el inodoro` → Plomería.
- **Typos, incluida la transposición**: `plomeor` → `plomero` (Damerau-Levenshtein).
- **Frases naturales**: `necesito un abogado por un despido` → Abogados.

> El catálogo es chico (decenas de perfiles). Con miles de filas esto pide un
> índice de texto real (FTS5 o Postgres): el corte natural es reemplazar
> `rankProfessionals()`.

## ServiRed IA

Botón flotante que habla con **DeepSeek** (`deepseek-chat`) por streaming.
Sin `DEEPSEEK_API_KEY` la app funciona igual y el panel avisa que falta
configurarla.

> El límite de pedidos por IP es en memoria: se reinicia con el proceso y no se
> comparte entre instancias. Antes de escalar a varias réplicas, moverlo a Redis
> o al gateway.

## Rutas

### Cuenta

| Ruta            | Descripción                                       |
| --------------- | ------------------------------------------------- |
| `/entrar`       | Login                                             |
| `/crear-cuenta` | Registro mínimo por email, Google o Facebook      |
| `/onboarding`   | Verificación del email                            |
| `/recuperar-clave` | Pide el enlace para restablecer la contraseña  |
| `/nueva-clave`  | Elige la contraseña nueva con el token del correo |
| `/baja-de-cuenta` | Borrado definitivo de la cuenta                 |

### Cliente (azul)

| Ruta                  | Descripción                                                       |
| --------------------- | ----------------------------------------------------------------- |
| `/`                   | Búsqueda de profesionales (texto, ubicación, categoría)           |
| `/profesionales/[id]` | Perfil del profesional + solicitud de trabajo                     |
| `/publicar-solicitud` | Publicar una solicitud de presupuesto                             |
| `/solicitudes`        | Solicitudes abiertas                                              |
| `/contrataciones`     | Solicitud → propuesta → trabajo → pago → reseña                  |
| `/mensajes`           | Chat con los profesionales                                        |
| `/terminos`           | Términos y condiciones, editables desde `/admin`                  |

### Profesional (verde)

| Ruta            | Descripción                                                        |
| --------------- | ------------------------------------------------------------------ |
| `/pro`          | Panel: contrataciones recibidas, solicitudes de clientes, servicios |
| `/pro/mensajes` | Chat con los clientes                                              |
| `/pro/solicitudes` | Solicitudes abiertas de los rubros del perfil                    |
| `/pro/mi-perfil` | Perfil, ubicación y datos de cobro                                |

## API (Route Handlers)

Todo lo que escribe pide sesión, y **el rol sale de la sesión, nunca del body**.

| Endpoint                                 | Descripción                                     |
| ---------------------------------------- | ----------------------------------------------- |
| `GET /api/buscar/sugerencias`            | Autocompletado del buscador                     |
| `POST /api/ia`                           | ServiRed IA (streaming desde DeepSeek)          |
| `POST /api/upload`                       | Sube imagen o PDF (≤8 MB, valida magic bytes)   |
| `POST /api/solicitudes`                  | Publica una solicitud                           |
| `POST /api/solicitudes/[id]/responder`   | El profesional le contesta a quien la publicó   |
| `POST /api/solicitudes/[id]/descartar`   | El oferente la saca de su lista sin contestar   |
| `POST /api/solicitudes/[id]/republicar`  | Le da otros 7 días a una solicitud propia       |
| `POST /api/denuncias`                    | Denuncia una imagen de muestra de trabajo       |
| `POST /api/cuenta/baja`                  | Borra la cuenta de quien la pide                |
| `POST /api/avisos/leido`                 | Marca leídos los avisos de la campanita         |
| `POST /api/contrataciones`               | Crea una contratación (y abre la conversación)  |
| `PATCH /api/contrataciones/[id]`         | Propuesta, trabajo y cierre; confirmación de pagos anteriores |

### Mercado Pago entre clientes y profesionales

El profesional vincula su cuenta desde `/pro` después de que aprueben su perfil. Al terminar un trabajo, el cliente abre Checkout Pro; el dinero se cobra en la cuenta vinculada del profesional. ServiRed retiene la comisión de `MP_COMISION_PORCENTAJE` (porcentaje del cobro, enviado como `marketplace_fee`; sin la variable no cobra comisión). El pago se confirma sólo con un webhook firmado y una consulta al pago en la API de Mercado Pago. La vinculación es necesaria para cerrar y cobrar trabajos nuevos; los pagos manuales anteriores se conservan como historial.

Para activarlo, creá una aplicación **Marketplace / Checkout Pro** en Mercado Pago y configurá en `.env.local` `MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `MP_WEBHOOK_SECRET`, `APP_URL` público y `KYC_ENCRYPTION_KEY` (32 bytes hexadecimales). Registrá `${APP_URL}/api/mercadopago/callback` como Redirect URL y `${APP_URL}/api/mercadopago/webhook` como webhook de **Payments** desde Tus integraciones. Aplicá el esquema con `pnpm db:push` antes de iniciar la versión nueva. Para cuentas de prueba podés usar `MP_SANDBOX=true`.

Si administración ya guardó términos editados en la base, actualizalos desde `/admin` y publicá una nueva versión antes de habilitar los pagos.
| `POST /api/onboarding`                    | Envía perfil y KYC de oferente para revisión     |
| `POST /api/kyc/video-challenge`           | Emite la frase firmada del video guiado          |
| `POST /api/conversaciones`                | Envía mensajes solo si existe una solicitud asociada |
| `GET·POST /api/conversaciones/[id]/mensajes` | Lee (polling) y envía mensajes con adjunto |

## Solicitudes

Cada solicitud vive **7 días**. El último día se avisa por la campanita y aparece el
botón de volver a publicarla, con tope de cinco veces. El oferente puede descartar
una sin contestarla: es una decisión privada suya, la solicitud sigue abierta para
los demás.

Vencer y avisar por campanita viaja en los listados, igual que el vencimiento de
las propuestas (`expireServiceRequests` en `src/lib/workflow.ts`). El único cron es
el de los avisos por correo de mensajes sin contestar (`/api/cron/avisos`).

## Avisos

La campanita del encabezado junta mensajes, propuestas, solicitudes del rubro, la
solicitud por vencer, la revisión del KYC y las denuncias resueltas. No tiene reloj
propio: viaja en el mismo poll de 12 s que el globito de mensajes
(`NoLeidosProvider`), y los mensajes se agrupan por hilo.

## Moderación

Cualquiera con cuenta verificada puede denunciar una imagen de muestra. La denuncia
llega a `/admin?tab=denuncias`, donde se la deja publicada, se baja la imagen, o se
baja y se suspende la cuenta: al suspender se cierran las sesiones abiertas, el
perfil sale de las búsquedas y el login rebota, también por OAuth.

## Mensajes

Reales y con adjuntos: imágenes (JPG/PNG/WEBP/GIF) y PDF hasta 8 MB. El hilo
abierto se refresca cada 5 s y se frena con la pestaña en segundo plano.

Los archivos van a `public/uploads/` (ignorado por git) con **nombre aleatorio y
extensión derivada del tipo validado**, nunca del nombre que mandó el navegador.
En producción con varias instancias esto pide almacenamiento externo (S3/R2).

Los DNI y videos KYC no usan esa carpeta pública: se guardan en
`PRIVATE_UPLOAD_DIR` y solo se sirven a una sesión administrativa. Las imágenes
admiten hasta 8 MB y el video MP4/WEBM hasta 25 MB.

En disco van **cifrados** (AES-256-GCM, con una clave derivada de
`KYC_ENCRYPTION_KEY`), igual que las matrículas. Los archivos guardados antes de
eso se cifran una sola vez con `pnpm kyc:cifrar`, exportando la misma
`KYC_ENCRYPTION_KEY` que usa el server. Cada vez que administración abre uno
queda una fila en `DocumentAccessLog` (quién, cuándo, IP y navegador), y el
expediente KYC muestra esos accesos.

## Estructura

```
prisma/
  schema.prisma      # User, Session, Category, Professional, Service, Review,
                     # Booking, Conversation, Message, ServiceRequest
  seed.ts            # datos de ejemplo + cuentas de demo
src/
  app/
    (auth)/          # entrar, crear-cuenta y sus server actions
    (client)/        # área del cliente (azul)
    pro/             # área del profesional (verde)
    api/             # route handlers
    icon.svg         # favicon (el mismo símbolo que el logo)
  components/        # UI reutilizable (Header, Chat, ModeSwitch, AsistenteIA, …)
  lib/               # auth, password, search, prisma, brand, format, links, types
```

## Scripts

| Script            | Acción                                    |
| ----------------- | ----------------------------------------- |
| `pnpm dev`        | Servidor de desarrollo                    |
| `pnpm build`      | Build de producción                       |
| `pnpm start`      | Sirve el build de producción              |
| `pnpm setup`      | `db push` + `db seed`                     |
| `pnpm migrate:servired` | Migra tipos de oferente, cuentas, muestras y contrataciones existentes |
| `pnpm test`       | Pruebas de reglas con `tsx --test`        |
| `pnpm db:studio`  | Prisma Studio (explorar la base de datos) |

## Especificaciones

Los cambios grandes se trabajan con spec → plan → tareas, cada etapa aprobada
antes de pasar a la siguiente. Las plantillas están en [`docs/`](docs/) y el
índice de la tanda de lanzamiento en
[`docs/features/LANZAMIENTO.md`](docs/features/LANZAMIENTO.md).

## Pendientes conocidos

- **Logo**: el símbolo actual (red de tres nodos, en `Logo.tsx` e `icon.svg`) es
  propio. Falta reemplazarlo por el archivo de marca definitivo.
- Límite de la IA y uploads en disco local: ver las notas de arriba antes de
  escalar a más de una instancia.
