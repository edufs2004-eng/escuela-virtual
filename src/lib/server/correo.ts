import 'server-only'

export interface AdjuntoCorreo {
  filename: string
  content: Uint8Array
}

interface CorreoOptions {
  to: string
  subject: string
  html: string
  text: string
  attachments?: AdjuntoCorreo[]
  replyTo?: string
}

function esRegistro(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function retraso(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function errorRed(error: unknown): Error {
  const name = error instanceof Error ? error.name : 'NetworkError'
  const message = error instanceof Error ? error.message : 'Error de red.'
  return new Error(`Resend 0 ${name}: ${message}`.slice(0, 300))
}

async function errorRespuesta(response: Response): Promise<Error> {
  let name = 'Error'
  let message = response.statusText || 'Solicitud rechazada.'
  try {
    const body: unknown = await response.json()
    if (esRegistro(body)) {
      if (typeof body.name === 'string') name = body.name
      if (typeof body.message === 'string') message = body.message
    }
  } catch {
    // Keep the HTTP status text when Resend does not return JSON.
  }
  return new Error(`Resend ${response.status} ${name}: ${message}`.slice(0, 300))
}

export async function enviarCorreo({ to, subject, html, text, attachments, replyTo }: CorreoOptions): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim()
  if (!apiKey || !from) {
    throw new Error('Falta configurar el servicio de correo.')
  }
  // Opcional: dirección que recibe las respuestas de las familias (por ejemplo, la de administración).
  const replyToConfigured = replyTo?.trim() || process.env.EMAIL_REPLY_TO?.trim()
  const payload = JSON.stringify({
    from,
    to,
    subject,
    html,
    text,
    ...(replyToConfigured ? { reply_to: replyToConfigured } : {}),
    ...(attachments && attachments.length > 0
      ? {
          attachments: attachments.map((adjunto) => ({
            filename: adjunto.filename,
            content: Buffer.from(adjunto.content).toString('base64'),
          })),
        }
      : {}),
  })

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: payload,
        signal: AbortSignal.timeout(attachments && attachments.length > 0 ? 20000 : 10000),
      })
    } catch (error) {
      if (attempt === 0) {
        await retraso(1500)
        continue
      }
      throw errorRed(error)
    }

    if (response.ok) return

    if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
      await retraso(1500)
      continue
    }
    throw await errorRespuesta(response)
  }
}
