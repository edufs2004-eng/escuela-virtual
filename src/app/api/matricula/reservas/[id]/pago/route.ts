import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { crearOrdenPago, getFlowConfig } from '@/lib/server/flow'
import {
  esUuid,
  getReservaCookieName,
  isSameOriginRequest,
} from '@/lib/server/matricula-reservas'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'
import { evaluarEdad } from '@/lib/matricula/reglas-matricula'

interface RouteContext {
  params: Promise<{ id: string }>
}

interface PagoPreparado {
  pago_id: string
  pago_vence_en: string
  monto: number | string
  nivel: string
  email_pagador: string
  url_pago: string | null
  token_pago: string | null
  reutilizado: boolean
}

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function esPagoPreparado(value: unknown): value is PagoPreparado {
  if (typeof value !== 'object' || value === null) return false
  const row = value as Record<string, unknown>
  return esUuid(row.pago_id)
    && typeof row.pago_vence_en === 'string'
    && Number.isFinite(Date.parse(row.pago_vence_en))
    && (typeof row.monto === 'number' || typeof row.monto === 'string')
    && typeof row.nivel === 'string'
    && typeof row.email_pagador === 'string'
    && (typeof row.url_pago === 'string' || row.url_pago === null)
    && (typeof row.token_pago === 'string' || row.token_pago === null)
    && typeof row.reutilizado === 'boolean'
}

function anexarCookieReserva(
  response: NextResponse,
  reservaId: string,
  token: string,
  pagoVenceEn: string,
) {
  response.cookies.set(getReservaCookieName(reservaId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/api/matricula/reservas/${reservaId}`,
    maxAge: Math.max(0, Math.floor((Date.parse(pagoVenceEn) + 24 * 60 * 60 * 1000 - Date.now()) / 1000)),
  })
  return response
}

function obtenerUrlFlow(baseUrl: string, pathname: string, bypassSecret?: string) {
  const url = new URL(pathname, baseUrl)
  if (bypassSecret) {
    url.searchParams.set('x-vercel-protection-bypass', bypassSecret)
  }
  return url.toString()
}

function mensajeDeError(error: unknown) {
  return error instanceof Error ? error.message : 'No se pudo crear la orden de pago.'
}

export async function POST(request: Request, context: RouteContext) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const { id } = await context.params
  if (!esUuid(id)) {
    return respuestaJson({ error: 'La reserva indicada no es válida.' }, 400)
  }

  const cookieStore = await cookies()
  const token = cookieStore.get(getReservaCookieName(id))?.value
  if (!token || !esUuid(token)) {
    return respuestaJson({ error: 'No se encontró una sesión válida para esta reserva.' }, 401)
  }

  try {
    const supabase = getSupabaseAdminClient()
    const { data: resumenData, error: resumenError } = await supabase.rpc('resumen_matricula', {
      p_reserva_id: id,
      p_token_acceso: token,
    })
    if (resumenError) {
      if (resumenError.code === 'P0002') {
        return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
      }
      console.error('Falló resumen_matricula:', { code: resumenError.code })
      return respuestaJson({ error: 'No se pudo preparar el pago. Intenta nuevamente.' }, 502)
    }
    const resumen = Array.isArray(resumenData) ? resumenData[0] : resumenData
    if (!resumen) {
      return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
    }
    if (
      typeof resumen === 'object'
      && resumen !== null
      && typeof (resumen as Record<string, unknown>).nivel === 'string'
    ) {
      const resumenConNivel = resumen as Record<string, unknown> & { nivel: string }
      const datos = resumenConNivel.datos
      if (
        typeof datos === 'object'
        && datos !== null
        && !Array.isArray(datos)
        && typeof (datos as Record<string, unknown>).estudiante_fecha_nacimiento === 'string'
      ) {
        const fechaNacimiento = (datos as Record<string, unknown>).estudiante_fecha_nacimiento as string
        const resultadoEdad = evaluarEdad(resumenConNivel.nivel, fechaNacimiento)
        if (resultadoEdad.estado !== 'ok') {
          return respuestaJson({
            error: `${resultadoEdad.mensaje} Corrige la fecha en la ficha o cancela la reserva para elegir otro curso.`,
          }, 409)
        }
      }
    } else {
      console.error('Falló resumen_matricula:', { code: 'nivel_invalido' })
      return respuestaJson({ error: 'No se pudo preparar el pago. Intenta nuevamente.' }, 502)
    }

    getFlowConfig()
    const appBaseUrl = process.env.APP_BASE_URL
    if (!appBaseUrl) {
      return respuestaJson({ error: 'El servicio de pago no está configurado.' }, 503)
    }
    try {
      const base = new URL(appBaseUrl)
      if (!['http:', 'https:'].includes(base.protocol)) throw new Error()
    } catch {
      return respuestaJson({ error: 'El servicio de pago no está configurado.' }, 503)
    }

    const { data, error } = await supabase.rpc('preparar_pago_flow', {
      p_reserva_id: id,
      p_token_acceso: token,
    })

    if (error) {
      if (error.code === 'P0001') {
        return respuestaJson({ error: error.message }, 409)
      }
      if (error.code === 'P0002') {
        return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
      }
      console.error('Falló preparar_pago_flow:', { code: error.code })
      return respuestaJson({ error: 'No se pudo preparar el pago. Intenta nuevamente.' }, 502)
    }

    const prepared = Array.isArray(data) ? data[0] : data
    if (!esPagoPreparado(prepared)) {
      console.error('preparar_pago_flow devolvió una respuesta inválida.')
      return respuestaJson({ error: 'No se pudo preparar el pago. Intenta nuevamente.' }, 502)
    }

    const responseWithCookie = (response: NextResponse) =>
      anexarCookieReserva(response, id, token, prepared.pago_vence_en)

    if (prepared.reutilizado) {
      if (!prepared.url_pago || !prepared.token_pago) {
        console.error('preparar_pago_flow no devolvió la orden vigente.')
        return responseWithCookie(respuestaJson({
          error: 'No se pudo recuperar la orden de pago. Intenta nuevamente.',
        }, 502))
      }

      return responseWithCookie(respuestaJson({
        redirectUrl: `${prepared.url_pago}?token=${encodeURIComponent(prepared.token_pago)}`,
      }))
    }

    const amount = Number(prepared.monto)
    const timeout = Math.floor((Date.parse(prepared.pago_vence_en) - Date.now()) / 1000)
    if (!Number.isInteger(amount) || amount <= 0 || !Number.isInteger(timeout) || timeout <= 0) {
      return responseWithCookie(respuestaJson({
        error: 'La reserva venció o no tiene un monto de pago válido.',
      }, 409))
    }

    const bypassSecret = process.env.VERCEL_ENV === 'preview'
      ? process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      : undefined
    let order: Awaited<ReturnType<typeof crearOrdenPago>>
    try {
      order = await crearOrdenPago({
        commerceOrder: prepared.pago_id,
        subject: `Matrícula ${prepared.nivel} – Colegio Virtual Esencia`,
        amount,
        email: prepared.email_pagador,
        urlConfirmation: obtenerUrlFlow(
          appBaseUrl,
          '/api/pagos/flow/confirmacion',
          bypassSecret,
        ),
        urlReturn: obtenerUrlFlow(
          appBaseUrl,
          '/api/pagos/flow/retorno',
          bypassSecret,
        ),
        timeout,
      })
    } catch (flowError) {
      const reason = mensajeDeError(flowError).slice(0, 1000)
      try {
        const { data: marked, error: markError } = await supabase.rpc('marcar_error_pago_flow', {
          p_pago_id: prepared.pago_id,
          p_motivo: reason,
        })
        if (markError || marked !== true) {
          console.error('No se pudo marcar el error de creación de la orden:', {
            code: markError?.code ?? 'respuesta_falsa',
          })
        }
      } catch {
        console.error('Falló la llamada a marcar_error_pago_flow.')
      }
      console.error('Flow no pudo crear la orden de pago.')
      return responseWithCookie(respuestaJson({
        error: 'No pudimos iniciar el pago. Intenta nuevamente.',
      }, 502))
    }

    const { data: registered, error: registerError } = await supabase.rpc('registrar_orden_flow', {
      p_pago_id: prepared.pago_id,
      p_flow_token: order.token,
      p_flow_order: order.flowOrder,
      p_flow_url: order.url,
    })

    if (registerError) {
      console.error('Falló registrar_orden_flow:', { code: registerError.code })
      return responseWithCookie(respuestaJson({
        error: 'No pudimos guardar la orden de pago. Intenta nuevamente.',
      }, 502))
    }
    if (registered !== true) {
      return responseWithCookie(respuestaJson({
        error: 'Reintenta',
        codigo: 'reintentar',
      }, 409))
    }

    return responseWithCookie(respuestaJson({
      redirectUrl: `${order.url}?token=${encodeURIComponent(order.token)}`,
    }))
  } catch (error) {
    console.error('Error al iniciar el pago de matrícula:', {
      code: error instanceof Error ? error.name : 'desconocido',
    })
    return respuestaJson({
      error: 'El servicio de pago no está disponible. Intenta nuevamente más tarde.',
    }, 503)
  }
}
