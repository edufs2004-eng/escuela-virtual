import { NextResponse } from 'next/server'
import { esUuid } from '@/lib/server/matricula-reservas'
import {
  procesarAccesoAlumno,
  sincronizarPagoFlow,
} from '@/lib/server/pagos-flow'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'

const ESTADOS_PAGO = new Set([
  'creado',
  'pendiente',
  'pagado',
  'rechazado',
  'anulado',
  'requiere_revision',
  'devuelto',
  'error_creacion',
])

interface EstadoPago {
  estado: string
  cuenta_lista: boolean
  acceso_enviado: boolean
}

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEstadoPago(value: unknown): EstadoPago {
  const row = Array.isArray(value) ? value[0] : value
  if (
    !isRecord(row)
    || typeof row.estado !== 'string'
    || !ESTADOS_PAGO.has(row.estado)
    || typeof row.cuenta_lista !== 'boolean'
    || typeof row.acceso_enviado !== 'boolean'
  ) {
    throw new Error('estado_pago_matricula devolvió una respuesta inválida.')
  }

  return {
    estado: row.estado,
    cuenta_lista: row.cuenta_lista,
    acceso_enviado: row.acceso_enviado,
  }
}

async function consultarEstadoPago(pagoId: string): Promise<EstadoPago> {
  const supabase = getSupabaseAdminClient()
  const { data, error } = await supabase.rpc('estado_pago_matricula', {
    p_pago_id: pagoId,
  })
  if (error) throw new Error(`Falló estado_pago_matricula (${error.code}).`)
  return parseEstadoPago(data)
}

export async function GET(request: Request) {
  const pagoId = new URL(request.url).searchParams.get('pago')
  if (!esUuid(pagoId)) {
    return respuestaJson({ error: 'El identificador del pago no es válido.' }, 400)
  }

  try {
    const supabase = getSupabaseAdminClient()
    const { data: payment, error: paymentError } = await supabase
      .from('pagos_matricula')
      .select('flow_token, updated_at, reserva_id')
      .eq('id', pagoId)
      .maybeSingle()

    if (paymentError) {
      console.error('Falló la consulta interna del pago:', { code: paymentError.code })
      return respuestaJson({ error: 'No se pudo consultar el pago.' }, 502)
    }
    if (!payment) {
      return respuestaJson({ error: 'El pago indicado no existe.' }, 404)
    }

    let estadoPago = await consultarEstadoPago(pagoId)
    const actualizadoMs = Date.parse(payment.updated_at)
    const requiereSincronizacion = ['creado', 'pendiente'].includes(estadoPago.estado)
      && typeof payment.flow_token === 'string'
      && Number.isFinite(actualizadoMs)
      && Date.now() - actualizadoMs > 5000

    if (requiereSincronizacion) {
      try {
        await sincronizarPagoFlow(payment.flow_token)
        estadoPago = await consultarEstadoPago(pagoId)
      } catch (error) {
        console.error('No se pudo actualizar el estado de pago desde Flow:', {
          message: error instanceof Error ? error.message : 'Error desconocido.',
        })
        return respuestaJson({ error: 'No se pudo actualizar el estado del pago.' }, 502)
      }
    }

    if (
      estadoPago.estado === 'pagado'
      && (!estadoPago.cuenta_lista || !estadoPago.acceso_enviado)
    ) {
      if (!esUuid(payment.reserva_id)) {
        console.error('El pago no tiene un identificador de reserva válido.')
        return respuestaJson({ error: 'No se pudo procesar el acceso del estudiante.' }, 502)
      }
      try {
        await procesarAccesoAlumno(payment.reserva_id)
      } catch {
        console.error('procesar_acceso_alumno_fallo', {
          reservaId: payment.reserva_id,
        })
      }
    }

    if (!esUuid(payment.reserva_id)) {
      console.error('El pago no tiene un identificador de reserva válido.')
      return respuestaJson({ error: 'No se pudo consultar la reserva del pago.' }, 502)
    }

    return respuestaJson({ ...estadoPago, reserva_id: payment.reserva_id })
  } catch (error) {
    console.error('Error al consultar el estado del pago:', {
      message: error instanceof Error ? error.message : 'Error desconocido.',
    })
    return respuestaJson({ error: 'No se pudo consultar el pago.' }, 502)
  }
}
