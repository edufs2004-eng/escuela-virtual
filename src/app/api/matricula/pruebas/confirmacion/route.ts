import { NextResponse } from 'next/server'
import { obtenerEstadoPago } from '@/lib/server/flow'
import { matriculaPruebasHabilitada } from '@/lib/server/matricula-pruebas'

function respuesta(text: string, status = 200) {
  return new NextResponse(text, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  })
}

export async function POST(request: Request) {
  if (!matriculaPruebasHabilitada()) return respuesta('Not found', 404)

  try {
    const form = await request.formData()
    const token = form.get('token')
    if (typeof token !== 'string' || token.length === 0) {
      return respuesta('Falta el token de pago.', 400)
    }

    const status = await obtenerEstadoPago(token)
    if (
      typeof status !== 'object'
      || status === null
      || !('status' in status)
      || typeof status.status !== 'number'
    ) {
      return respuesta('Flow no devolvió un estado de pago válido.', 502)
    }

    return respuesta('OK')
  } catch {
    console.error('No se pudo verificar la notificación de prueba de Flow.')
    return respuesta('No se pudo verificar el pago.', 502)
  }
}
