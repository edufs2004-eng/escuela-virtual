import { sincronizarPagoFlow } from '@/lib/server/pagos-flow'

export async function POST(request: Request) {
  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return new Response('Falta el token de pago.', { status: 400 })
  }

  const formToken = formData.get('token')
  if (typeof formToken !== 'string' || !formToken.trim()) {
    return new Response('Falta el token de pago.', { status: 400 })
  }

  try {
    await sincronizarPagoFlow(formToken)
    return new Response('OK', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  } catch (error) {
    console.error('Falló la confirmación de pago de Flow:', {
      message: error instanceof Error ? error.message : 'Error desconocido.',
    })
    return new Response('No se pudo confirmar el pago.', { status: 500 })
  }
}
