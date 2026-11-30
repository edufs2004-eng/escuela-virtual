import 'server-only'

interface CorreoOptions {
  to: string
  subject: string
  html: string
  text: string
}

export async function enviarCorreo({ to, subject, html, text }: CorreoOptions): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim()
  if (!apiKey || !from) {
    throw new Error('Falta configurar el servicio de correo.')
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to, subject, html, text }),
    signal: AbortSignal.timeout(10000),
  })

  if (!response.ok) {
    throw new Error(`Resend respondió HTTP ${response.status}.`)
  }
}
