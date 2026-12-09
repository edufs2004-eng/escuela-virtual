import { after } from 'next/server'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { correoBienvenida, correoContrasenaCreada } from '@/lib/server/plantillas-correo'
import { enviarCorreo } from '@/lib/server/correo'
import { obtenerDatosDocumentos } from '@/lib/server/datos-documentos'
import { CORREO_ADMINISTRACION } from '@/config/legal'
import {
  esUuid,
  getReservaCookieName,
  isSameOriginRequest,
  leerJsonLimitado,
} from '@/lib/server/matricula-reservas'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'

interface RouteContext {
  params: Promise<{ id: string }>
}

interface DatosRetracto {
  banco: string
  tipo_cuenta: string
  numero_cuenta: string
  titular_nombre: string
  titular_rut: string
  correo: string
}

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function firstRow(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function esTextoMaximo(value: unknown): value is string {
  return typeof value === 'string' && Array.from(value).length <= 254
}

function parseDatosRetracto(value: unknown): DatosRetracto | null {
  if (!isRecord(value)) return null

  const {
    banco,
    tipo_cuenta,
    numero_cuenta,
    titular_nombre,
    titular_rut,
    correo,
  } = value
  if (
    !esTextoMaximo(banco)
    || !esTextoMaximo(tipo_cuenta)
    || !esTextoMaximo(numero_cuenta)
    || !esTextoMaximo(titular_nombre)
    || !esTextoMaximo(titular_rut)
    || !esTextoMaximo(correo)
  ) return null

  return {
    banco,
    tipo_cuenta,
    numero_cuenta,
    titular_nombre,
    titular_rut,
    correo,
  }
}

function motivoCorreo(error: unknown): string {
  if (!(error instanceof Error)) return 'Error desconocido'
  if (error.message === 'Falta configurar el servicio de correo.') return error.message
  const resendError = error.message.match(/^Resend (\d{3}) ([^:]+):/)
  if (resendError) return `Resend ${resendError[1]} ${resendError[2]}`
  return error.name || 'Error desconocido'
}

async function confirmarActivacion(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  reservaId: string,
  exito: boolean,
): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('confirmar_activacion_cuenta', {
      p_reserva_id: reservaId,
      p_exito: exito,
    })
    if (error || data !== true) {
      console.error('confirmar_activacion_cuenta_fallo', {
        reservaId,
        ...(error?.code ? { code: error.code } : {}),
      })
      return false
    }
    return true
  } catch {
    console.error('confirmar_activacion_cuenta_fallo', { reservaId })
    return false
  }
}

function obtenerUrlLogin(): string {
  const baseUrl = process.env.APP_BASE_URL
  if (!baseUrl) throw new Error('Falta configurar APP_BASE_URL.')
  const url = new URL(baseUrl)
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('APP_BASE_URL debe usar HTTP o HTTPS.')
  }
  return new URL('/login', url).toString()
}

export async function POST(request: Request, context: RouteContext) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const { id } = await context.params
  if (!esUuid(id)) {
    return respuestaJson({ error: 'La reserva indicada no es válida.' }, 400)
  }

  const { body, tooLarge } = await leerJsonLimitado(request, 4096)
  if (tooLarge) {
    return respuestaJson({ error: 'La solicitud excede el tamaño permitido.' }, 413)
  }
  if (
    !isRecord(body)
    || (
      body.accion !== 'estado'
      && body.accion !== 'crear'
      && body.accion !== 'guardar_retracto'
    )
  ) {
    return respuestaJson({ error: 'La operación solicitada no es válida.' }, 400)
  }

  const cookieStore = await cookies()
  const token = cookieStore.get(getReservaCookieName(id))?.value
  if (!token || !esUuid(token)) {
    return respuestaJson({ error: 'No se encontró una sesión válida para esta reserva.' }, 401)
  }

  try {
    const supabase = getSupabaseAdminClient()

    if (body.accion === 'estado') {
      const { data, error } = await supabase.rpc('estado_cuenta_matricula', {
        p_reserva_id: id,
        p_token_acceso: token,
      })
      if (error) {
        if (error.code === 'P0002') {
          return respuestaJson({ error: 'La matrícula no está confirmada o la sesión venció.' }, 404)
        }
        console.error('Falló estado_cuenta_matricula:', { code: error.code })
        return respuestaJson({ error: 'No se pudo consultar la cuenta del estudiante.' }, 502)
      }

      const account = firstRow(data)
      if (account === null || account === undefined) {
        return respuestaJson({ error: 'La matrícula no está confirmada o la sesión venció.' }, 404)
      }
      if (
        !isRecord(account)
        || typeof account.estudiante_email !== 'string'
        || typeof account.cuenta_lista !== 'boolean'
        || typeof account.cuenta_activada !== 'boolean'
      ) {
        console.error('estado_cuenta_matricula devolvió una respuesta inválida.')
        return respuestaJson({ error: 'No se pudo consultar la cuenta del estudiante.' }, 502)
      }

      const { data: retractoData, error: retractoError } = await supabase.rpc(
        'datos_retracto_matricula',
        { p_reserva_id: id, p_token_acceso: token },
      )
      if (retractoError) {
        if (retractoError.code === 'P0002') {
          return respuestaJson({ error: 'La matrícula no está confirmada o la sesión venció.' }, 404)
        }
        console.error('Falló datos_retracto_matricula:', { code: retractoError.code })
        return respuestaJson({ error: 'No se pudieron consultar los datos para devoluciones.' }, 502)
      }

      const retracto = firstRow(retractoData)
      if (retracto === null || retracto === undefined) {
        return respuestaJson({ error: 'La matrícula no está confirmada o la sesión venció.' }, 404)
      }
      if (
        !isRecord(retracto)
        || typeof retracto.guardado !== 'boolean'
        || typeof retracto.apoderado_email !== 'string'
      ) {
        console.error('datos_retracto_matricula devolvió una respuesta inválida.')
        return respuestaJson({ error: 'No se pudieron consultar los datos para devoluciones.' }, 502)
      }

      return respuestaJson({
        estudiante_email: account.estudiante_email,
        cuenta_lista: account.cuenta_lista,
        cuenta_activada: account.cuenta_activada,
        retracto_guardado: retracto.guardado,
        apoderado_email: retracto.apoderado_email,
      })
    }

    if (body.accion === 'guardar_retracto') {
      const datos = parseDatosRetracto(body.datos)
      if (!datos) {
        return respuestaJson({ error: 'Los datos del formulario no son válidos.' }, 400)
      }

      const { data, error } = await supabase.rpc('guardar_datos_retracto', {
        p_reserva_id: id,
        p_token_acceso: token,
        p_datos: datos,
      })
      if (error) {
        if (error.code === 'P0001') {
          return respuestaJson({ error: error.message, campo: error.details ?? null }, 400)
        }
        if (error.code === 'P0002') {
          return respuestaJson({ error: 'La matrícula no está confirmada o la sesión venció.' }, 404)
        }
        console.error('Falló guardar_datos_retracto:', { code: error.code })
        return respuestaJson({ error: 'No se pudieron guardar los datos bancarios.' }, 502)
      }
      if (data !== true) {
        console.error('guardar_datos_retracto devolvió una respuesta falsa.', {
          code: 'respuesta_falsa',
        })
        return respuestaJson({ error: 'No se pudieron guardar los datos bancarios.' }, 502)
      }

      return respuestaJson({ ok: true })
    }

    if (typeof body.password !== 'string') {
      return respuestaJson({ error: 'Escribe una contraseña.' }, 400)
    }
    const passwordLength = Array.from(body.password).length
    if (passwordLength < 8 || passwordLength > 72) {
      return respuestaJson({ error: 'La contraseña debe tener entre 8 y 72 caracteres.' }, 400)
    }

    const { data: retractoData, error: retractoError } = await supabase.rpc(
      'datos_retracto_matricula',
      { p_reserva_id: id, p_token_acceso: token },
    )
    if (retractoError) {
      if (retractoError.code === 'P0002') {
        return respuestaJson({ error: 'La matrícula no está confirmada o la sesión venció.' }, 404)
      }
      console.error('Falló datos_retracto_matricula antes de activar la cuenta:', {
        code: retractoError.code,
      })
      return respuestaJson({ error: 'No se pudieron consultar los datos para devoluciones.' }, 502)
    }
    const retracto = firstRow(retractoData)
    if (retracto === null || retracto === undefined) {
      return respuestaJson({ error: 'La matrícula no está confirmada o la sesión venció.' }, 404)
    }
    if (
      !isRecord(retracto)
      || typeof retracto.guardado !== 'boolean'
      || typeof retracto.apoderado_email !== 'string'
    ) {
      console.error('datos_retracto_matricula devolvió una respuesta inválida antes de activar la cuenta.')
      return respuestaJson({ error: 'No se pudieron consultar los datos para devoluciones.' }, 502)
    }
    if (!retracto.guardado) {
      return respuestaJson({
        error: 'Primero completa los datos para devoluciones.',
        paso: 'retracto',
      }, 409)
    }

    const { data: studentData, error: studentError } = await supabase.rpc(
      'datos_cuenta_alumno',
      { p_reserva_id: id },
    )
    if (studentError) {
      console.error('Falló datos_cuenta_alumno durante la activación:', {
        code: studentError.code,
      })
      return respuestaJson({ error: 'No se pudieron consultar los datos de la cuenta.' }, 502)
    }
    const student = firstRow(studentData)
    if (
      !isRecord(student)
      || typeof student.estudiante_nombre !== 'string'
      || typeof student.estudiante_email !== 'string'
    ) {
      console.error('datos_cuenta_alumno devolvió datos incompletos durante la activación.')
      return respuestaJson({ error: 'No se pudieron consultar los datos de la cuenta.' }, 502)
    }
    const estudianteNombre = student.estudiante_nombre

    const { data: claimData, error: claimError } = await supabase.rpc(
      'reclamar_activacion_cuenta',
      { p_reserva_id: id, p_token_acceso: token },
    )
    if (claimError) {
      console.error('Falló reclamar_activacion_cuenta:', { code: claimError.code })
      return respuestaJson({ error: 'No se pudo iniciar la activación de la cuenta.' }, 502)
    }

    const claim = firstRow(claimData)
    if (claim === null || claim === undefined) {
      return respuestaJson({
        error: 'La contraseña ya fue creada o se está creando. Inicia sesión con el correo del estudiante.',
      }, 409)
    }
    const alumnoId = isRecord(claim) ? claim.alumno_id : null
    const estudianteEmail = isRecord(claim) ? claim.estudiante_email : null
    if (
      !isRecord(claim)
      || !esUuid(alumnoId)
      || typeof estudianteEmail !== 'string'
      || !estudianteEmail
      || estudianteEmail !== student.estudiante_email
    ) {
      console.error('reclamar_activacion_cuenta devolvió una respuesta inválida.', {
        reservaId: id,
      })
      await confirmarActivacion(supabase, id, false)
      return respuestaJson({ error: 'No se pudo iniciar la activación de la cuenta.' }, 502)
    }

    const { error: updateError } = await supabase.auth.admin.updateUserById(
      alumnoId,
      { password: body.password },
    )
    if (updateError) {
      console.error('updateUserById_fallo', { reservaId: id, code: updateError.code })
      await confirmarActivacion(supabase, id, false)
      return respuestaJson({
        error: 'No se pudo guardar la contraseña. Elige una contraseña válida de 8 a 72 caracteres e inténtalo nuevamente.',
      }, 400)
    }

    if (!(await confirmarActivacion(supabase, id, true))) {
      return respuestaJson({
        error: 'La contraseña se guardó, pero no se pudo finalizar la activación. Contacta al colegio.',
      }, 502)
    }

    try {
      after(async () => {
        try {
          const email = correoContrasenaCreada({
            estudianteNombre,
            estudianteEmail,
            urlLogin: obtenerUrlLogin(),
          })
          await enviarCorreo({
            to: estudianteEmail,
            subject: email.subject,
            html: email.html,
            text: email.text,
          })
        } catch (error) {
          console.error('correo_contrasena_creada_fallo', {
            reservaId: id,
            motivo: motivoCorreo(error),
          })
        }
      })
    } catch (error) {
      console.error('correo_contrasena_creada_fallo', {
        reservaId: id,
        motivo: motivoCorreo(error),
      })
    }

    // Correo de bienvenida oficial al apoderado, con el horario y la
    // confirmación de los datos para devoluciones.
    try {
      after(async () => {
        try {
          const documentos = await obtenerDatosDocumentos(supabase, id)
          if (!documentos) {
            console.error('correo_bienvenida_sin_datos', { reservaId: id })
            return
          }
          const email = correoBienvenida({
            apoderadoNombre: documentos.apoderado.nombre,
            estudianteNombre: documentos.estudiante.nombre,
            nivel: documentos.nivel,
            estudianteEmail: documentos.estudiante.email,
            arancel: documentos.arancelClp,
            clases: documentos.clases,
            retracto: documentos.retracto,
            correoContacto: CORREO_ADMINISTRACION,
            urlLogin: obtenerUrlLogin(),
            descuentoHermanoPorcentaje: documentos.descuentoArancel?.porcentaje ?? null,
          })
          await enviarCorreo({
            to: documentos.apoderado.email,
            subject: email.subject,
            html: email.html,
            text: email.text,
          })
        } catch (error) {
          console.error('correo_bienvenida_fallo', {
            reservaId: id,
            motivo: motivoCorreo(error),
          })
        }
      })
    } catch (error) {
      console.error('correo_bienvenida_fallo', {
        reservaId: id,
        motivo: motivoCorreo(error),
      })
    }

    return respuestaJson({ ok: true, estudiante_email: estudianteEmail })
  } catch (error) {
    console.error('Error al gestionar la activación de la cuenta:', {
      code: error instanceof Error ? error.name : 'desconocido',
    })
    return respuestaJson({ error: 'No se pudo completar la activación de la cuenta.' }, 502)
  }
}
