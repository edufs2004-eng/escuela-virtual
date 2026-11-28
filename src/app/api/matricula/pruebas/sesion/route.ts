import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import {
  crearSesionPruebas,
  MATRICULA_PRUEBAS_COOKIE,
  MATRICULA_PRUEBAS_SESSION_SECONDS,
  obtenerConfiguracionPruebas,
  validarCredencialesPruebas,
  validarSesionPruebas,
} from '@/lib/server/matricula-pruebas'
import { isSameOriginRequest, leerJsonLimitado } from '@/lib/server/matricula-reservas'

function respuestaJson(body: object, status = 200) {
  const response = NextResponse.json(body, { status })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

export async function GET() {
  try {
    const config = obtenerConfiguracionPruebas()
    const cookieStore = await cookies()
    const session = validarSesionPruebas(cookieStore.get(MATRICULA_PRUEBAS_COOKIE)?.value)
    return respuestaJson({
      autenticado: Boolean(session),
      email: session?.email,
      monto_clp: config.amount,
    })
  } catch {
    return respuestaJson({ error: 'El entorno de pruebas no está disponible.' }, 404)
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const { body, tooLarge } = await leerJsonLimitado(request, 2048)
  if (tooLarge) {
    return respuestaJson({ error: 'La solicitud excede el tamaño permitido.' }, 413)
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return respuestaJson({ error: 'Ingresa las credenciales de prueba.' }, 400)
  }

  const input = body as Record<string, unknown>
  if (typeof input.email !== 'string' || typeof input.password !== 'string') {
    return respuestaJson({ error: 'Ingresa las credenciales de prueba.' }, 400)
  }

  try {
    if (!validarCredencialesPruebas(input.email, input.password)) {
      return respuestaJson({ error: 'El correo o la contraseña no son válidos.' }, 401)
    }

    const response = respuestaJson({ autenticado: true })
    response.cookies.set(MATRICULA_PRUEBAS_COOKIE, crearSesionPruebas(), {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      maxAge: MATRICULA_PRUEBAS_SESSION_SECONDS,
    })
    return response
  } catch {
    return respuestaJson({ error: 'El entorno de pruebas no está disponible.' }, 503)
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return respuestaJson({ error: 'Solicitud no permitida.' }, 403)
  }

  const response = respuestaJson({ autenticado: false })
  response.cookies.set(MATRICULA_PRUEBAS_COOKIE, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  })
  return response
}
