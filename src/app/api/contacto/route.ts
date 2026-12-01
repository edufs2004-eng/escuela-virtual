import { NextResponse } from 'next/server'
import { CORREO_ADMINISTRACION } from '@/config/legal'
import { enviarCorreo } from '@/lib/server/correo'
import { isSameOriginRequest, leerJsonLimitado } from '@/lib/server/matricula-reservas'

function escaparHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const { body, tooLarge } = await leerJsonLimitado(request, 16384)
  if (tooLarge) {
    return respuestaJson({ error: 'La consulta excede el tamaño permitido.' }, 413)
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return respuestaJson({ error: 'Los datos de la consulta no son válidos.' }, 400)
  }

  const payload = body as Record<string, unknown>
  const nombre = typeof payload.nombre === 'string' ? payload.nombre.trim() : ''
  const correo = typeof payload.correo === 'string' ? payload.correo.trim() : ''
  const telefono = typeof payload.telefono === 'string' ? payload.telefono.trim() : ''
  const nivel = typeof payload.nivel === 'string' ? payload.nivel.trim() : ''
  const mensaje = typeof payload.mensaje === 'string' ? payload.mensaje.trim() : ''

  if (nombre.length < 3 || nombre.length > 120) {
    return respuestaJson({ error: 'Ingresa un nombre válido.', campo: 'nombre' }, 400)
  }
  if (correo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    return respuestaJson({ error: 'Ingresa un correo electrónico válido.', campo: 'correo' }, 400)
  }
  if (telefono.length > 30) {
    return respuestaJson({ error: 'Ingresa un teléfono válido.', campo: 'telefono' }, 400)
  }
  if (nivel.length < 2 || nivel.length > 40) {
    return respuestaJson({ error: 'Selecciona un nivel educativo válido.', campo: 'nivel' }, 400)
  }
  if (mensaje.length > 3000) {
    return respuestaJson({ error: 'El mensaje es demasiado largo.', campo: 'mensaje' }, 400)
  }

  const nombreSeguro = escaparHtml(nombre)
  const correoSeguro = escaparHtml(correo)
  const telefonoSeguro = escaparHtml(telefono || 'No informado')
  const nivelSeguro = escaparHtml(nivel)
  const mensajeSeguro = escaparHtml(mensaje || 'Sin mensaje adicional.')
  const subject = `Consulta web Esencia: ${nombre}`

  try {
    await enviarCorreo({
      to: CORREO_ADMINISTRACION,
      replyTo: correo,
      subject,
      html: `
        <h2>Consulta desde el sitio web</h2>
        <p><strong>Nombre:</strong> ${nombreSeguro}</p>
        <p><strong>Correo:</strong> ${correoSeguro}</p>
        <p><strong>Teléfono:</strong> ${telefonoSeguro}</p>
        <p><strong>Nivel de interés:</strong> ${nivelSeguro}</p>
        <p><strong>Mensaje:</strong><br>${mensajeSeguro.replace(/\n/g, '<br>')}</p>
      `,
      text: [
        'Consulta desde el sitio web',
        `Nombre: ${nombre}`,
        `Correo: ${correo}`,
        `Teléfono: ${telefono || 'No informado'}`,
        `Nivel de interés: ${nivel}`,
        `Mensaje:\n${mensaje || 'Sin mensaje adicional.'}`,
      ].join('\n'),
    })
  } catch (error) {
    console.error('No se pudo enviar la consulta web:', {
      code: error instanceof Error ? error.name : 'desconocido',
    })
    return respuestaJson({ error: 'No pudimos enviar tu consulta. Intenta nuevamente.' }, 502)
  }

  return respuestaJson({ enviado: true })
}
