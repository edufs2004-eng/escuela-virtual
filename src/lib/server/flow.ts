import { createHmac } from 'node:crypto'

type FlowParams = Record<string, string | number>

interface FlowConfig {
  apiUrl: string
  apiKey: string
  secretKey: string
}

interface FlowResponse {
  url: string
  token: string
  flowOrder: string | number
}

export class FlowConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FlowConfigurationError'
  }
}

export function getFlowConfig(): FlowConfig {
  const apiUrl = process.env.FLOW_API_URL?.trim()
  const apiKey = process.env.FLOW_API_KEY?.trim()
  const secretKey = process.env.FLOW_SECRET_KEY?.trim()

  if (!apiUrl || !apiKey || !secretKey) {
    throw new FlowConfigurationError('Falta configurar las credenciales de Flow.')
  }

  try {
    const parsedUrl = new URL(apiUrl)
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error()
  } catch {
    throw new FlowConfigurationError('La URL de Flow no tiene un formato válido.')
  }

  return { apiUrl: apiUrl.replace(/\/+$/, ''), apiKey, secretKey }
}

export function firmar(params: FlowParams): string {
  const { secretKey } = getFlowConfig()
  const concatenated = Object.keys(params)
    .filter((name) => name !== 's')
    .sort()
    .map((name) => `${name}${params[name]}`)
    .join('')

  return createHmac('sha256', secretKey).update(concatenated).digest('hex')
}

function parametrosFirmados(params: FlowParams, config: FlowConfig): FlowParams {
  const unsigned = { ...params, apiKey: config.apiKey }
  return { ...unsigned, s: firmar(unsigned) }
}

async function leerRespuesta(response: Response) {
  const text = await response.text()
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function extraerMensajeFlow(data: unknown, fallback: string) {
  if (typeof data !== 'object' || data === null) return fallback
  const row = data as Record<string, unknown>
  if (typeof row.message === 'string') return row.message
  if (typeof row.error === 'string') return row.error
  return fallback
}

export async function flowPost(path: string, params: FlowParams): Promise<unknown> {
  const config = getFlowConfig()
  const signedParams = parametrosFirmados(params, config)
  const body = new URLSearchParams()
  for (const [name, value] of Object.entries(signedParams)) {
    body.set(name, String(value))
  }

  const response = await fetch(`${config.apiUrl}/${path.replace(/^\/+/, '')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(10000),
  })
  const data = await leerRespuesta(response)

  if (!response.ok) {
    const row = typeof data === 'object' && data !== null
      ? data as Record<string, unknown>
      : {}
    const flowCode = typeof row.code === 'string' || typeof row.code === 'number'
      ? ` (${row.code})`
      : ''
    const message = extraerMensajeFlow(data, response.statusText || 'Error de Flow')
    throw new Error(`Flow respondió HTTP ${response.status}${flowCode}: ${message}`)
  }

  return data
}

export async function flowGet(path: string, params: FlowParams): Promise<unknown> {
  const config = getFlowConfig()
  const signedParams = parametrosFirmados(params, config)
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(signedParams)) {
    query.set(name, String(value))
  }

  const response = await fetch(`${config.apiUrl}/${path.replace(/^\/+/, '')}?${query.toString()}`, {
    method: 'GET',
    signal: AbortSignal.timeout(10000),
  })
  const data = await leerRespuesta(response)

  if (!response.ok) {
    const row = typeof data === 'object' && data !== null
      ? data as Record<string, unknown>
      : {}
    const flowCode = typeof row.code === 'string' || typeof row.code === 'number'
      ? ` (${row.code})`
      : ''
    const message = extraerMensajeFlow(data, response.statusText || 'Error de Flow')
    throw new Error(`Flow respondió HTTP ${response.status}${flowCode}: ${message}`)
  }

  return data
}

export async function crearOrdenPago({
  commerceOrder,
  subject,
  amount,
  email,
  urlConfirmation,
  urlReturn,
  timeout,
}: {
  commerceOrder: string
  subject: string
  amount: number
  email: string
  urlConfirmation: string
  urlReturn: string
  timeout: number
}): Promise<FlowResponse> {
  const data = await flowPost('/payment/create', {
    commerceOrder,
    subject,
    amount,
    currency: 'CLP',
    email,
    paymentMethod: 9,
    urlConfirmation,
    urlReturn,
    timeout,
  })

  if (
    typeof data !== 'object'
    || data === null
    || typeof (data as Record<string, unknown>).url !== 'string'
    || typeof (data as Record<string, unknown>).token !== 'string'
    || !(
      typeof (data as Record<string, unknown>).flowOrder === 'string'
      || typeof (data as Record<string, unknown>).flowOrder === 'number'
    )
  ) {
    throw new Error('Flow devolvió una respuesta de creación de pago inválida.')
  }

  return data as FlowResponse
}

export async function obtenerEstadoPago(token: string): Promise<unknown> {
  return flowGet('/payment/getStatus', { token })
}
