import 'server-only'
import { obtenerEstadoPago } from '@/lib/server/flow'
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

export async function procesarAccesoAlumno(reserva: string): Promise<void> {
  console.info('El procesamiento de acceso de alumno queda pendiente de la Fase 6.', {
    reservaId: reserva,
  })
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
    await procesarAccesoAlumno(result.reserva)
  }

  return {
    resultado: result.resultado,
    pagoId: flowStatus.commerceOrder,
  }
}
