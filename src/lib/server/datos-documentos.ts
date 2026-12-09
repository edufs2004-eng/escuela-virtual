import 'server-only'
import type { getSupabaseAdminClient } from '@/lib/supabase-admin'
import type { DatosContrato } from '@/lib/server/contrato-pdf'

// ---------------------------------------------------------------------
// Datos de una matrícula confirmada para el contrato PDF y el correo de
// bienvenida (función SQL datos_documentos_matricula, archivo 12).
// ---------------------------------------------------------------------

export interface DatosDocumentos {
  reservaId: string
  nivel: string
  estudiante: { nombre: string; tipoId: string; numeroId: string; email: string }
  apoderado: {
    nombre: string
    tipoId: string
    numeroId: string
    email: string
    telefono: string
  }
  matriculaClp: number | null
  arancelClp: number | null
  descuentoArancel: {
    porcentaje: number
    arancelLista: number
    descuentoClp: number
    arancelFinal: number
  } | null
  pago: { monto: number; flowOrder: string | null; pagadoEn: Date | null } | null
  clases: Array<{ asignatura: string; horario: string | null }>
  retracto: {
    banco: string
    tipoCuenta: string
    numeroCuenta: string
    titularNombre: string
    titularRut: string
    correo: string
  } | null
}

function esRegistro(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function texto(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function entero(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  return null
}

function fecha(value: unknown): Date | null {
  if (typeof value !== 'string') return null
  const resultado = new Date(value)
  return Number.isNaN(resultado.getTime()) ? null : resultado
}

/** Interpreta el JSON de datos_documentos_matricula. null si faltan datos esenciales. */
export function parsearDatosDocumentos(value: unknown): DatosDocumentos | null {
  if (!esRegistro(value) || !esRegistro(value.estudiante) || !esRegistro(value.apoderado)) return null
  const { estudiante, apoderado } = value

  const reservaId = texto(value.reserva_id)
  const nivel = texto(value.nivel)
  const estudianteNombre = texto(estudiante.nombre)
  const estudianteEmail = texto(estudiante.email)
  const apoderadoNombre = texto(apoderado.nombre)
  const apoderadoEmail = texto(apoderado.email)
  if (!reservaId || !nivel || !estudianteNombre || !estudianteEmail || !apoderadoNombre || !apoderadoEmail) {
    return null
  }

  let pago: DatosDocumentos['pago'] = null
  if (esRegistro(value.pago)) {
    const monto = entero(value.pago.monto)
    if (monto !== null) {
      const orden = entero(value.pago.flow_order)
      pago = { monto, flowOrder: orden !== null ? String(orden) : null, pagadoEn: fecha(value.pago.pagado_en) }
    }
  }

  const clases = Array.isArray(value.clases)
    ? value.clases.flatMap((clase) => {
        if (!esRegistro(clase)) return []
        const asignatura = texto(clase.asignatura)
        return asignatura ? [{ asignatura, horario: texto(clase.horario) }] : []
      })
    : []

  let retracto: DatosDocumentos['retracto'] = null
  if (esRegistro(value.retracto)) {
    const r = value.retracto
    const banco = texto(r.banco)
    const tipoCuenta = texto(r.tipo_cuenta)
    const numeroCuenta = texto(r.numero_cuenta)
    const titularNombre = texto(r.titular_nombre)
    const titularRut = texto(r.titular_rut)
    const correo = texto(r.correo)
    if (banco && tipoCuenta && numeroCuenta && titularNombre && titularRut && correo) {
      retracto = { banco, tipoCuenta, numeroCuenta, titularNombre, titularRut, correo }
    }
  }

  return {
    reservaId,
    nivel,
    estudiante: {
      nombre: estudianteNombre,
      tipoId: texto(estudiante.tipo_id) ?? '',
      numeroId: texto(estudiante.numero_id) ?? '',
      email: estudianteEmail,
    },
    apoderado: {
      nombre: apoderadoNombre,
      tipoId: texto(apoderado.tipo_id) ?? 'RUN',
      numeroId: texto(apoderado.numero_id) ?? '',
      email: apoderadoEmail,
      telefono: texto(apoderado.telefono) ?? '',
    },
    matriculaClp: entero(value.matricula_clp),
    arancelClp: entero(value.arancel_clp),
    descuentoArancel: null,
    pago,
    clases,
    retracto,
  }
}

export async function obtenerDatosDocumentos(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  reservaId: string,
): Promise<DatosDocumentos | null> {
  const { data, error } = await supabase.rpc('datos_documentos_matricula', { p_reserva_id: reservaId })
  if (error) {
    console.error('datos_documentos_matricula_fallo', { reservaId, code: error.code })
    return null
  }
  const datos = parsearDatosDocumentos(data)
  if (!datos) {
    console.error('datos_documentos_matricula_incompletos', { reservaId })
    return null
  }

  const { data: descuentoData, error: descuentoError } = await supabase.rpc(
    'descuento_arancel_matricula',
    { p_reserva_id: reservaId },
  )
  if (descuentoError) {
    console.error('descuento_arancel_matricula_fallo', { reservaId, code: descuentoError.code })
    return null
  }

  const descuento = Array.isArray(descuentoData) ? descuentoData[0] : descuentoData
  if (esRegistro(descuento)) {
    const { porcentaje, arancel_lista, descuento_clp, arancel_final } = descuento
    if (
      typeof porcentaje === 'number'
      && Number.isSafeInteger(porcentaje)
      && typeof arancel_lista === 'number'
      && Number.isSafeInteger(arancel_lista)
      && typeof descuento_clp === 'number'
      && Number.isSafeInteger(descuento_clp)
      && typeof arancel_final === 'number'
      && Number.isSafeInteger(arancel_final)
    ) {
      datos.descuentoArancel = {
        porcentaje,
        arancelLista: arancel_lista,
        descuentoClp: descuento_clp,
        arancelFinal: arancel_final,
      }
      datos.arancelClp = datos.descuentoArancel.arancelFinal
    }
  }

  return datos
}

/** Datos del contrato a partir de la matrícula. null si aún no hay pago aprobado. */
export function datosContrato(d: DatosDocumentos): DatosContrato | null {
  if (!d.pago) return null
  const pagoTotal = d.matriculaClp !== null
    && d.arancelClp !== null
    && d.arancelClp > 0
    && d.pago.monto >= d.matriculaClp + d.arancelClp
  return {
    folio: d.pago.flowOrder ?? d.reservaId.slice(0, 8).toUpperCase(),
    fechaPago: d.pago.pagadoEn ?? new Date(),
    modalidad: pagoTotal ? 'pago_total' : 'reserva',
    apoderado: {
      nombre: d.apoderado.nombre,
      tipoDocumento: d.apoderado.tipoId,
      numeroDocumento: d.apoderado.numeroId,
      email: d.apoderado.email,
      telefono: d.apoderado.telefono,
    },
    estudianteNombre: d.estudiante.nombre,
    nivel: d.nivel,
    montoPagado: d.pago.monto,
    matriculaNivel: d.matriculaClp,
    arancelNivel: d.arancelClp,
    descuentoHermano: d.descuentoArancel
      ? {
          porcentaje: d.descuentoArancel.porcentaje,
          arancelLista: d.descuentoArancel.arancelLista,
        }
      : null,
  }
}
