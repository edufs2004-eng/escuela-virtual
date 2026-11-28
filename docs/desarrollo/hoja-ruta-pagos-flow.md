# Hoja de ruta: pago con Flow, cuenta del alumno y panel "Mis clases"

**Fecha:** 18 de noviembre de 2026
**Ubicación sugerida:** `docs/desarrollo/hoja-ruta-pagos-flow.md`
**Relación con otros documentos:** continúa `hoja-ruta-toma-horarios.md` y **reemplaza su Fase 5 (Transbank)**: el proveedor de pago ahora es **Flow**. Las reglas de alcance y de implementación de esa hoja de ruta (secciones 2 y 5) siguen vigentes.

---

## 0. Cómo usar este documento

Cada fase indica quién la hace:

| Marca | Significa |
|---|---|
| **A mano** | La haces tú en un panel (Flow, Supabase, Vercel). Es más rápido y seguro que pedírselo a Copilot. |
| **SQL** | Archivo ya escrito y **probado en una copia local** de tu base. Lo ejecutas tú en Supabase → SQL Editor. |
| **Copilot** | Copias el prompt de la fase tal cual. Copilot debe mostrar su plan antes de editar y entregar un informe al terminar. |

Orden recomendado: **1 → 2 → 3 → 4 → 5a → 5b → 6 → 7 → 8 → 9**. No avances a la siguiente fase si los criterios de la actual no se cumplen.

---

## 1. Estado de partida

- La reserva temporal ya funciona en base de datos: se corrigió `crear_reserva_atomica` (error `token_acceso is ambiguous`).
- En el código, el mensaje *"El servicio de reservas no está disponible"* (HTTP 503) sale cuando falta o es inválida `SUPABASE_SERVICE_ROLE_KEY` en el servidor. **Antes de seguir, confirma que una reserva se crea de punta a punta** (aparece una fila `activa` en `reservas_matricula`).
- `docs/desarrollo/contexto_supabase.txt` es del 13-nov y **no incluye la corrección** ni lo que se agrega aquí. Regenéralo (con la misma consulta que usaste) después de las fases 1 y 2, y súbelo al repositorio para que Copilot trabaje con el contrato real.
- El login reconoce el rol `alumno`, pero no tiene página todavía.
- **No aplicar** `supabase/migrations/20261110110000_atomic_matricula_reservas.sql`: declara contratos distintos a los instalados.

---

## 2. Decisiones (con la recomendación por defecto)

Si estás de acuerdo con la recomendación, no hay que hacer nada más. Si alguna cambia, avisar antes de la Fase 2.

| # | Decisión | Recomendación | Motivo |
|---|---|---|---|
| D1 | ¿Qué se cobra en línea al matricular? | **Solo la matrícula** (en la página figura $95.000). El arancel y las cuotas, después. | Un solo cobro simple. El monto vive en el servidor (`MATRICULA_MONTO_CLP`), nunca en el navegador. |
| D2 | ¿Qué datos se piden antes de pagar? | Alumno: nombre y RUT. Apoderado: nombre, RUT, correo y teléfono (opcional). **Correo para la cuenta del alumno.** | Flow exige el correo de quien paga; la cuenta necesita un correo. Lo mínimo. |
| D3 | ¿De quién es la cuenta? | **Una cuenta por alumno**, con un correo que no esté usado. | Supabase no permite dos usuarios con el mismo correo; hermanos = correos distintos. |
| D4 | ¿Cómo recibe el acceso? | **Invitación por correo** de Supabase; el alumno crea su contraseña en `/cuenta/activar`. | Sin contraseñas por chat ni por la página. Requiere SMTP propio (Fase 3). |
| D5 | Pago aprobado que llega cuando la reserva ya venció | **No matricular automáticamente**: queda `requiere_revision` y decide administración (reembolso desde Flow o cupo manual). | Nunca se confirma una matrícula sin cupo garantizado. La orden de Flow vence 2 min antes que la reserva, así que será raro. |
| D6 | Medios de pago | **Solo inmediatos** (tarjetas/Webpay, billeteras). Desactivar efectivo. | Los pagos en efectivo pueden confirmarse horas después; no sirven con una ventana de 10 minutos. |

---

## 3. Cómo funciona el pago

```
Familia                Tu servidor (Next.js)                       Supabase                     Flow
───────                ─────────────────────                       ────────                     ────
Datos ──POST /datos──▶ guardar_datos_matricula ──────────────────▶ datos_matricula
"Pagar" ─POST /pago──▶ preparar_pago_flow ───────────────────────▶ reserva → pago_pendiente
                                                                    (2.º TTL de 10 min)
                       /payment/create (commerceOrder = pago_id,
                       timeout = vence 2 min antes) ─────────────────────────────────────────────▶ orden
                       registrar_orden_flow ─────────────────────▶ pagos_matricula
       ◀── redirige a  url?token=… ────────────────────────────────────────────────────────────── checkout
                                                                                                   │
                       POST /api/pagos/flow/confirmacion (token) ◀──── servidor a servidor ───────┘
                       /payment/getStatus  ─────────────────────────────────────────────────────▶ estado
                       aplicar_estado_pago_flow ─────────────────▶ pagado → reserva confirmada
                       si requiere_cuenta: invitar + completar_cuenta_alumno ──▶ perfil alumno
       ◀── POST del navegador a /api/pagos/flow/retorno (token) → misma sincronización
       ──▶ 303 a /matricula/resultado?pago=…  (consulta el estado cada 3 s)
```

Datos de Flow que importan (documentación oficial, developers.flow.cl):

- Bases: sandbox `https://sandbox.flow.cl/api`, producción `https://www.flow.cl/api`.
- Firma `s`: todos los parámetros menos `s`, ordenados alfabéticamente, concatenados `nombrevalor` sin separadores, HMAC-SHA256 con la `secretKey`, en hexadecimal. En GET va en la query string; en POST, en el cuerpo `application/x-www-form-urlencoded`.
- `timeout` (segundos): sin él la orden **nunca expira**; con él no se puede pagar después.
- Estados de `/payment/getStatus`: 1 pendiente, 2 pagada, 3 rechazada, 4 anulada.
- La confirmación debe responder 200 en menos de 15 s. Flow avisa por correo si falla, pero **no documenta reintentos**: por eso el retorno y la página de resultado también sincronizan.
- El retorno llega como **POST desde el navegador** (no GET).

### Contrato de base de datos (archivo `4_pagos_flow_y_cuenta_alumno.sql`)

| Función | Quién la llama | Para qué |
|---|---|---|
| `guardar_datos_matricula(p_reserva_id, p_token_acceso, p_nombre_alumno, p_rut_alumno, p_nombre_apoderado, p_rut_apoderado, p_email_apoderado, p_telefono_apoderado, p_email_cuenta)` → boolean | servidor | Guarda/actualiza datos. Solo con reserva `activa`. Normaliza y valida RUT; rechaza alumno ya matriculado o correo ya usado. |
| `preparar_pago_flow(p_reserva_id, p_token_acceso, p_monto)` → `pago_id, pago_vence_en, email_pagador, url_pago, token_pago, reutilizado` | servidor | Crea el intento (o reutiliza la orden vigente). La primera vez inicia el 2.º TTL. |
| `registrar_orden_flow(p_pago_id, p_flow_token, p_flow_order, p_flow_url)` → boolean | servidor | Guarda lo que devolvió Flow. |
| `marcar_error_pago_flow(p_pago_id, p_motivo)` → boolean | servidor | Flow no creó la orden; permite reintentar. |
| `aplicar_estado_pago_flow(p_pago_id, p_flow_token, p_flow_order, p_estado_flow, p_monto, p_respuesta)` → `resultado, reserva, requiere_cuenta` | servidor | Aplica el estado **verificado** con Flow. Idempotente. |
| `id_usuario_por_email(p_email)` → uuid | servidor | Si dos procesos crean la misma cuenta a la vez. |
| `completar_cuenta_alumno(p_reserva_id, p_usuario_id)` → boolean | servidor | Crea el perfil `alumno` (si falta) y lo une a la matrícula. Exige que el correo coincida con `email_cuenta`. |
| `mis_clases()` → `nivel, asignatura, horario, profesor` | alumno conectado | Solo sus clases. |
| `limpiar_datos_no_confirmados()` → integer | servidor | Borra datos personales de reservas que no se pagaron. |

Reglas fijas: el servidor usa `service_role`; el navegador nunca toca esas tablas. **No se suma `inscritos_count`** al confirmar: las reservas `confirmada` ya descuentan cupo.

---

## 4. Fases

### Fase 1 — Seguridad de perfiles · SQL · 5 min · **antes de crear cuentas de alumnos**

Hoy `profiles` no tiene RLS: cualquiera con la clave pública del sitio puede leer correos y cambiar roles (lo comprobé en la copia local: un visitante sin sesión pudo convertir un perfil en `admin`).

1. Ejecuta `3_seguridad_profiles.sql` en el SQL Editor. Supabase puede pedir confirmación por el `drop policy`: es esperado.
2. Prueba: inicia sesión como admin → `/admin/ramos` → crea y borra un horario de prueba. Debe funcionar igual que antes.

### Fase 2 — Tablas y funciones de pago · SQL · 5 min

1. Revisa los campos de la sección 1 del archivo (decisión D2).
2. Ejecuta `4_pagos_flow_y_cuenta_alumno.sql`. Solo agrega objetos; se puede volver a ejecutar.
3. La verificación final debe mostrar `mis_clases` con `authenticated = true` y el resto sin acceso para `anon`/`authenticated`.
4. Regenera `contexto_supabase.txt` y súbelo al repositorio.

### Fase 3 — Cuentas y configuración · A mano · 30–60 min

**3.1 Flow sandbox**
1. Crea una cuenta en `sandbox.flow.cl`.
2. Copia `apiKey` y `secretKey` desde *Mi cuenta* (`https://sandbox.flow.cl/app/web/misDatos.php`).
3. En *Medios de pago → Editar datos*, deja solo medios inmediatos (D6).

**3.2 Variables de entorno (solo servidor; nunca con `NEXT_PUBLIC_`)**

| Variable | Valor en pruebas |
|---|---|
| `FLOW_API_URL` | `https://sandbox.flow.cl/api` |
| `FLOW_API_KEY` 23F04EB5-0575-4275-A643-493CL4499B33/ `FLOW_SECRET_KEY` 9295e92bf238b0a351323279264c0cd4c4752cf0| las del sandbox |
| `APP_BASE_URL` | URL pública https donde Flow puede llamar (ver 3.3). En Preview, la URL fija de la rama (`…-git-<rama>-….vercel.app`) |
| `MATRICULA_MONTO_CLP` | `95000` (o lo que defina D1) |
| `SUPABASE_SERVICE_ROLE_KEY` | ya existe; usa la *Secret key* nueva (`sb_secret_…`) |

En Vercel: *Settings → Environment Variables* (entorno Preview con sandbox) y luego **Redeploy**. En local: `.env.local` y reinicia `npm run dev`.

**Portal aislado de prueba (`/matricula/pruebas`)**

Este portal solo se habilita con `VERCEL_ENV=preview` y no consulta ni escribe en Supabase: usa horarios ficticios, crea una orden temporal en Flow Sandbox y verifica el estado directamente con Flow. No crea reserva, ficha, documentos ni fila de pago/matrícula. Para habilitarlo, configura solo en Vercel Preview:

| Variable | Uso |
|---|---|
| `MATRICULA_PRUEBAS_ENABLED` | `true` para habilitar el portal |
| `MATRICULA_PRUEBAS_EMAIL` | Correo de acceso de prueba |
| `MATRICULA_PRUEBAS_PASSWORD` | Contraseña de acceso; nunca se incluye en el repositorio |
| `MATRICULA_PRUEBAS_SESSION_SECRET` | Secreto aleatorio de al menos 32 bytes para firmar la cookie |
| `MATRICULA_PRUEBAS_MONTO_CLP` | Monto entero positivo para el checkout; lo determina el servidor |

Mantén activa la protección de los deploys Preview de Vercel. Este portal es solo para probar el checkout: no confirma matrículas ni guarda resultados.

**3.3 Que Flow pueda llamar a tu servidor**
Flow no puede llamar a `localhost`. Opciones:
- **Recomendado:** probar en un deploy *Preview* de Vercel. Como Vercel protege los Preview por defecto, activa *Settings → Deployment Protection → Protection Bypass for Automation*; el código agrega `x-vercel-protection-bypass` a las URLs de Flow **solo en Preview** (Fase 5a). Haz las pruebas en un navegador donde hayas iniciado sesión en Vercel, para que la página de resultado también abra.
- Alternativa local: un túnel (ngrok/cloudflared) y `APP_BASE_URL` = URL del túnel.

**3.4 Supabase Auth**
1. *Authentication → URL Configuration*: agrega `https://<tu-dominio>/cuenta/activar` (y la del Preview) a *Redirect URLs*.
2. **SMTP propio** (Resend, Brevo u otro): el correo por defecto de Supabase solo envía a miembros de tu equipo y a muy pocos correos por hora. Para las primeras pruebas puedes usar tu propio correo (si eres miembro del proyecto) como "correo de la cuenta".
3. Desactiva el registro público (*Allow new users to sign up*): las cuentas las crea el servidor; la invitación sigue funcionando.
4. Traduce la plantilla de invitación al español (*Email Templates → Invite user*).

### Fase 4 — Datos del alumno y apoderado · Copilot

```text
Lee AGENTS.md, docs/desarrollo/hoja-ruta-pagos-flow.md (secciones 2, 3 y Fase 4) y las secciones 2 y 5 de docs/desarrollo/hoja-ruta-toma-horarios.md. Implementa SOLO la Fase 4. Antes de editar, muéstrame el plan con los archivos que vas a tocar.

Contexto: en Supabase ya existe public.guardar_datos_matricula(p_reserva_id uuid, p_token_acceso uuid, p_nombre_alumno text, p_rut_alumno text, p_nombre_apoderado text, p_rut_apoderado text, p_email_apoderado text, p_telefono_apoderado text, p_email_cuenta text) → boolean, solo para service_role. Normaliza RUT y correos, valida el dígito verificador y rechaza: reserva no 'activa', alumno ya matriculado y correo de cuenta ya usado (errores P0001 con mensaje en español; P0002 = reserva no encontrada).

Tareas:
1. Crear POST src/app/api/matricula/reservas/[id]/datos/route.ts con el mismo patrón que src/app/api/matricula/reservas/[id]/route.ts: isSameOriginRequest, leerJsonLimitado, token desde la cookie getReservaCookieName(id) (la cookie solo se envía bajo /api/matricula/reservas/{id}; por eso la ruta va ahí) y getSupabaseAdminClient().rpc('guardar_datos_matricula', …).
2. Validar en el servidor antes del RPC: largos (3–120), formato de correo y RUT con dígito verificador (agregar normalizarRut/validarRut en src/lib/server/matricula-reservas.ts). Errores P0001 → 409 con el mensaje del RPC; P0002 → 404; otros → 502 genérico + console.error.
3. En la acción 'estado' del endpoint existente, agregar solo el booleano datos_guardados (sin devolver datos personales).
4. En MatriculaClient.tsx, etapa 'documentos': formulario con nombre y RUT del alumno; nombre, RUT, correo y teléfono (opcional) del apoderado; y "correo para la cuenta del alumno" con la nota "será su usuario para entrar a la plataforma; debe ser distinto para cada alumno". "Continuar a pago" guarda los datos y solo avanza si el servidor responde ok. Mostrar los errores del servidor. Aviso breve: los datos se usan solo para la matrícula.
5. No guardar datos personales en localStorage. No pedir ni subir documentos. Cuando la reserva esté 'pago_pendiente', el formulario queda solo lectura.

No toques: login, admin, funciones SQL, creación de reservas ni supabase/migrations.
Criterios de aceptación: con datos válidos aparece la fila en datos_matricula; RUT inválido y correo repetido muestran un mensaje claro; recargar conserva la reserva y el contador; npm run build sin errores.
Al terminar: informe (archivos, cambios, pruebas, pendientes) y actualiza la tabla de avance de hoja-ruta-pagos-flow.md.
```

### Fase 5a — Cliente de Flow e inicio del pago · Copilot

```text
Lee AGENTS.md y docs/desarrollo/hoja-ruta-pagos-flow.md (sección 3 y Fase 5a). Implementa SOLO la Fase 5a. Plan antes de editar.

1. Crear src/lib/server/flow.ts (solo servidor):
   - Lee FLOW_API_URL, FLOW_API_KEY y FLOW_SECRET_KEY; si falta alguna, lanzar error (la ruta responde 503).
   - firmar(params): todos los parámetros excepto 's', nombres ordenados con Object.keys(params).sort() (sin localeCompare), concatenar nombre+valor SIN codificar y sin separadores, HMAC-SHA256 con FLOW_SECRET_KEY (node:crypto), salida hex. La codificación URL se hace solo al enviar.
   - flowPost(path, params): agrega apiKey y s; cuerpo application/x-www-form-urlencoded (URLSearchParams); AbortSignal.timeout(10000); si no es 2xx, lanzar error con el código y mensaje de Flow (nunca registrar la secretKey).
   - flowGet(path, params): agrega apiKey y s en la query string.
   - crearOrdenPago({ commerceOrder, subject, amount, email, urlConfirmation, urlReturn, timeout }) → POST /payment/create con currency 'CLP' → { url, token, flowOrder }.
   - obtenerEstadoPago(token) → GET /payment/getStatus.
   - Una prueba pequeña de firmar() con valores fijos.
2. Crear POST src/app/api/matricula/reservas/[id]/pago/route.ts (bajo esa ruta para recibir la cookie HttpOnly):
   - isSameOriginRequest + token desde la cookie.
   - monto = Number(process.env.MATRICULA_MONTO_CLP), entero > 0. NUNCA aceptar el monto desde el navegador.
   - rpc('preparar_pago_flow', { p_reserva_id, p_token_acceso, p_monto }) → { pago_id, pago_vence_en, email_pagador, url_pago, token_pago, reutilizado }.
   - Si reutilizado: responder { redirectUrl: url_pago + '?token=' + token_pago } sin crear otra orden.
   - Si no: timeout = segundos enteros que faltan para pago_vence_en. crearOrdenPago con commerceOrder = pago_id, subject 'Matrícula Escuela Virtual Escencia', email = email_pagador, urlConfirmation = APP_BASE_URL + '/api/pagos/flow/confirmacion', urlReturn = APP_BASE_URL + '/api/pagos/flow/retorno'. Solo si process.env.VERCEL_ENV === 'preview' y existe VERCEL_AUTOMATION_BYPASS_SECRET, agregar ?x-vercel-protection-bypass=<secreto> a ambas URLs.
   - Después rpc('registrar_orden_flow', { p_pago_id, p_flow_token, p_flow_order, p_flow_url }). Si devuelve false → 409 "Reintenta".
   - Si Flow falla: rpc('marcar_error_pago_flow', { p_pago_id, p_motivo }) y 502 con mensaje amigable.
   - Volver a emitir la cookie de la reserva (mismo nombre y path) con maxAge hasta pago_vence_en + 1 hora.
3. En la acción 'cancelar' del endpoint existente: si la reserva tiene un pago en estado 'creado' o 'pendiente' (consultar pagos_matricula con service_role), responder 409 y no cancelar.
4. MatriculaClient.tsx, etapa 'pago': reemplazar el aviso de Transbank por el resumen (cinco ramos con horario y monto) y un botón "Pagar con Flow" que llama al endpoint y hace window.location.assign(redirectUrl). Deshabilitar el botón mientras la solicitud está en curso. El monto lo pasa src/app/matricula/page.tsx (componente de servidor) leyendo MATRICULA_MONTO_CLP. Con un pago en curso, ocultar "Cancelar" y explicar que la reserva se libera sola si no se paga. Ojo: FLOW_STORAGE_KEY en ese archivo es del "flujo" de matrícula, no de Flow; no lo reutilices para pagos.

No implementes aún la confirmación ni el retorno (Fase 5b). No toques funciones SQL, login ni admin.
Criterios: en el sandbox, "Pagar con Flow" abre el checkout con el monto correcto; en Supabase hay una fila en pagos_matricula con flow_token y la reserva queda 'pago_pendiente'; pulsar "Pagar" otra vez reutiliza la misma orden; npm run build sin errores. Informe y tabla de avance al terminar.
```

### Fase 5b — Confirmación, retorno y resultado · Copilot

```text
Lee AGENTS.md y docs/desarrollo/hoja-ruta-pagos-flow.md (sección 3 y Fase 5b). Implementa SOLO la Fase 5b. Plan antes de editar.

1. Crear src/lib/server/pagos-flow.ts con sincronizarPagoFlow(token):
   - obtenerEstadoPago(token); validar que commerceOrder sea UUID.
   - rpc('aplicar_estado_pago_flow', { p_pago_id: commerceOrder, p_flow_token: token, p_flow_order: flowOrder, p_estado_flow: status, p_monto: amount, p_respuesta: { status, amount, flowOrder, requestDate, paymentData: { date, media } } }). Guardar solo esos campos.
   - Si requiere_cuenta === true, llamar a crearCuentaAlumno(reserva). En esta fase es un stub que solo hace console.info (se implementa en la Fase 6).
   - Devolver { resultado, pagoId: commerceOrder }.
2. POST src/app/api/pagos/flow/confirmacion/route.ts: la llama Flow de servidor a servidor con application/x-www-form-urlencoded y el campo token. SIN isSameOriginRequest y SIN cookies. token = (await request.formData()).get('token'); si falta → 400. sincronizarPagoFlow; responder 200 con texto 'OK' en menos de 15 s. Si falla: console.error y 500.
3. src/app/api/pagos/flow/retorno/route.ts: Flow redirige el NAVEGADOR con un POST de formulario que trae token. Aceptar POST (y GET con ?token= por compatibilidad). No depender de cookies. Intentar sincronizarPagoFlow (si falla, seguir) y responder NextResponse.redirect(new URL('/matricula/resultado?pago=' + pagoId, process.env.APP_BASE_URL), 303).
4. GET src/app/api/pagos/flow/estado/route.ts?pago=<uuid>: leer pagos_matricula y matriculas_alumno con service_role y devolver solo { estado, cuenta_lista }. Si el estado es 'creado' o 'pendiente', hay flow_token y updated_at tiene más de 5 s, volver a sincronizar. Si es 'pagado' y no hay cuenta, reintentar crearCuentaAlumno. Cache-Control: no-store.
5. Página src/app/matricula/resultado (servidor + componente cliente): consulta /api/pagos/flow/estado cada 3 s, máximo 2 minutos, y muestra:
   - pagado y cuenta lista: "¡Matrícula confirmada! Revisa el correo de la cuenta del alumno para crear su contraseña."
   - pagado sin cuenta: "Pago recibido. Estamos creando la cuenta del alumno…"
   - creado/pendiente: "Esperando la confirmación de Flow…"; al agotar el tiempo: "Si no completaste el pago, vuelve a la matrícula para intentarlo mientras tu reserva siga vigente."
   - rechazado/anulado: "El pago no se completó." + botón a /matricula (la reserva sigue vigente hasta su vencimiento).
   - requiere_revision: "Recibimos tu pago, pero necesitamos revisarlo. Te contactaremos."
   Al llegar a 'pagado', limpiar el estado local de matrícula (localStorage). En /matricula, si se recupera una reserva 'confirmada', mostrar ese aviso en vez de volver a la selección.

Reglas: nunca confiar en estado o monto enviados por el navegador; siempre /payment/getStatus. No sumar inscritos_count. No tocar SQL, login ni admin.
Criterios: en el sandbox, un pago aprobado deja pagos_matricula.estado = 'pagado' y la reserva 'confirmada'; un rechazo deja 'rechazado' y permite reintentar sin alargar el contador; recargar la página de resultado no duplica nada; enviar dos veces la confirmación con el mismo token no cambia nada; npm run build sin errores. Informe y tabla de avance al terminar.
```

### Fase 6 — Cuenta del alumno · Copilot

```text
Lee AGENTS.md y docs/desarrollo/hoja-ruta-pagos-flow.md (sección 3 y Fase 6). Implementa SOLO la Fase 6. Plan antes de editar.

1. En src/lib/server/pagos-flow.ts implementar crearCuentaAlumno(reservaId):
   - Si ya existe una fila en matriculas_alumno para la reserva, terminar (idempotente).
   - Leer email_cuenta y nombre_alumno de datos_matricula (service_role).
   - getSupabaseAdminClient().auth.admin.inviteUserByEmail(email_cuenta, { data: { full_name: nombre_alumno }, redirectTo: APP_BASE_URL + '/cuenta/activar' }).
   - Si responde que el correo ya existe (otro proceso lo creó al mismo tiempo), obtener el id con rpc('id_usuario_por_email', { p_email: email_cuenta }).
   - rpc('completar_cuenta_alumno', { p_reserva_id, p_usuario_id }) crea el perfil 'alumno' y une la matrícula. Si devuelve false o falla: console.error con el id de la reserva (sin datos personales) y no reintentar en bucle.
2. Página src/app/cuenta/activar (cliente): el enlace de invitación trae la sesión en la URL; usar getSupabaseClient() (la detecta), pedir contraseña nueva (mínimo 8 caracteres, repetirla), supabase.auth.updateUser({ password }) y redirigir a /alumno. Si el enlace expiró o trae error: "El enlace ya no es válido. Pide uno nuevo a la escuela."
3. No crear usuarios desde el navegador ni con signUp. No tocar login ni admin.
Criterios: tras un pago aprobado en el sandbox llega la invitación; el enlace permite crear la contraseña; en Supabase existen el usuario en Auth, el perfil con rol 'alumno' y la fila en matriculas_alumno. Repetir la confirmación no crea otro usuario. npm run build sin errores. Informe y tabla de avance al terminar.
```

### Fase 7 — Pruebas en el sandbox ("pruebas falsas") · A mano

Son pagos reales del flujo con dinero ficticio. Hazlas en el Preview de Vercel con las claves del sandbox.

**Datos de prueba de Flow (Chile):** tarjeta `4051 8856 0044 6623`, vencimiento `11/27`, CVV `123`. Si aparece una simulación del banco: RUT `11111111-1`, clave `123`.

**RUT válidos para inventar alumnos:** `12345678-5`, `7654321-6`, `22222222-2`, `33333333-3`, `13131313-6`, `14141414-3`, `15151515-0`, `16161616-8`, `12345679-3`, `11111112-K`. Cada alumno de prueba necesita un RUT distinto (un alumno no se matricula dos veces).

Sugerencia: crea un nivel de prueba (por ejemplo "Prueba") con sus cinco bloques para no gastar cupos reales. Antes de abrir la matrícula real hay que borrar lo de prueba (pídeme el script cuando llegues ahí).

| # | Prueba | Qué debe pasar |
|---|---|---|
| 1 | Pago aprobado | Resultado "Matrícula confirmada"; pago `pagado`; reserva `confirmada`; llega la invitación. |
| 2 | Activar la cuenta e iniciar sesión | Crea la contraseña; entra a `/alumno` (después de la Fase 8). |
| 3 | Anular o rechazar en el checkout de Flow | Mensaje "El pago no se completó"; puedes reintentar y el contador **no** se reinicia. |
| 4 | Doble clic en "Pagar" | Una sola orden vigente en `pagos_matricula`. |
| 5 | Recargar el resultado / volver atrás | Sin pagos ni cuentas duplicadas. |
| 6 | Confirmación repetida | `curl -X POST -d "token=<token>" <APP_BASE_URL>/api/pagos/flow/confirmacion` (el token está en `pagos_matricula.flow_token`; agrega el parámetro de bypass si es Preview) → nada cambia. |
| 7 | No pagar y esperar | A los ~8 min Flow no deja pagar; a los 10 min la reserva expira y los cupos vuelven. |
| 8 | Cupos | Tras un pago aprobado, la disponibilidad descuenta 1 cupo en cada ramo elegido. |
| 9 | Seguridad | Con la sesión del alumno no se pueden leer otras tablas ni ver perfiles ajenos. |

Consulta para revisar cada prueba (solo lectura):

```sql
select r.created_at, r.nivel, r.estado as reserva, p.estado as pago, p.motivo,
       (m.alumno_id is not null) as cuenta_unida
from public.reservas_matricula r
left join public.pagos_matricula p on p.reserva_id = r.id
left join public.matriculas_alumno m on m.reserva_id = r.id
order by r.created_at desc
limit 10;
```

### Fase 8 — Panel del alumno: "Mis clases" · Copilot

Conviene hacerlo **después de la primera prueba aprobada**: así ya existe un alumno de prueba con clases. Si quieres adelantarlo, la página puede programarse mostrando el estado vacío.

```text
Lee AGENTS.md y docs/desarrollo/hoja-ruta-pagos-flow.md (Fase 8). Implementa SOLO la Fase 8. Plan antes de editar.

1. src/app/login/page.tsx: cambio mínimo. Si el rol es 'alumno', router.replace('/alumno') en vez del mensaje "todavía no tiene una página". El rol 'docente' queda igual.
2. Crear src/app/alumno/page.tsx (cliente, mismo patrón de verificación que src/app/admin/ramos/page.tsx): sin sesión → /login; leer el propio perfil y, si el rol no es 'alumno', mostrar un aviso y "Cerrar sesión".
3. Cargar las clases con getSupabaseClient().rpc('mis_clases'): devuelve nivel, asignatura, horario y profesor, ya filtrados por el usuario conectado. Una tarjeta por ramo con asignatura, horario y nivel. Mostrar el profesor SOLO si no es null (regla del proyecto). Estado vacío: "Aún no tienes clases asignadas." Botón "Cerrar sesión".
4. Ordenar por día y hora (la etiqueta tiene el formato "Lunes 09:00 - 10:30"; reutiliza la lógica de getTramoHorario).
5. Solo esta vista: nada de materiales, notas ni asistencia.
Criterios: el alumno de prueba ve sus cinco clases; otro alumno no ve clases ajenas; un admin que entra a /alumno no ve datos de alumnos; se ve bien en móvil y escritorio; npm run build sin errores. Informe y tabla de avance al terminar.
```

### Fase 9 — Paso a producción · A mano

1. Cuenta de Flow de producción verificada (puede tardar; conviene iniciarla pronto) y sus claves en el entorno **Production** de Vercel, con `FLOW_API_URL=https://www.flow.cl/api`.
2. Medios de pago inmediatos también en producción.
3. SMTP funcionando, plantilla en español y URL de `/cuenta/activar` del dominio real en Supabase.
4. Borrar los datos de prueba (script aparte).
5. Una matrícula real de punta a punta antes de anunciarla.

Pendiente opcional: tarea programada diaria (Vercel Cron) que llame `expirar_reservas_vencidas()` y `limpiar_datos_no_confirmados()`.

---

## 5. Lo que no se debe hacer

- Sumar `inscritos_count` al confirmar un pago (contaría doble).
- Confiar en el monto o en el estado que vengan del navegador: siempre `/payment/getStatus`.
- Usar `isSameOriginRequest` o cookies en las rutas que llama Flow (`/confirmacion`, `/retorno`).
- Exponer `FLOW_SECRET_KEY` o `SUPABASE_SERVICE_ROLE_KEY` al navegador (sin `NEXT_PUBLIC_`).
- Aplicar la migración local antigua o modificar las funciones de reserva existentes.
- Crear cuentas de alumno antes de la Fase 1.

---

## 6. Tabla de avance

| Fase | Requisito | Archivos | Implementado | Verificado |
|---|---|---|---|---|
| 1 | RLS en `profiles` | `3_seguridad_profiles.sql` (Supabase) | No | No |
| 2 | Tablas y funciones de pago | `4_pagos_flow_y_cuenta_alumno.sql` (Supabase) | No | Probado en copia local (55 verificaciones) |
| 3 | Flow sandbox, variables, Vercel, Supabase Auth | Paneles | No | No |
| 4 | Ficha y documentos (4a/4b) | `src/app/matricula/MatriculaClient.tsx`; `src/app/api/matricula/reservas/[id]/route.ts`; `src/app/api/matricula/reservas/[id]/datos/route.ts`; `src/app/api/matricula/reservas/[id]/documentos/route.ts` | Sí | Build OK; integración Supabase pendiente |
| 5a | Cliente Flow e inicio del pago | `src/lib/server/flow.ts`; `src/lib/server/flow.test.mjs`; `src/app/api/matricula/reservas/[id]/pago/route.ts`; `src/app/matricula/MatriculaClient.tsx` | Sí | Prueba de firma OK; `npm run build` OK con recomendación de seguridad de Next.js; sandbox pendiente |
| 5b | Confirmación, retorno y resultado | Pendiente | No | No |
| 6 | Cuenta del alumno | Pendiente | No | No |
| 7 | Pruebas en sandbox | — | No | No |
| 8 | Panel "Mis clases" | Pendiente | No | No |
| 9 | Producción | Paneles | No | No |
