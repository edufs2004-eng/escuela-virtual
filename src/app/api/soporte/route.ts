import { NextResponse } from 'next/server'
import { MOTIVOS_SOPORTE, type CodigoMotivoSoporte } from '@/config/soporte'
import { CORREO_ADMINISTRACION } from '@/config/legal'
import { enviarCorreo } from '@/lib/server/correo'
import { esUuid, isSameOriginRequest, leerJsonLimitado } from '@/lib/server/matricula-reservas'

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

function esCodigoMotivo(value: unknown): value is CodigoMotivoSoporte {
  return MOTIVOS_SOPORTE.some((motivo) => motivo.codigo === value)
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const { body, tooLarge } = await leerJsonLimitado(request, 16384)
  if (tooLarge) {
    return respuestaJson({ error: 'La solicitud excede el tamaño permitido.' }, 413)
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return respuestaJson({ error: 'Los datos del reporte no son válidos.' }, 400)
  }

  const payload = body as Record<string, unknown>
  if (typeof payload.sitio_web === 'string' && payload.sitio_web.trim()) {
    return respuestaJson({ enviado: true })
  }

  const motivo = payload.motivo
  const titulo = typeof payload.titulo === 'string' ? payload.titulo.trim() : ''
  const descripcion = typeof payload.descripcion === 'string' ? payload.descripcion.trim() : ''
  const nombre = typeof payload.nombre === 'string' ? payload.nombre.trim() : ''
  const correo = typeof payload.correo === 'string' ? payload.correo.trim() : ''
  const telefono = typeof payload.telefono === 'string' ? payload.telefono.trim() : ''
  const nivel = typeof payload.nivel === 'string' ? payload.nivel.trim() : ''

  if (!esCodigoMotivo(motivo)) {
    return respuestaJson({ error: 'Elige la razón del problema.', campo: 'motivo' }, 400)
  }
  if (motivo === 'otro' && (titulo.length < 3 || titulo.length > 80)) {
    return respuestaJson({ error: 'Escribe la razón del problema.', campo: 'titulo' }, 400)
  }
  if (descripcion.length > 3000) {
    return respuestaJson({ error: 'La descripción es demasiado larga.', campo: 'descripcion' }, 400)
  }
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

  const razon = MOTIVOS_SOPORTE.find((item) => item.codigo === motivo)?.texto ?? ''
  const referencia = esUuid(payload.referencia) ? payload.referencia : null
  const razonEscrita = motivo === 'otro' ? titulo : null
  const asuntoNombre = nombre.replace(/\s+/g, ' ')
  const subject = motivo === 'otro'
    ? `Soporte Esencia: Otro: ${titulo.replace(/\s+/g, ' ')} – ${asuntoNombre}`
    : `Soporte Esencia: ${razon} – ${asuntoNombre}`
  const lineas = [
    ['Razón del problema', razon],
    ...(razonEscrita ? [['Razón escrita', razonEscrita]] : []),
    ['Descripción', descripcion || 'Sin descripción'],
    ['Nombre del apoderado', nombre],
    ['Correo', correo],
    ['Teléfono', telefono || 'No informado'],
    ['Curso del estudiante', nivel],
    ...(referencia ? [['Referencia del pago', referencia]] : []),
  ]
  const html = lineas
    .map(([label, value]) => `<p><strong>${escaparHtml(label)}:</strong> ${escaparHtml(value).replace(/\n/g, '<br>')}</p>`)
    .join('\n')
  const text = lineas.map(([label, value]) => `${label}: ${value}`).join('\n')

  try {
    await enviarCorreo({
      to: CORREO_ADMINISTRACION,
      replyTo: correo,
      subject,
      html,
      text,
    })
  } catch (error) {
    console.error('No se pudo enviar el reporte de soporte:', {
      code: error instanceof Error ? error.name : 'desconocido',
    })
    return respuestaJson({ error: 'No pudimos enviar tu reporte. Intenta nuevamente.' }, 502)
  }

  return respuestaJson({ enviado: true })
}
