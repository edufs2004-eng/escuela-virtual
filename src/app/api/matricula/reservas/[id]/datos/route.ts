import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'
import {
  esUuid,
  getReservaCookieName,
  isSameOriginRequest,
  leerJsonLimitado,
} from '@/lib/server/matricula-reservas'
import { evaluarEdad } from '@/lib/matricula/reglas-matricula'

interface RouteContext {
  params: Promise<{ id: string }>
}

const CAMPOS_DATOS = [
  'estudiante_nombre',
  'estudiante_tipo_id',
  'estudiante_numero_id',
  'estudiante_fecha_nacimiento',
  'estudiante_nacionalidad',
  'estudiante_colegio_procedencia',
  'estudiante_email',
  'apoderado_nombre',
  'apoderado_tipo_id',
  'apoderado_numero_id',
  'apoderado_direccion',
  'apoderado_comuna',
  'apoderado_email',
  'apoderado_telefono',
  'emergencia_nombre',
  'emergencia_telefono',
  'emergencia_parentesco',
  'forma_pago_arancel',
  'consentimiento',
] as const

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

export async function POST(request: Request, context: RouteContext) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const { id } = await context.params
  if (!esUuid(id)) {
    return respuestaJson({ error: 'La reserva indicada no es válida.' }, 400)
  }

  const { body, tooLarge } = await leerJsonLimitado(request, 16384)
  if (tooLarge) {
    return respuestaJson({ error: 'La solicitud excede el tamaño permitido.' }, 413)
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return respuestaJson({ error: 'La operación solicitada no es válida.' }, 400)
  }

  const payload = body as Record<string, unknown>
  if (payload.accion !== 'resumen' && payload.accion !== 'guardar') {
    return respuestaJson({ error: 'La operación solicitada no es válida.' }, 400)
  }

  const cookieStore = await cookies()
  const token = cookieStore.get(getReservaCookieName(id))?.value
  if (!token || !esUuid(token)) {
    return respuestaJson({ error: 'No se encontró una sesión válida para esta reserva.' }, 401)
  }

  try {
    const supabase = getSupabaseAdminClient()

    if (payload.accion === 'resumen') {
      const { data, error } = await supabase.rpc('resumen_matricula', {
        p_reserva_id: id,
        p_token_acceso: token,
      })

      if (error) {
        if (error.code === 'P0002') {
          return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
        }
        console.error('Falló resumen_matricula:', { code: error.code })
        return respuestaJson({ error: 'No se pudo cargar la ficha de matrícula.' }, 502)
      }

      const resumen = Array.isArray(data) ? data[0] : data
      if (!resumen) {
        return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
      }

      const { data: consentimiento, error: consentimientoError } = await supabase
        .from('datos_matricula')
        .select('consentimiento_at')
        .eq('reserva_id', id)
        .maybeSingle()

      if (consentimientoError) {
        console.error('Falló la consulta del consentimiento de matrícula:', {
          code: consentimientoError.code,
        })
        return respuestaJson({ error: 'No se pudo verificar la ficha de matrícula.' }, 502)
      }

      const { data: descuentoData, error: descuentoError } = await supabase.rpc(
        'descuento_arancel_reserva',
        { p_reserva_id: id, p_token_acceso: token },
      )
      let descuentoArancel: {
        estado: 'aplicado' | 'previsto' | 'no_aplica'
        porcentaje: number
        arancel_lista: number | null
        descuento_clp: number
        arancel_final: number | null
      } | null = null

      if (descuentoError) {
        console.error('Falló descuento_arancel_reserva:', { code: descuentoError.code })
      } else {
        const fila = Array.isArray(descuentoData) ? descuentoData[0] : descuentoData
        if (typeof fila === 'object' && fila !== null && !Array.isArray(fila)) {
          const valor = fila as Record<string, unknown>
          if (
            (valor.estado === 'aplicado' || valor.estado === 'previsto' || valor.estado === 'no_aplica')
            && typeof valor.porcentaje === 'number'
            && typeof valor.descuento_clp === 'number'
            && (typeof valor.arancel_lista === 'number' || valor.arancel_lista === null)
            && (typeof valor.arancel_final === 'number' || valor.arancel_final === null)
          ) {
            descuentoArancel = {
              estado: valor.estado,
              porcentaje: valor.porcentaje,
              arancel_lista: valor.arancel_lista,
              descuento_clp: valor.descuento_clp,
              arancel_final: valor.arancel_final,
            }
          }
        }
      }

      return respuestaJson({
        resumen: {
          ...resumen,
          consentimiento_guardado: Boolean(consentimiento?.consentimiento_at),
          descuento_arancel: descuentoArancel,
        },
      })
    }

    if (
      typeof payload.datos !== 'object'
      || payload.datos === null
      || Array.isArray(payload.datos)
    ) {
      return respuestaJson({ error: 'Los datos de la ficha no son válidos.' }, 400)
    }

    const input = payload.datos as Record<string, unknown>
    const datos: Record<string, string | boolean> = {}
    for (const campo of CAMPOS_DATOS) {
      if (!(campo in input)) continue
      const valor = input[campo]
      if (campo === 'consentimiento') {
        if (typeof valor !== 'boolean') {
          return respuestaJson({ error: 'El consentimiento debe ser válido.', campo }, 400)
        }
        datos[campo] = valor
      } else if (typeof valor !== 'string') {
        return respuestaJson({ error: 'El formato de la ficha no es válido.', campo }, 400)
      } else {
        datos[campo] = valor
      }
    }

    const { data: resumenData, error: resumenError } = await supabase.rpc('resumen_matricula', {
      p_reserva_id: id,
      p_token_acceso: token,
    })
    if (resumenError) {
      if (resumenError.code === 'P0002') {
        return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
      }
      console.error('Falló resumen_matricula:', { code: resumenError.code })
      return respuestaJson({ error: 'No se pudo guardar la ficha. Intenta nuevamente.' }, 502)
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
      const fechaNacimiento = datos.estudiante_fecha_nacimiento
      if (
        typeof fechaNacimiento === 'string'
        && /^\d{4}-\d{2}-\d{2}$/.test(fechaNacimiento)
      ) {
        const resultadoEdad = evaluarEdad(resumenConNivel.nivel, fechaNacimiento)
        if (resultadoEdad.estado !== 'ok') {
          return respuestaJson({
            error: resultadoEdad.mensaje,
            campo: 'estudiante_fecha_nacimiento',
          }, 409)
        }
      }
    } else {
      console.error('Falló resumen_matricula:', { code: 'nivel_invalido' })
      return respuestaJson({ error: 'No se pudo guardar la ficha. Intenta nuevamente.' }, 502)
    }

    const { data, error } = await supabase.rpc('guardar_datos_matricula', {
      p_reserva_id: id,
      p_token_acceso: token,
      p_datos: datos,
    })

    if (error) {
      if (error.code === 'P0001') {
        return respuestaJson({ error: error.message, campo: error.details ?? null }, 409)
      }
      if (error.code === 'P0002') {
        return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
      }
      console.error('Falló guardar_datos_matricula:', { code: error.code })
      return respuestaJson({ error: 'No se pudo guardar la ficha. Intenta nuevamente.' }, 502)
    }

    if (data !== true) {
      return respuestaJson({ error: 'No se pudo guardar la ficha. Intenta nuevamente.' }, 502)
    }

    return respuestaJson({ guardado: true, mensaje: 'Ficha guardada correctamente.' })
  } catch {
    console.error('Error al gestionar los datos de matrícula.')
    return respuestaJson({ error: 'El servicio de matrícula no está disponible.' }, 502)
  }
}
