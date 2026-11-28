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
      return respuesta('Flow no envió el token del pago.', 400)
    }

    const result = await obtenerEstadoPago(token)
    if (
      typeof result !== 'object'
      || result === null
      || !('status' in result)
      || typeof result.status !== 'number'
    ) {
      return respuesta('Flow no devolvió un estado de pago válido.', 502)
    }

    return respuesta(
      `Estado verificado directamente con Flow Sandbox: ${result.status}.\n`
      + 'Este entorno no guarda pagos ni matrículas en Supabase.',
    )
  } catch {
    console.error('No se pudo verificar el retorno de prueba de Flow.')
    return respuesta('No se pudo verificar el pago con Flow.', 502)
  }
}
