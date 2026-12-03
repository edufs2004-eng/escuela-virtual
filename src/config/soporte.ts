export const MOTIVOS_SOPORTE = [
  { codigo: 'pago', texto: 'No se procesó el pago' },
  { codigo: 'contrasena', texto: 'No se pudo crear la contraseña' },
  { codigo: 'edad', texto: 'Caso especial de edad (NEE o estudios interrumpidos)' },
  { codigo: 'otro', texto: 'Otro' },
] as const
export type CodigoMotivoSoporte = (typeof MOTIVOS_SOPORTE)[number]['codigo']
