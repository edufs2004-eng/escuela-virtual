import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'
import {
  esUuid,
  getReservaCookieName,
  isSameOriginRequest,
  leerJsonLimitado,
} from '@/lib/server/matricula-reservas'

interface RouteContext {
  params: Promise<{ id: string }>
}

const BUCKET_DOCUMENTOS = 'documentos-matricula'
const MIMES_PERMITIDOS = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
} as const

function esMimePermitido(value: string): value is keyof typeof MIMES_PERMITIDOS {
  return Object.prototype.hasOwnProperty.call(MIMES_PERMITIDOS, value)
}

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function respuestaErrorRpc(error: { code: string; message: string; details: string | null }) {
  if (error.code === 'P0001') {
    return respuestaJson({ error: error.message, campo: error.details }, 409)
  }
  if (error.code === 'P0002') {
    return respuestaJson({ error: 'La reserva indicada no existe.' }, 404)
  }
  console.error('Falló una operación de documentos de matrícula:', { code: error.code })
  return respuestaJson({ error: 'No se pudo completar la operación de documentos.' }, 502)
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
  if (!['preparar', 'registrar', 'eliminar'].includes(String(payload.accion))) {
    return respuestaJson({ error: 'La operación solicitada no es válida.' }, 400)
  }

  const cookieStore = await cookies()
  const token = cookieStore.get(getReservaCookieName(id))?.value
  if (!token || !esUuid(token)) {
    return respuestaJson({ error: 'No se encontró una sesión válida para esta reserva.' }, 401)
  }

  try {
    const supabase = getSupabaseAdminClient()

    if (payload.accion === 'preparar') {
      if (
        typeof payload.tipo !== 'string'
        || !/^[a-z_]{3,40}$/.test(payload.tipo)
        || typeof payload.tamano !== 'number'
        || !Number.isInteger(payload.tamano)
        || payload.tamano < 1
        || payload.tamano > 10 * 1024 * 1024
        || typeof payload.mime !== 'string'
        || !esMimePermitido(payload.mime)
      ) {
        return respuestaJson({
          error: 'Selecciona un archivo PDF, JPG o PNG de hasta 10 MB.',
          campo: 'archivo',
        }, 400)
      }

      const extension = MIMES_PERMITIDOS[payload.mime]
      const { data: ruta, error } = await supabase.rpc('preparar_subida_documento', {
        p_reserva_id: id,
        p_token_acceso: token,
        p_tipo: payload.tipo,
        p_extension: extension,
      })
      if (error) return respuestaErrorRpc(error)
      if (typeof ruta !== 'string' || !ruta.startsWith(`${id}/`)) {
        console.error('preparar_subida_documento devolvió una ruta inválida.')
        return respuestaJson({ error: 'No se pudo preparar la subida del archivo.' }, 502)
      }

      const { data, error: signedUrlError } = await supabase.storage
        .from(BUCKET_DOCUMENTOS)
        .createSignedUploadUrl(ruta)
      if (signedUrlError || !data?.token) {
        console.error('No se pudo crear una URL firmada para el documento:', {
          code: signedUrlError?.statusCode,
        })
        return respuestaJson({ error: 'No se pudo preparar la subida del archivo.' }, 502)
      }

      return respuestaJson({ ruta, token: data.token })
    }

    if (payload.accion === 'registrar') {
      if (
        typeof payload.ruta !== 'string'
        || !payload.ruta.startsWith(`${id}/`)
        || typeof payload.nombre !== 'string'
        || payload.nombre.trim().length < 1
        || payload.nombre.length > 200
      ) {
        return respuestaJson({ error: 'Los datos del archivo no son válidos.' }, 400)
      }

      const { data: documentoId, error } = await supabase.rpc('registrar_documento_matricula', {
        p_reserva_id: id,
        p_token_acceso: token,
        p_ruta: payload.ruta,
        p_nombre_original: payload.nombre,
      })
      if (error) return respuestaErrorRpc(error)
      if (typeof documentoId !== 'string') {
        console.error('registrar_documento_matricula no devolvió el identificador del documento.')
        return respuestaJson({ error: 'No se pudo registrar el documento.' }, 502)
      }

      return respuestaJson({ documento_id: documentoId })
    }

    if (!esUuid(payload.documento_id)) {
      return respuestaJson({ error: 'El documento indicado no es válido.', campo: 'documento_id' }, 400)
    }

    const { data: ruta, error } = await supabase.rpc('eliminar_documento_matricula', {
      p_reserva_id: id,
      p_token_acceso: token,
      p_documento_id: payload.documento_id,
    })
    if (error) return respuestaErrorRpc(error)
    if (typeof ruta !== 'string' || !ruta.startsWith(`${id}/`)) {
      console.error('eliminar_documento_matricula devolvió una ruta inválida.')
      return respuestaJson({ error: 'No se pudo eliminar el documento.' }, 502)
    }

    try {
      const { error: removeError } = await supabase.storage
        .from(BUCKET_DOCUMENTOS)
        .remove([ruta])
      if (removeError) {
        console.error('No se pudo quitar el archivo de Storage:', { code: removeError.statusCode })
      }
    } catch {
      console.error('No se pudo quitar el archivo de Storage.')
    }

    return respuestaJson({ eliminado: true })
  } catch {
    console.error('Error al gestionar documentos de matrícula.')
    return respuestaJson({ error: 'El servicio de documentos no está disponible.' }, 502)
  }
}
