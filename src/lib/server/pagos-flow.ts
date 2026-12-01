import 'server-only'
import { after } from 'next/server'
import { obtenerEstadoPago } from '@/lib/server/flow'
import { enviarCorreo, type AdjuntoCorreo } from '@/lib/server/correo'
import { esUuid } from '@/lib/server/matricula-reservas'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'
import { correoPagoConfirmado } from '@/lib/server/plantillas-correo'
import { datosContrato, obtenerDatosDocumentos } from '@/lib/server/datos-documentos'
import { generarContratoPdf, nombreArchivoContrato } from '@/lib/server/contrato-pdf'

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

function motivoCorreo(error: unknown): string {
  if (!(error instanceof Error)) return 'Error desconocido'
  if (error.message === 'Falta configurar el servicio de correo.') return error.message
  const resendError = error.message.match(/^Resend (\d{3}) ([^:]+):/)
  if (resendError) return `Resend ${resendError[1]} ${resendError[2]}`
  return error.name || 'Error desconocido'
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
    const estudianteNombre = account.estudiante_nombre
    const estudianteEmail = account.estudiante_email

    after(async () => {
      try {
        // Contrato PDF con los datos de la matrícula. Si algo falla, el correo
        // de pago confirmado sale igual (sin adjunto) y queda registrado.
        const adjuntos: AdjuntoCorreo[] = []
        const documentos = await obtenerDatosDocumentos(supabase, reservaId)
        const contrato = documentos ? datosContrato(documentos) : null
        if (contrato) {
          try {
            adjuntos.push({
              filename: nombreArchivoContrato(contrato),
              content: generarContratoPdf(contrato),
            })
          } catch (error) {
            console.error('contrato_pdf_fallo', {
              reservaId,
              motivo: error instanceof Error ? error.name : 'desconocido',
            })
          }
        } else {
          console.error('contrato_pdf_sin_datos', { reservaId })
        }

        const email = correoPagoConfirmado({
          apoderadoNombre: guardian.apoderado_nombre,
          estudianteNombre,
          nivel: reservation.nivel,
          estudianteEmail,
          pago: documentos?.pago
            ? {
                monto: documentos.pago.monto,
                flowOrder: documentos.pago.flowOrder,
                fecha: documentos.pago.pagadoEn,
              }
            : null,
          conContrato: adjuntos.length > 0,
        })

        await enviarCorreo({
          to: guardian.apoderado_email,
          subject: email.subject,
          html: email.html,
          text: email.text,
          attachments: adjuntos,
        })
        await registrarResultadoEnvio(supabase, reservaId, true)
      } catch (error) {
        await registrarResultadoEnvio(supabase, reservaId, false)
        console.error('correo_acceso_fallo', {
          reservaId,
          motivo: motivoCorreo(error),
        })
      }
    })
  } catch {
    await registrarResultadoEnvio(supabase, reservaId, false)
    console.error('correo_acceso_fallo', {
      reservaId,
      motivo: 'No se pudo programar el correo de pago confirmado.',
    })
    return
  }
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
