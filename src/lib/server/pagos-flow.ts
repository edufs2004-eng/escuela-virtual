import 'server-only'
import { obtenerEstadoPago } from '@/lib/server/flow'
import { enviarCorreo } from '@/lib/server/correo'
import { esUuid } from '@/lib/server/matricula-reservas'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'

interface FlowPaymentStatus {
  commerceOrder: string
  status: number
  amount: number
  flowOrder: number | string
  requestDate: string
  paymentData: {
    date: string | null
    media: string | null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function firstRow(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)
}

function getUuid(value: unknown): string | null {
  const result = firstRow(value)
  if (esUuid(result)) return result
  if (!isRecord(result)) return null

  for (const key of ['id_usuario_por_email', 'usuario_id', 'id']) {
    if (esUuid(result[key])) return result[key]
  }
  return null
}

function esCorreoExistente(error: { code?: string; message: string }) {
  return error.code === 'email_exists'
    || error.code === 'user_already_exists'
    || /already\s+(been\s+)?(registered|exists)|user\s+already\s+registered/i.test(error.message)
}

function registrarFalloAcceso(evento: string, reservaId: string, code?: string) {
  console.error(evento, {
    reservaId,
    ...(code ? { code } : {}),
  })
}

async function registrarResultadoEnvio(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  reservaId: string,
  enviado: boolean,
) {
  const evento = enviado
    ? 'confirmar_envio_acceso_fallo'
    : 'confirmar_fallo_envio_acceso_fallo'

  try {
    const { data, error } = await supabase.rpc('confirmar_envio_acceso', {
      p_reserva_id: reservaId,
      p_enviado: enviado,
    })

    if (error || data !== true) {
      registrarFalloAcceso(evento, reservaId, error?.code)
    }
  } catch {
    registrarFalloAcceso(evento, reservaId)
  }
}

function crearUrlActivacion(hashedToken: string) {
  const configuredBaseUrl = process.env.APP_BASE_URL
  if (!configuredBaseUrl) throw new Error('Falta configurar APP_BASE_URL.')

  const appBaseUrl = new URL(configuredBaseUrl)
  if (!['http:', 'https:'].includes(appBaseUrl.protocol)) {
    throw new Error('APP_BASE_URL debe usar HTTP o HTTPS.')
  }

  const activationUrl = new URL('/cuenta/activar', appBaseUrl)
  activationUrl.searchParams.set('token_hash', hashedToken)
  activationUrl.searchParams.set('type', 'recovery')
  return activationUrl.toString()
}

function construirCorreoAcceso({
  apoderadoNombre,
  estudianteNombre,
  estudianteEmail,
  nivel,
  activationUrl,
}: {
  apoderadoNombre: string
  estudianteNombre: string
  estudianteEmail: string
  nivel: string
  activationUrl: string
}) {
  const safeApoderado = escapeHtml(apoderadoNombre)
  const safeEstudiante = escapeHtml(estudianteNombre)
  const safeEmail = escapeHtml(estudianteEmail)
  const safeNivel = escapeHtml(nivel)
  const safeActivationUrl = escapeHtml(activationUrl)
  const subjectName = estudianteNombre.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()

  return {
    subject: `Crea la contraseña de ${subjectName} – Colegio Virtual Esencia`,
    html: [
      `<p>Hola ${safeApoderado},</p>`,
      `<p>La matrícula de ${safeEstudiante} en ${safeNivel} está confirmada.</p>`,
      `<p><a href="${safeActivationUrl}">Crear contraseña</a></p>`,
      `<p><strong>El usuario para iniciar sesión es el correo del estudiante: ${safeEmail}</strong></p>`,
      '<p>El enlace vence en 24 horas y sirve una sola vez. Si vence, escríbenos y te enviaremos otro.</p>',
      '<p>Si no reconoces esta matrícula, ignora este correo.</p>',
    ].join(''),
    text: [
      `Hola ${apoderadoNombre},`,
      '',
      `La matrícula de ${estudianteNombre} en ${nivel} está confirmada.`,
      '',
      `Crear contraseña: ${activationUrl}`,
      '',
      `El usuario para iniciar sesión es el correo del estudiante: ${estudianteEmail}`,
      '',
      'El enlace vence en 24 horas y sirve una sola vez. Si vence, escríbenos y te enviaremos otro.',
      '',
      'Si no reconoces esta matrícula, ignora este correo.',
    ].join('\n'),
  }
}

function parseFlowStatus(value: unknown): FlowPaymentStatus {
  if (!isRecord(value)) {
    throw new Error('Flow devolvió un estado de pago inválido.')
  }

  const status = typeof value.status === 'number'
    ? value.status
    : typeof value.status === 'string' && /^\d+$/.test(value.status)
      ? Number(value.status)
      : Number.NaN
  const amount = typeof value.amount === 'number'
    ? value.amount
    : typeof value.amount === 'string' && /^\d+$/.test(value.amount)
      ? Number(value.amount)
      : Number.NaN
  const paymentData = isRecord(value.paymentData) ? value.paymentData : {}

  if (
    !esUuid(value.commerceOrder)
    || ![1, 2, 3, 4].includes(status)
    || !Number.isSafeInteger(amount)
    || amount <= 0
    || !(
      typeof value.flowOrder === 'number'
      || typeof value.flowOrder === 'string'
    )
    || typeof value.requestDate !== 'string'
  ) {
    throw new Error('Flow devolvió datos de pago incompletos o inválidos.')
  }

  return {
    commerceOrder: value.commerceOrder,
    status,
    amount,
    flowOrder: value.flowOrder,
    requestDate: value.requestDate,
    paymentData: {
      date: optionalText(paymentData.date),
      media: optionalText(paymentData.media),
    },
  }
}

export async function procesarAccesoAlumno(reservaId: string): Promise<void> {
  if (!esUuid(reservaId)) {
    console.error('No se pudo procesar el acceso: identificador de reserva inválido.')
    return
  }

  const supabase = getSupabaseAdminClient()
  const { data: accountData, error: accountError } = await supabase.rpc('datos_cuenta_alumno', {
    p_reserva_id: reservaId,
  })

  if (accountError) {
    registrarFalloAcceso('datos_cuenta_alumno_fallo', reservaId, accountError.code)
    return
  }

  const account = firstRow(accountData)
  if (
    !isRecord(account)
    || typeof account.estudiante_email !== 'string'
    || !account.estudiante_email
    || typeof account.estudiante_nombre !== 'string'
    || !account.estudiante_nombre
    || (account.alumno_id !== null && !esUuid(account.alumno_id))
  ) {
    registrarFalloAcceso('datos_cuenta_alumno_invalidos', reservaId)
    return
  }

  const [guardianQuery, reservationQuery] = await Promise.all([
    supabase
      .from('datos_matricula')
      .select('apoderado_nombre, apoderado_email')
      .eq('reserva_id', reservaId)
      .maybeSingle(),
    supabase
      .from('reservas_matricula')
      .select('nivel')
      .eq('id', reservaId)
      .maybeSingle(),
  ])

  if (guardianQuery.error || reservationQuery.error) {
    registrarFalloAcceso(
      'datos_correo_acceso_fallo',
      reservaId,
      guardianQuery.error?.code ?? reservationQuery.error?.code,
    )
    return
  }

  const guardian = guardianQuery.data
  const reservation = reservationQuery.data
  if (
    !guardian
    || typeof guardian.apoderado_nombre !== 'string'
    || typeof guardian.apoderado_email !== 'string'
    || !reservation
    || typeof reservation.nivel !== 'string'
  ) {
    registrarFalloAcceso('datos_correo_acceso_invalidos', reservaId)
    return
  }

  let userId = account.alumno_id
  if (userId === null) {
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email: account.estudiante_email,
      email_confirm: true,
      user_metadata: { full_name: account.estudiante_nombre },
    })

    if (createError) {
      if (!esCorreoExistente(createError)) {
        registrarFalloAcceso('crear_usuario_alumno_fallo', reservaId, createError.code)
        return
      }

      const { data: existingUserId, error: existingUserError } = await supabase.rpc(
        'id_usuario_por_email',
        { p_email: account.estudiante_email },
      )
      if (existingUserError) {
        registrarFalloAcceso('buscar_usuario_alumno_fallo', reservaId, existingUserError.code)
        return
      }
      userId = getUuid(existingUserId)
    } else {
      userId = created.user?.id ?? null
    }

    if (!esUuid(userId)) {
      registrarFalloAcceso('id_usuario_alumno_invalido', reservaId)
      return
    }

    const { data: completed, error: completeError } = await supabase.rpc(
      'completar_cuenta_alumno',
      {
        p_reserva_id: reservaId,
        p_usuario_id: userId,
      },
    )

    if (completeError || completed !== true) {
      console.error('cuenta_alumno_conflicto', reservaId)
      return
    }
  }

  const { data: claimData, error: claimError } = await supabase.rpc('reclamar_envio_acceso', {
    p_reserva_id: reservaId,
  })
  if (claimError) {
    registrarFalloAcceso('reclamar_envio_acceso_fallo', reservaId, claimError.code)
    return
  }

  const claim = firstRow(claimData)
  if (
    claim === null
    || claim === undefined
    || claim === false
    || (isRecord(claim) && claim.reclamado === false)
  ) {
    return
  }

  try {
    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'recovery',
      email: account.estudiante_email,
    })
    if (linkError) throw linkError

    const hashedToken = linkData.properties?.hashed_token
    if (!hashedToken) throw new Error('Supabase no generó el enlace de recuperación.')

    const email = construirCorreoAcceso({
      apoderadoNombre: guardian.apoderado_nombre,
      estudianteNombre: account.estudiante_nombre,
      estudianteEmail: account.estudiante_email,
      nivel: reservation.nivel,
      activationUrl: crearUrlActivacion(hashedToken),
    })

    await enviarCorreo({
      to: guardian.apoderado_email,
      subject: email.subject,
      html: email.html,
      text: email.text,
    })
  } catch {
    await registrarResultadoEnvio(supabase, reservaId, false)
    registrarFalloAcceso('correo_acceso_fallo', reservaId)
    return
  }

  await registrarResultadoEnvio(supabase, reservaId, true)
}

export async function sincronizarPagoFlow(token: string): Promise<{
  resultado: unknown
  pagoId: string
}> {
  const normalizedToken = token.trim()
  if (!normalizedToken || normalizedToken.length > 512) {
    throw new Error('El token de pago de Flow no es válido.')
  }

  const flowStatus = parseFlowStatus(await obtenerEstadoPago(normalizedToken))
  const supabase = getSupabaseAdminClient()
  const { data, error } = await supabase.rpc('aplicar_estado_pago_flow', {
    p_pago_id: flowStatus.commerceOrder,
    p_flow_token: normalizedToken,
    p_flow_order: flowStatus.flowOrder,
    p_estado_flow: flowStatus.status,
    p_monto: flowStatus.amount,
    p_respuesta: {
      status: flowStatus.status,
      amount: flowStatus.amount,
      flowOrder: flowStatus.flowOrder,
      requestDate: flowStatus.requestDate,
      paymentData: flowStatus.paymentData,
    },
  })

  if (error) {
    throw new Error(`Falló aplicar_estado_pago_flow (${error.code}).`)
  }

  const result = firstRow(data)
  if (
    !isRecord(result)
    || !('resultado' in result)
    || typeof result.requiere_cuenta !== 'boolean'
  ) {
    throw new Error('aplicar_estado_pago_flow devolvió una respuesta inválida.')
  }

  if (result.requiere_cuenta) {
    if (!esUuid(result.reserva)) {
      throw new Error('aplicar_estado_pago_flow devolvió una reserva inválida.')
    }
    try {
      await procesarAccesoAlumno(result.reserva)
    } catch {
      registrarFalloAcceso('procesar_acceso_alumno_fallo', result.reserva)
    }
  }

  return {
    resultado: result.resultado,
    pagoId: flowStatus.commerceOrder,
  }
}
