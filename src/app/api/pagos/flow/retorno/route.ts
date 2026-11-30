import { NextResponse } from 'next/server'
import { getSupabaseAdminClient } from '@/lib/supabase-admin'
import { sincronizarPagoFlow } from '@/lib/server/pagos-flow'

function getAppBaseUrl() {
  const configuredUrl = process.env.APP_BASE_URL
  if (!configuredUrl) throw new Error('Falta configurar APP_BASE_URL.')

  const appUrl = new URL(configuredUrl)
  if (!['http:', 'https:'].includes(appUrl.protocol)) {
    throw new Error('APP_BASE_URL debe usar HTTP o HTTPS.')
  }
  return appUrl
}

async function getPaymentIdFromToken(token: string): Promise<string | null> {
  try {
    const supabase = getSupabaseAdminClient()
    const { data, error } = await supabase
      .from('pagos_matricula')
      .select('id')
      .eq('flow_token', token)
      .maybeSingle()

    if (error) {
      console.error('No se pudo recuperar el pago de Flow por su token:', {
        code: error.code,
      })
      return null
    }
    return typeof data?.id === 'string' ? data.id : null
  } catch {
    console.error('Falló la búsqueda del pago de Flow por su token.')
    return null
  }
}

async function redirectAfterFlow(request: Request, method: 'GET' | 'POST') {
  let token: string | null
  if (method === 'POST') {
    try {
      const formData = await request.formData()
      const formToken = formData.get('token')
      token = typeof formToken === 'string' ? formToken.trim() : null
    } catch {
      return new Response('Falta el token de pago.', { status: 400 })
    }
  } else {
    token = new URL(request.url).searchParams.get('token')?.trim() ?? null
  }

  if (!token || token.length > 512) {
    return new Response('Falta el token de pago.', { status: 400 })
  }

  let pagoId: string | null = null
  try {
    const synchronizedPayment = await sincronizarPagoFlow(token)
    pagoId = synchronizedPayment.pagoId
  } catch (error) {
    console.error('No se pudo sincronizar el pago durante el retorno de Flow:', {
      message: error instanceof Error ? error.message : 'Error desconocido.',
    })
    pagoId = await getPaymentIdFromToken(token)
  }

  try {
    const destination = pagoId
      ? `/matricula/resultado?pago=${encodeURIComponent(pagoId)}`
      : '/matricula'
    return NextResponse.redirect(new URL(destination, getAppBaseUrl()), 303)
  } catch (error) {
    console.error('No se pudo construir el destino de retorno de Flow:', {
      message: error instanceof Error ? error.message : 'Error desconocido.',
    })
    return new Response('El servicio de matrícula no está disponible.', { status: 503 })
  }
}

export async function POST(request: Request) {
  return redirectAfterFlow(request, 'POST')
}

export async function GET(request: Request) {
  return redirectAfterFlow(request, 'GET')
}
