import { NextResponse } from 'next/server'
import {
  procesarAccesoAlumno,
  sincronizarPagoFlow,
} from '@/lib/server/pagos-flow'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'

export const maxDuration = 60

const DOCUMENTS_BUCKET = 'documentos-matricula'
const PAGOS_LIMIT = 20
const ACCESOS_LIMIT = 20
const LIMPIEZAS_LIMIT = 50
const MAX_CONCURRENCY = 5

interface MaintenanceCounts {
  reservas_expiradas: number
  pagos_consultados: number
  pagos_sincronizados: number
  pagos_con_error: number
  accesos_consultados: number
  accesos_intentados: number
  accesos_con_error: number
  reservas_consultadas: number
  reservas_limpiadas: number
  archivos_eliminados: number
  errores: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getErrorCode(error: unknown): string | undefined {
  return isRecord(error) && typeof error.code === 'string'
    ? error.code
    : undefined
}

function recordError(step: string, error: unknown) {
  console.error(`Cron de mantenimiento: ${step}`, {
    ...(getErrorCode(error) ? { code: getErrorCode(error) } : {}),
  })
}

function createCounts(): MaintenanceCounts {
  return {
    reservas_expiradas: 0,
    pagos_consultados: 0,
    pagos_sincronizados: 0,
    pagos_con_error: 0,
    accesos_consultados: 0,
    accesos_intentados: 0,
    accesos_con_error: 0,
    reservas_consultadas: 0,
    reservas_limpiadas: 0,
    archivos_eliminados: 0,
    errores: 0,
  }
}

function readCount(value: unknown): number | null {
  const count = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : Number.NaN
  return Number.isSafeInteger(count) && count >= 0 ? count : null
}

function rowsWithinLimit(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error('La función de mantenimiento no devolvió una lista.')
  }
  return value.slice(0, limit)
}

async function forEachLimited<T>(
  items: T[],
  callback: (item: T) => Promise<void>,
) {
  let nextIndex = 0
  const workers = Array.from(
    { length: Math.min(MAX_CONCURRENCY, items.length) },
    async () => {
      while (nextIndex < items.length) {
        const index = nextIndex
        nextIndex += 1
        await callback(items[index])
      }
    },
  )

  await Promise.all(workers)
}

function jsonCounts(counts: MaintenanceCounts, status = 200) {
  return NextResponse.json(counts, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return new Response(null, { status: 401 })
  }

  const counts = createCounts()
  let supabase: ReturnType<typeof getSupabaseAdminClient>
  try {
    supabase = getSupabaseAdminClient()
  } catch {
    console.error('Cron de mantenimiento: no se pudo inicializar Supabase.')
    counts.errores += 1
    return jsonCounts(counts, 503)
  }

  try {
    const { data, error } = await supabase.rpc('expirar_reservas_vencidas')
    if (error) throw error

    const expiredCount = readCount(data)
    if (expiredCount === null) {
      throw new Error('expirar_reservas_vencidas devolvió un conteo inválido.')
    }
    counts.reservas_expiradas = expiredCount
  } catch (error) {
    recordError('expirar_reservas_vencidas', error)
    counts.errores += 1
  }

  try {
    const { data, error } = await supabase.rpc('pagos_por_sincronizar', {
      p_limite: PAGOS_LIMIT,
    })
    if (error) throw error

    const payments = rowsWithinLimit(data, PAGOS_LIMIT)
    counts.pagos_consultados = payments.length
    await forEachLimited(payments, async (payment) => {
      if (!isRecord(payment) || typeof payment.flow_token !== 'string' || !payment.flow_token) {
        counts.pagos_con_error += 1
        counts.errores += 1
        console.error('Cron de mantenimiento: fila de pago inválida.')
        return
      }

      try {
        await sincronizarPagoFlow(payment.flow_token)
        counts.pagos_sincronizados += 1
      } catch (error) {
        recordError('sincronizar_pago_flow', error)
        counts.pagos_con_error += 1
        counts.errores += 1
      }
    })
  } catch (error) {
    recordError('pagos_por_sincronizar', error)
    counts.errores += 1
  }

  try {
    const { data, error } = await supabase.rpc('reservas_pendientes_de_acceso', {
      p_limite: ACCESOS_LIMIT,
    })
    if (error) throw error

    const reservations = rowsWithinLimit(data, ACCESOS_LIMIT)
    counts.accesos_consultados = reservations.length
    await forEachLimited(reservations, async (reservation) => {
      const reservaId = isRecord(reservation) ? reservation.reserva_id : null
      if (typeof reservaId !== 'string' || !reservaId) {
        counts.accesos_con_error += 1
        counts.errores += 1
        console.error('Cron de mantenimiento: fila de acceso inválida.')
        return
      }

      try {
        counts.accesos_intentados += 1
        await procesarAccesoAlumno(reservaId)
      } catch (error) {
        recordError('procesar_acceso_alumno', error)
        counts.accesos_con_error += 1
        counts.errores += 1
      }
    })
  } catch (error) {
    recordError('reservas_pendientes_de_acceso', error)
    counts.errores += 1
  }

  try {
    const { data, error } = await supabase.rpc('reservas_para_limpiar', {
      p_limite: LIMPIEZAS_LIMIT,
    })
    if (error) throw error

    const reservations = rowsWithinLimit(data, LIMPIEZAS_LIMIT)
    counts.reservas_consultadas = reservations.length
    await forEachLimited(reservations, async (reservation) => {
      const reservaId = isRecord(reservation)
        ? reservation.reserva_id ?? reservation.id
        : null
      if (typeof reservaId !== 'string' || !reservaId) {
        counts.errores += 1
        console.error('Cron de mantenimiento: fila para limpiar inválida.')
        return
      }

      try {
        const { data: cleaned, error: cleanError } = await supabase.rpc(
          'limpiar_datos_reserva',
          { p_reserva_id: reservaId },
        )
        if (cleanError) throw cleanError
        if (cleaned !== true) return

        counts.reservas_limpiadas += 1
      } catch (error) {
        recordError('limpiar_datos_reserva', error)
        counts.errores += 1
        return
      }

      try {
        const { data: files, error: listError } = await supabase.storage
          .from(DOCUMENTS_BUCKET)
          .list(reservaId, { limit: 100 })
        if (listError) throw listError

        const paths = (files ?? [])
          .filter((file) => typeof file.name === 'string' && file.name.length > 0)
          .map((file) => `${reservaId}/${file.name}`)
        if (paths.length === 0) return

        const { data: removedFiles, error: removeError } = await supabase.storage
          .from(DOCUMENTS_BUCKET)
          .remove(paths)
        if (removeError) throw removeError
        counts.archivos_eliminados += removedFiles?.length ?? paths.length
      } catch (error) {
        recordError('limpiar_archivos_reserva', error)
        counts.errores += 1
      }
    })
  } catch (error) {
    recordError('reservas_para_limpiar', error)
    counts.errores += 1
  }

  return jsonCounts(counts)
}
