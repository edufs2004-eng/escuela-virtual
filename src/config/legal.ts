// Datos que aparecen en los Términos y Condiciones, en el contrato PDF y en
// los correos a las familias. Si Administración cambia alguno, se edita
// SOLO aquí y queda igual en todos lados.

/** Correo para ejercer el derecho a retracto y para consultas administrativas. */
export const CORREO_ADMINISTRACION = 'administracion@esenciacv.com'

/**
 * Valores 2027 que citan los Términos y el contrato. Deben coincidir con la
 * tabla aranceles_nivel de Supabase (lo que se cobra) y con la portada.
 */
export const VALORES_2027 = {
  primerCiclo: { niveles: '1° a 4° Básico', matricula: 75000, arancel: 600000 },
  segundoCiclo: { niveles: '5° Básico a 4° Medio', matricula: 95000, arancel: 750000 },
} as const

/**
 * Descuento por hermano en el Arancel Anual 2027 (desde el 2.º hijo del mismo apoderado).
 * Debe coincidir con la fila 'hermano' de descuentos_config en Supabase (lo que se aplica).
 */
export const DESCUENTO_HERMANO = { porcentaje: 20 } as const

export function formatoClp(valor: number): string {
  return `$${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(valor)}`
}
