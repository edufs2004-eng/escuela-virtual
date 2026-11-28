import { cookies } from 'next/headers'
import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { crearOrdenPago, getFlowConfig } from '@/lib/server/flow'
import {
  MATRICULA_PRUEBAS_COOKIE,
  obtenerConfiguracionPruebas,
  validarSesionPruebas,
} from '@/lib/server/matricula-pruebas'
import { isSameOriginRequest, leerJsonLimitado } from '@/lib/server/matricula-reservas'
import { NIVELES_MATRICULA_PRUEBA, RAMOS_MATRICULA_PRUEBA } from '@/lib/matricula-pruebas'

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function sonSeleccionesValidas(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const selections = value as Record<string, unknown>
  return Object.keys(selections).length === RAMOS_MATRICULA_PRUEBA.length
    && RAMOS_MATRICULA_PRUEBA.every((ramo) => (
      typeof selections[ramo.asignatura] === 'string'
      && (ramo.horarios as readonly string[]).includes(selections[ramo.asignatura] as string)
    ))
}

function urlFlowCallback(path: string, baseUrl: string) {
  const url = new URL(path, baseUrl)
  if (
    process.env.VERCEL_ENV === 'preview'
    && process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  ) {
    url.searchParams.set(
      'x-vercel-protection-bypass',
      process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
    )
  }
  return url.toString()
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const cookieStore = await cookies()
  const session = validarSesionPruebas(cookieStore.get(MATRICULA_PRUEBAS_COOKIE)?.value)
  if (!session) {
    return respuestaJson({ error: 'Inicia sesión en el entorno de pruebas.' }, 401)
  }

  const { body, tooLarge } = await leerJsonLimitado(request, 4096)
  if (tooLarge) {
    return respuestaJson({ error: 'La solicitud excede el tamaño permitido.' }, 413)
  }
  if (
    typeof body !== 'object'
    || body === null
    || Array.isArray(body)
    || !NIVELES_MATRICULA_PRUEBA.includes((body as Record<string, unknown>).nivel as typeof NIVELES_MATRICULA_PRUEBA[number])
    || !sonSeleccionesValidas((body as Record<string, unknown>).selecciones)
  ) {
    return respuestaJson({ error: 'La selección de prueba no es válida.' }, 400)
  }

  try {
    const config = obtenerConfiguracionPruebas()
    getFlowConfig()
    const appBaseUrl = process.env.APP_BASE_URL
    if (!appBaseUrl || new URL(appBaseUrl).protocol !== 'https:') {
      return respuestaJson({ error: 'Falta configurar la URL HTTPS del entorno de pruebas.' }, 503)
    }

    const level = (body as Record<string, unknown>).nivel as typeof NIVELES_MATRICULA_PRUEBA[number]
    const order = await crearOrdenPago({
      commerceOrder: randomUUID(),
      subject: `Matrícula de prueba ${level}`,
      amount: config.amount,
      email: config.email,
      urlConfirmation: urlFlowCallback(
        '/api/matricula/pruebas/confirmacion',
        appBaseUrl,
      ),
      urlReturn: urlFlowCallback('/api/matricula/pruebas/retorno', appBaseUrl),
      timeout: 600,
    })
    const checkoutUrl = new URL(order.url)
    if (checkoutUrl.protocol !== 'https:') {
      throw new Error('Flow devolvió una URL de checkout no segura.')
    }
    checkoutUrl.searchParams.set('token', order.token)

    return respuestaJson({
      redirectUrl: checkoutUrl.toString(),
      monto_clp: config.amount,
    })
  } catch {
    console.error('No se pudo crear la orden de prueba en Flow.')
    return respuestaJson({
      error: 'No pudimos iniciar el pago de prueba. Verifica la configuración de Flow Sandbox.',
    }, 502)
  }
}
