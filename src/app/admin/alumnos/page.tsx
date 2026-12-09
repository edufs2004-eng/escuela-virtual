'use client'

import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Search,
  X,
} from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import DescuentoHermanoModal, {
  type DescuentoHermanoAdminRow,
  type HermanoSugerido,
  parseDescuentoHermanoAdminRow,
} from '@/app/admin/DescuentoHermanoModal'

type ReservaEstado = 'confirmada' | 'activa' | 'pago_pendiente' | 'cancelada' | 'expirada'
type NullableString = string | null
type NullableNumber = number | null
type Tab = 'matriculas' | 'cuentas'
type RolFiltro = 'todos' | 'admin' | 'docente' | 'alumno'
type AccionDescuentoHermano = 'aplicar' | 'quitar'

interface Matricula {
  reserva_id: string
  creada_en: string
  nivel: string
  estado: ReservaEstado
  estudiante_nombre: NullableString
  estudiante_documento: NullableString
  estudiante_email: NullableString
  apoderado_nombre: NullableString
  apoderado_documento: NullableString
  apoderado_email: NullableString
  apoderado_telefono: NullableString
  pago_estado: NullableString
  pago_monto: NullableNumber
  contrasena_creada: boolean
  datos_bancarios: boolean
}

interface DatosFicha {
  estudiante_nombre: NullableString
  estudiante_tipo_id: NullableString
  estudiante_numero_id: NullableString
  estudiante_fecha_nacimiento: NullableString
  estudiante_nacionalidad: NullableString
  estudiante_colegio_procedencia: NullableString
  estudiante_email: NullableString
  apoderado_nombre: NullableString
  apoderado_tipo_id: NullableString
  apoderado_numero_id: NullableString
  apoderado_direccion: NullableString
  apoderado_comuna: NullableString
  apoderado_email: NullableString
  apoderado_telefono: NullableString
  emergencia_nombre: NullableString
  emergencia_telefono: NullableString
  emergencia_parentesco: NullableString
  forma_pago_arancel: NullableString
  consentimiento_at: NullableString
}

interface Documento {
  id: string
  tipo: string
  tipo_nombre: string
  nombre_original: string
  ruta: string
  mime: NullableString
  tamano_bytes: number
  subido_en: string
}

interface Pago {
  id: string
  estado: string
  monto: number
  motivo: NullableString
  flow_order: NullableString
  creado_en: string
  actualizado_en: string
  nota_revision: NullableString
}

interface Clase {
  bloque_id: string
  asignatura: string
  horario: string
  profesor: NullableString
  classroom_url: NullableString
}

interface Cuenta {
  alumno_id: string
  email: string
  rol: string
  nombre: NullableString
  creada_en: string
  contrasena_creada_en: NullableString
  correo_bienvenida_en: NullableString
}

interface DatosBancarios {
  banco: string
  tipo_cuenta: string
  numero_cuenta: string
  titular_nombre: string
  titular_rut: string
  correo: string
  created_at: string
  updated_at: string
}

interface Ficha {
  reserva: {
    id: string
    nivel: string
    estado: string
    creada_en: string
    vence_en: NullableString
  }
  arancel_clp: NullableNumber
  datos: DatosFicha | null
  documentos: Documento[]
  pagos: Pago[]
  clases: Clase[]
  cuenta: Cuenta | null
  datos_bancarios: DatosBancarios | null
}

interface PerfilAdmin {
  usuario_id: string
  email: string
  rol: string
  nombre: NullableString
  creado_en: string
  ultimo_ingreso: NullableString
  reserva_id: NullableString
  nivel: NullableString
  contrasena_creada: boolean | null
}

const ZONA_HORARIA = 'America/Santiago'
const FORMATO_CLP = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
})
const ESTADOS_RESERVA = new Set<ReservaEstado>([
  'confirmada',
  'activa',
  'pago_pendiente',
  'cancelada',
  'expirada',
])
const CAMPOS_DATOS_FICHA: (keyof DatosFicha)[] = [
  'estudiante_nombre',
  'estudiante_tipo_id',
  'estudiante_numero_id',
  'estudiante_fecha_nacimiento',
  'estudiante_nacionalidad',
  'estudiante_colegio_procedencia',
  'estudiante_email',
  'apoderado_nombre',
  'apoderado_tipo_id',
  'apoderado_numero_id',
  'apoderado_direccion',
  'apoderado_comuna',
  'apoderado_email',
  'apoderado_telefono',
  'emergencia_nombre',
  'emergencia_telefono',
  'emergencia_parentesco',
  'forma_pago_arancel',
  'consentimiento_at',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isNullableString(value: unknown): value is NullableString {
  return value === null || isString(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNullableNumber(value: unknown): value is NullableNumber {
  return value === null || isNumber(value)
}

function parseArray<T>(value: unknown, parseItem: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null
  const parsed: T[] = []
  for (const item of value) {
    const result = parseItem(item)
    if (result === null) return null
    parsed.push(result)
  }
  return parsed
}

function parseMatricula(value: unknown): Matricula | null {
  if (!isRecord(value)) return null
  if (
    !isString(value.reserva_id)
    || !isString(value.creada_en)
    || !isString(value.nivel)
    || !isString(value.estado)
    || !ESTADOS_RESERVA.has(value.estado as ReservaEstado)
    || !isNullableString(value.estudiante_nombre)
    || !isNullableString(value.estudiante_documento)
    || !isNullableString(value.estudiante_email)
    || !isNullableString(value.apoderado_nombre)
    || !isNullableString(value.apoderado_documento)
    || !isNullableString(value.apoderado_email)
    || !isNullableString(value.apoderado_telefono)
    || !isNullableString(value.pago_estado)
    || !isNullableNumber(value.pago_monto)
    || typeof value.contrasena_creada !== 'boolean'
    || typeof value.datos_bancarios !== 'boolean'
  ) {
    return null
  }

  return {
    reserva_id: value.reserva_id,
    creada_en: value.creada_en,
    nivel: value.nivel,
    estado: value.estado as ReservaEstado,
    estudiante_nombre: value.estudiante_nombre,
    estudiante_documento: value.estudiante_documento,
    estudiante_email: value.estudiante_email,
    apoderado_nombre: value.apoderado_nombre,
    apoderado_documento: value.apoderado_documento,
    apoderado_email: value.apoderado_email,
    apoderado_telefono: value.apoderado_telefono,
    pago_estado: value.pago_estado,
    pago_monto: value.pago_monto,
    contrasena_creada: value.contrasena_creada,
    datos_bancarios: value.datos_bancarios,
  }
}

function parseDatosFicha(value: unknown): DatosFicha | null {
  if (!isRecord(value)) return null
  for (const field of CAMPOS_DATOS_FICHA) {
    if (!isNullableString(value[field])) return null
  }
  return {
    estudiante_nombre: value.estudiante_nombre as NullableString,
    estudiante_tipo_id: value.estudiante_tipo_id as NullableString,
    estudiante_numero_id: value.estudiante_numero_id as NullableString,
    estudiante_fecha_nacimiento: value.estudiante_fecha_nacimiento as NullableString,
    estudiante_nacionalidad: value.estudiante_nacionalidad as NullableString,
    estudiante_colegio_procedencia: value.estudiante_colegio_procedencia as NullableString,
    estudiante_email: value.estudiante_email as NullableString,
    apoderado_nombre: value.apoderado_nombre as NullableString,
    apoderado_tipo_id: value.apoderado_tipo_id as NullableString,
    apoderado_numero_id: value.apoderado_numero_id as NullableString,
    apoderado_direccion: value.apoderado_direccion as NullableString,
    apoderado_comuna: value.apoderado_comuna as NullableString,
    apoderado_email: value.apoderado_email as NullableString,
    apoderado_telefono: value.apoderado_telefono as NullableString,
    emergencia_nombre: value.emergencia_nombre as NullableString,
    emergencia_telefono: value.emergencia_telefono as NullableString,
    emergencia_parentesco: value.emergencia_parentesco as NullableString,
    forma_pago_arancel: value.forma_pago_arancel as NullableString,
    consentimiento_at: value.consentimiento_at as NullableString,
  }
}

function parseDocumento(value: unknown): Documento | null {
  if (
    !isRecord(value)
    || !isString(value.id)
    || !isString(value.tipo)
    || !isString(value.tipo_nombre)
    || !isString(value.nombre_original)
    || !isString(value.ruta)
    || !isNullableString(value.mime)
    || !isNumber(value.tamano_bytes)
    || !isString(value.subido_en)
  ) return null
  return {
    id: value.id,
    tipo: value.tipo,
    tipo_nombre: value.tipo_nombre,
    nombre_original: value.nombre_original,
    ruta: value.ruta,
    mime: value.mime,
    tamano_bytes: value.tamano_bytes,
    subido_en: value.subido_en,
  }
}

function parsePago(value: unknown): Pago | null {
  if (
    !isRecord(value)
    || !isString(value.id)
    || !isString(value.estado)
    || !isNumber(value.monto)
    || !isNullableString(value.motivo)
    || !isNullableString(value.flow_order)
    || !isString(value.creado_en)
    || !isString(value.actualizado_en)
    || !isNullableString(value.nota_revision)
  ) return null
  return {
    id: value.id,
    estado: value.estado,
    monto: value.monto,
    motivo: value.motivo,
    flow_order: value.flow_order,
    creado_en: value.creado_en,
    actualizado_en: value.actualizado_en,
    nota_revision: value.nota_revision,
  }
}

function parseClase(value: unknown): Clase | null {
  if (
    !isRecord(value)
    || !isString(value.bloque_id)
    || !isString(value.asignatura)
    || !isString(value.horario)
    || !isNullableString(value.profesor)
    || !isNullableString(value.classroom_url)
  ) return null
  return {
    bloque_id: value.bloque_id,
    asignatura: value.asignatura,
    horario: value.horario,
    profesor: value.profesor,
    classroom_url: value.classroom_url,
  }
}

function parseCuenta(value: unknown): Cuenta | null {
  if (
    !isRecord(value)
    || !isString(value.alumno_id)
    || !isString(value.email)
    || !isString(value.rol)
    || !isNullableString(value.nombre)
    || !isString(value.creada_en)
    || !isNullableString(value.contrasena_creada_en)
    || !isNullableString(value.correo_bienvenida_en)
  ) return null
  return {
    alumno_id: value.alumno_id,
    email: value.email,
    rol: value.rol,
    nombre: value.nombre,
    creada_en: value.creada_en,
    contrasena_creada_en: value.contrasena_creada_en,
    correo_bienvenida_en: value.correo_bienvenida_en,
  }
}

function parseDatosBancarios(value: unknown): DatosBancarios | null {
  if (
    !isRecord(value)
    || !isString(value.banco)
    || !isString(value.tipo_cuenta)
    || !isString(value.numero_cuenta)
    || !isString(value.titular_nombre)
    || !isString(value.titular_rut)
    || !isString(value.correo)
    || !isString(value.created_at)
    || !isString(value.updated_at)
  ) return null
  return {
    banco: value.banco,
    tipo_cuenta: value.tipo_cuenta,
    numero_cuenta: value.numero_cuenta,
    titular_nombre: value.titular_nombre,
    titular_rut: value.titular_rut,
    correo: value.correo,
    created_at: value.created_at,
    updated_at: value.updated_at,
  }
}

function parseFicha(value: unknown): Ficha | null {
  if (!isRecord(value) || !isRecord(value.reserva)) return null
  const reserva = value.reserva
  if (
    !isString(reserva.id)
    || !isString(reserva.nivel)
    || !isString(reserva.estado)
    || !isString(reserva.creada_en)
    || !isNullableString(reserva.vence_en)
    || !isNullableNumber(value.arancel_clp)
  ) return null

  let datos: DatosFicha | null = null
  if (value.datos !== null) {
    const parsedDatos = parseDatosFicha(value.datos)
    if (!parsedDatos) return null
    datos = parsedDatos
  }

  const documentos = parseArray(value.documentos, parseDocumento)
  const pagos = parseArray(value.pagos, parsePago)
  const clases = parseArray(value.clases, parseClase)
  if (!documentos || !pagos || !clases) return null

  let cuenta: Cuenta | null = null
  if (value.cuenta !== null) {
    const parsedCuenta = parseCuenta(value.cuenta)
    if (!parsedCuenta) return null
    cuenta = parsedCuenta
  }

  let datosBancarios: DatosBancarios | null = null
  if (value.datos_bancarios !== null) {
    const parsedDatosBancarios = parseDatosBancarios(value.datos_bancarios)
    if (!parsedDatosBancarios) return null
    datosBancarios = parsedDatosBancarios
  }

  return {
    reserva: {
      id: reserva.id,
      nivel: reserva.nivel,
      estado: reserva.estado,
      creada_en: reserva.creada_en,
      vence_en: reserva.vence_en,
    },
    arancel_clp: value.arancel_clp,
    datos,
    documentos,
    pagos,
    clases,
    cuenta,
    datos_bancarios: datosBancarios,
  }
}

function parsePerfil(value: unknown): PerfilAdmin | null {
  if (
    !isRecord(value)
    || !isString(value.usuario_id)
    || !isString(value.email)
    || !isString(value.rol)
    || !isNullableString(value.nombre)
    || !isString(value.creado_en)
    || !isNullableString(value.ultimo_ingreso)
    || !isNullableString(value.reserva_id)
    || !isNullableString(value.nivel)
    || (value.contrasena_creada !== null && typeof value.contrasena_creada !== 'boolean')
  ) return null
  return {
    usuario_id: value.usuario_id,
    email: value.email,
    rol: value.rol,
    nombre: value.nombre,
    creado_en: value.creado_en,
    ultimo_ingreso: value.ultimo_ingreso,
    reserva_id: value.reserva_id,
    nivel: value.nivel,
    contrasena_creada: value.contrasena_creada,
  }
}

function errorDeAcceso(error: { code?: string }, mensaje: string): string {
  return error.code === '42501' ? 'Acceso solo para administración.' : mensaje
}

function formatearFecha(value: string | null): string {
  if (!value) return '—'
  const normalizada = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value
  const fecha = new Date(normalizada)
  if (Number.isNaN(fecha.getTime())) return value
  return fecha.toLocaleString('es-CL', { timeZone: ZONA_HORARIA })
}

function mostrar(value: string | null | undefined): string {
  return value?.trim() || '—'
}

function formatearTamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function etiquetaCuenta(tipo: string): string {
  if (tipo === 'corriente') return 'Cuenta corriente'
  if (tipo === 'vista') return 'Cuenta vista / CuentaRUT'
  if (tipo === 'ahorro') return 'Cuenta de ahorro'
  return tipo
}

function Dato({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm text-[#1A2C42]">{value}</dd>
    </div>
  )
}

function NombreEstudiante({ matricula }: { matricula: Matricula }) {
  return (
    <>
      <span className="block font-semibold text-[#1A2C42]">
        {mostrar(matricula.estudiante_nombre)}
      </span>
      <span className="mt-1 block text-xs text-slate-500">
        {mostrar(matricula.estudiante_documento)}
      </span>
    </>
  )
}

function EstadoPill({ estado }: { estado: string }) {
  return (
    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
      {estado.replaceAll('_', ' ')}
    </span>
  )
}

function MatriculasTable({
  rows,
  onOpen,
}: {
  rows: Matricula[]
  onOpen: (id: string) => void
}) {
  if (rows.length === 0) {
    return (
      <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
        No se encontraron matrículas.
      </p>
    )
  }

  const activateOnKey = (event: ReactKeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(id)
    }
  }

  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm lg:block">
        <table className="w-full min-w-[1120px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th scope="col" className="px-4 py-3">Estudiante</th>
              <th scope="col" className="px-4 py-3">Nivel</th>
              <th scope="col" className="px-4 py-3">Apoderado</th>
              <th scope="col" className="px-4 py-3">Pago</th>
              <th scope="col" className="px-4 py-3">Contraseña</th>
              <th scope="col" className="px-4 py-3">Datos bancarios</th>
              <th scope="col" className="px-4 py-3">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((matricula) => (
              <tr
                key={matricula.reserva_id}
                tabIndex={0}
                onClick={() => onOpen(matricula.reserva_id)}
                onKeyDown={(event) => activateOnKey(event, matricula.reserva_id)}
                className="cursor-pointer hover:bg-blue-50/60 focus-visible:outline-2 focus-visible:outline-[#4B8ECB]"
              >
                <th scope="row" className="px-4 py-4 font-normal">
                  <NombreEstudiante matricula={matricula} />
                </th>
                <td className="px-4 py-4">{matricula.nivel}</td>
                <td className="max-w-64 px-4 py-4">
                  <span className="block font-medium">{mostrar(matricula.apoderado_nombre)}</span>
                  <span className="mt-1 block text-xs text-slate-500">{mostrar(matricula.apoderado_telefono)}</span>
                  <span className="mt-1 block break-all text-xs text-slate-500">{mostrar(matricula.apoderado_email)}</span>
                </td>
                <td className="px-4 py-4">
                  <span className="block">{matricula.pago_estado ?? 'Sin pago'}</span>
                  {matricula.pago_monto !== null && (
                    <span className="mt-1 block text-xs text-slate-500">
                      {FORMATO_CLP.format(matricula.pago_monto)}
                    </span>
                  )}
                </td>
                <td className="px-4 py-4">{matricula.contrasena_creada ? '✓' : 'Pendiente'}</td>
                <td className="px-4 py-4">{matricula.datos_bancarios ? '✓' : 'Falta'}</td>
                <td className="px-4 py-4"><EstadoPill estado={matricula.estado} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 lg:hidden">
        {rows.map((matricula) => (
          <button
            key={matricula.reserva_id}
            type="button"
            onClick={() => onOpen(matricula.reserva_id)}
            className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-[#5B9CD8] focus-visible:outline-2 focus-visible:outline-[#4B8ECB]"
          >
            <div className="flex items-start justify-between gap-3">
              <div><NombreEstudiante matricula={matricula} /></div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{matricula.nivel}</span>
              <EstadoPill estado={matricula.estado} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="col-span-2">
                <dt className="text-xs font-semibold text-slate-500">Apoderado</dt>
                <dd className="mt-1">{mostrar(matricula.apoderado_nombre)}</dd>
                <dd className="text-xs text-slate-500">{mostrar(matricula.apoderado_telefono)}</dd>
                <dd className="break-all text-xs text-slate-500">{mostrar(matricula.apoderado_email)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500">Pago</dt>
                <dd className="mt-1">{matricula.pago_estado ?? 'Sin pago'}</dd>
                {matricula.pago_monto !== null && <dd>{FORMATO_CLP.format(matricula.pago_monto)}</dd>}
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500">Contraseña</dt>
                <dd className="mt-1">{matricula.contrasena_creada ? '✓' : 'Pendiente'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-500">Datos bancarios</dt>
                <dd className="mt-1">{matricula.datos_bancarios ? '✓' : 'Falta'}</dd>
              </div>
            </dl>
          </button>
        ))}
      </div>
    </>
  )
}

function FichaPanel({
  ficha,
  loading,
  error,
  descuentoHermano,
  descuentoError,
  notice,
  onClose,
  onChooseDiscount,
}: {
  ficha: Ficha | null
  loading: boolean
  error: string
  descuentoHermano: DescuentoHermanoAdminRow | null
  descuentoError: string
  notice: string
  onClose: () => void
  onChooseDiscount: (accion: AccionDescuentoHermano) => void
}) {
  const [documentoError, setDocumentoError] = useState<string | null>(null)
  const [copyMessage, setCopyMessage] = useState('')
  const [copying, setCopying] = useState(false)
  const datosBancarios = ficha?.datos_bancarios ?? null

  const abrirDocumento = async (documento: Documento) => {
    setDocumentoError(null)
    try {
      const { data, error: storageError } = await getSupabaseClient()
        .storage
        .from('documentos-matricula')
        .createSignedUrl(documento.ruta, 120)
      if (storageError || !data?.signedUrl) {
        setDocumentoError(documento.id)
        return
      }
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
    } catch {
      setDocumentoError(documento.id)
    }
  }

  const copiarDatosBancarios = async (datos: DatosBancarios) => {
    setCopying(true)
    setCopyMessage('')
    const contenido = [
      `Banco: ${datos.banco}`,
      `Tipo de cuenta: ${etiquetaCuenta(datos.tipo_cuenta)}`,
      `Número de cuenta: ${datos.numero_cuenta}`,
      `Titular: ${datos.titular_nombre}`,
      `RUT: ${datos.titular_rut}`,
      `Correo: ${datos.correo}`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(contenido)
      setCopyMessage('Datos copiados.')
    } catch {
      setCopyMessage('No se pudieron copiar los datos.')
    } finally {
      setCopying(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="ficha-title"
        className="flex h-full w-full max-w-3xl flex-col bg-[#EAF2F8] shadow-2xl"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-7">
          <div className="min-w-0">
            <h2 id="ficha-title" className="text-xl font-extrabold text-[#1A2C42]">Ficha de matrícula</h2>
            {ficha && (
              <p className="mt-1 truncate text-sm text-slate-600">
                {mostrar(ficha.datos?.estudiante_nombre)} · {ficha.reserva.nivel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ficha"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {loading && (
            <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-600 shadow-sm">
              Cargando ficha…
            </p>
          )}
          {!loading && error && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
              {error}
            </p>
          )}
          {!loading && ficha && (
            <div className="space-y-4">
              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">Matrícula</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {ficha.reserva.nivel} · <EstadoPill estado={ficha.reserva.estado} />
                    </p>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <p>Creada: {formatearFecha(ficha.reserva.creada_en)}</p>
                    <p className="mt-1">Vence: {formatearFecha(ficha.reserva.vence_en)}</p>
                  </div>
                </div>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-xs font-semibold text-slate-500">Arancel</dt>
                    <dd className="mt-1 break-words text-sm text-[#1A2C42]">
                      {descuentoHermano?.estado_descuento === 'aplicado' ? (
                        <>
                          {descuentoHermano.arancel_final === null
                            ? '—'
                            : FORMATO_CLP.format(descuentoHermano.arancel_final)}
                          {' (lista '}
                          {FORMATO_CLP.format(descuentoHermano.arancel_lista)}
                          {`, −${descuentoHermano.porcentaje}% por hermano: ${descuentoHermano.hermano_nombre ?? '—'})`}
                        </>
                      ) : (
                        ficha.arancel_clp === null ? '—' : FORMATO_CLP.format(ficha.arancel_clp)
                      )}
                    </dd>
                    {descuentoHermano?.estado_descuento === 'aplicado' ? (
                      <button
                        type="button"
                        onClick={() => onChooseDiscount('quitar')}
                        className="mt-2 text-xs font-semibold text-red-700 underline"
                      >
                        Quitar descuento
                      </button>
                    ) : ficha.reserva.estado === 'confirmada' && !descuentoError ? (
                      <button
                        type="button"
                        onClick={() => onChooseDiscount('aplicar')}
                        className="mt-2 text-xs font-semibold text-[#4B8ECB] underline"
                      >
                        Aplicar descuento por hermano
                      </button>
                    ) : null}
                  </div>
                  <Dato
                    label="Modalidad"
                    value={mostrar(ficha.datos?.forma_pago_arancel)}
                  />
                  <Dato label="Consentimiento" value={formatearFecha(ficha.datos?.consentimiento_at ?? null)} />
                </dl>
                {descuentoHermano?.alerta && (
                  <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                    {descuentoHermano.alerta}
                  </p>
                )}
                {descuentoError && (
                  <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                    {descuentoError}
                  </p>
                )}
                {notice && (
                  <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                    {notice}
                  </p>
                )}
              </section>

              {ficha.datos && (
                <>
                  <section className="rounded-2xl bg-white p-5 shadow-sm">
                    <h3 className="font-bold">Estudiante</h3>
                    <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Dato label="Nombre" value={mostrar(ficha.datos.estudiante_nombre)} />
                      <Dato label="Tipo de identificación" value={mostrar(ficha.datos.estudiante_tipo_id)} />
                      <Dato label="Número de identificación" value={mostrar(ficha.datos.estudiante_numero_id)} />
                      <Dato label="Fecha de nacimiento" value={formatearFecha(ficha.datos.estudiante_fecha_nacimiento)} />
                      <Dato label="Nacionalidad" value={mostrar(ficha.datos.estudiante_nacionalidad)} />
                      <Dato label="Colegio de procedencia" value={mostrar(ficha.datos.estudiante_colegio_procedencia)} />
                      <Dato label="Correo" value={mostrar(ficha.datos.estudiante_email)} />
                    </dl>
                  </section>
                  <section className="rounded-2xl bg-white p-5 shadow-sm">
                    <h3 className="font-bold">Apoderado</h3>
                    <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Dato label="Nombre" value={mostrar(ficha.datos.apoderado_nombre)} />
                      <Dato label="Tipo de identificación" value={mostrar(ficha.datos.apoderado_tipo_id)} />
                      <Dato label="Número de identificación" value={mostrar(ficha.datos.apoderado_numero_id)} />
                      <Dato label="Dirección" value={mostrar(ficha.datos.apoderado_direccion)} />
                      <Dato label="Comuna" value={mostrar(ficha.datos.apoderado_comuna)} />
                      <Dato label="Correo" value={mostrar(ficha.datos.apoderado_email)} />
                      <Dato label="Teléfono" value={mostrar(ficha.datos.apoderado_telefono)} />
                    </dl>
                  </section>
                  <section className="rounded-2xl bg-white p-5 shadow-sm">
                    <h3 className="font-bold">Contacto de emergencia</h3>
                    <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                      <Dato label="Nombre" value={mostrar(ficha.datos.emergencia_nombre)} />
                      <Dato label="Teléfono" value={mostrar(ficha.datos.emergencia_telefono)} />
                      <Dato label="Parentesco" value={mostrar(ficha.datos.emergencia_parentesco)} />
                    </dl>
                  </section>
                </>
              )}

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">Clases</h3>
                {ficha.clases.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-600">No hay clases asociadas.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {ficha.clases.map((clase) => (
                      <li key={clase.bloque_id} className="py-3 first:pt-1 last:pb-0">
                        <p className="font-semibold">{clase.asignatura}</p>
                        <p className="mt-1 text-sm text-slate-600">{clase.horario}</p>
                        <p className="mt-1 text-sm text-slate-600">Profesor: {mostrar(clase.profesor)}</p>
                        {clase.classroom_url ? (
                          <a
                            href={clase.classroom_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#4B8ECB] underline"
                          >
                            Abrir Classroom <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        ) : (
                          <p className="mt-2 text-sm text-slate-500">Classroom: próximamente</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">Documentos</h3>
                {ficha.documentos.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-600">No hay documentos registrados.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {ficha.documentos.map((documento) => (
                      <li key={documento.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-start gap-3">
                          <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#4B8ECB]" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold">{documento.nombre_original}</p>
                            <p className="mt-1 text-xs text-slate-500">
                              {documento.tipo_nombre} · {formatearTamano(documento.tamano_bytes)}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          {documentoError === documento.id && (
                            <span role="alert" className="text-xs text-red-700">
                              No se pudo abrir el documento.
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void abrirDocumento(documento)}
                            className="inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"
                          >
                            Ver
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">Pagos</h3>
                {ficha.pagos.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-600">No hay pagos registrados.</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {ficha.pagos.map((pago) => (
                      <li key={pago.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <EstadoPill estado={pago.estado} />
                          <span className="font-bold">{FORMATO_CLP.format(pago.monto)}</span>
                        </div>
                        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                          <Dato label="Motivo" value={mostrar(pago.motivo)} />
                          <Dato label="Flow order" value={mostrar(pago.flow_order)} />
                          <Dato label="Creado" value={formatearFecha(pago.creado_en)} />
                          <Dato label="Actualizado" value={formatearFecha(pago.actualizado_en)} />
                          <Dato label="Nota de revisión" value={mostrar(pago.nota_revision)} />
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">Cuenta</h3>
                {!ficha.cuenta ? (
                  <p className="mt-3 text-sm text-slate-600">No hay cuenta de alumno asociada.</p>
                ) : (
                  <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Dato label="Correo" value={ficha.cuenta.email} />
                    <Dato label="Nombre" value={mostrar(ficha.cuenta.nombre)} />
                    <Dato label="Rol" value={ficha.cuenta.rol} />
                    <Dato label="Creada" value={formatearFecha(ficha.cuenta.creada_en)} />
                    <Dato label="Contraseña creada" value={formatearFecha(ficha.cuenta.contrasena_creada_en)} />
                    <Dato label="Correo de bienvenida" value={formatearFecha(ficha.cuenta.correo_bienvenida_en)} />
                  </dl>
                )}
              </section>

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="font-bold">Datos bancarios</h3>
                  {datosBancarios && (
                    <button
                      type="button"
                      onClick={() => void copiarDatosBancarios(datosBancarios)}
                      disabled={copying}
                      className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
                    >
                      {copyMessage === 'Datos copiados.'
                        ? <Check className="h-4 w-4" aria-hidden="true" />
                        : <Copy className="h-4 w-4" aria-hidden="true" />}
                      {copying ? 'Copiando…' : 'Copiar datos'}
                    </button>
                  )}
                </div>
                {!datosBancarios ? (
                  <p className="mt-3 text-sm text-slate-600">
                    La familia aún no ingresa los datos bancarios.
                  </p>
                ) : (
                  <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Dato label="Banco" value={datosBancarios.banco} />
                    <Dato label="Tipo de cuenta" value={etiquetaCuenta(datosBancarios.tipo_cuenta)} />
                    <Dato label="Número de cuenta" value={datosBancarios.numero_cuenta} />
                    <Dato label="Titular" value={datosBancarios.titular_nombre} />
                    <Dato label="RUT" value={datosBancarios.titular_rut} />
                    <Dato label="Correo" value={datosBancarios.correo} />
                    <Dato label="Actualizado" value={formatearFecha(datosBancarios.updated_at)} />
                    {copyMessage && (
                      <p role="status" className="text-sm text-slate-600">{copyMessage}</p>
                    )}
                  </dl>
                )}
              </section>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

export default function AdminAlumnosPage() {
  const [tab, setTab] = useState<Tab>('matriculas')
  const [matriculaSearch, setMatriculaSearch] = useState('')
  const [matriculaSearchDebounced, setMatriculaSearchDebounced] = useState('')
  const [includeUnpaid, setIncludeUnpaid] = useState(false)
  const [matriculas, setMatriculas] = useState<Matricula[]>([])
  const [matriculasLoading, setMatriculasLoading] = useState(false)
  const [matriculasError, setMatriculasError] = useState('')
  const [accountSearch, setAccountSearch] = useState('')
  const [accountSearchDebounced, setAccountSearchDebounced] = useState('')
  const [roleFilter, setRoleFilter] = useState<RolFiltro>('todos')
  const [perfiles, setPerfiles] = useState<PerfilAdmin[]>([])
  const [perfilesLoading, setPerfilesLoading] = useState(false)
  const [perfilesError, setPerfilesError] = useState('')
  const [fichaId, setFichaId] = useState<string | null>(null)
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [fichaLoading, setFichaLoading] = useState(false)
  const [fichaError, setFichaError] = useState('')
  const [fichaDescuentos, setFichaDescuentos] = useState<DescuentoHermanoAdminRow[]>([])
  const [fichaDescuentoError, setFichaDescuentoError] = useState('')
  const [fichaNotice, setFichaNotice] = useState('')
  const [fichaRefreshKey, setFichaRefreshKey] = useState(0)
  const [descuentoModal, setDescuentoModal] = useState<{
    reservaId: string
    estudianteNombre: string
    accion: AccionDescuentoHermano
    hermanosSugeridos: HermanoSugerido[]
  } | null>(null)

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setMatriculaSearchDebounced(matriculaSearch.trim())
    }, 350)
    return () => window.clearTimeout(timeout)
  }, [matriculaSearch])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setAccountSearchDebounced(accountSearch.trim())
    }, 350)
    return () => window.clearTimeout(timeout)
  }, [accountSearch])

  useEffect(() => {
    if (tab !== 'matriculas') return
    let active = true
    const cargar = async () => {
      setMatriculasLoading(true)
      setMatriculasError('')
      try {
        const { data, error } = await getSupabaseClient().rpc('admin_buscar_alumnos', {
          p_texto: matriculaSearchDebounced,
          p_incluir_sin_pago: includeUnpaid,
          p_limite: 50,
        })
        if (error) {
          if (active) setMatriculasError(errorDeAcceso(error, 'No se pudieron cargar las matrículas.'))
          return
        }
        const parsed = parseArray(data, parseMatricula)
        if (!parsed) {
          if (active) setMatriculasError('No se pudieron interpretar las matrículas recibidas.')
          return
        }
        if (active) setMatriculas(parsed)
      } catch {
        if (active) setMatriculasError('No se pudieron cargar las matrículas.')
      } finally {
        if (active) setMatriculasLoading(false)
      }
    }
    void cargar()
    return () => {
      active = false
    }
  }, [tab, matriculaSearchDebounced, includeUnpaid])

  useEffect(() => {
    if (tab !== 'cuentas') return
    let active = true
    const cargar = async () => {
      setPerfilesLoading(true)
      setPerfilesError('')
      try {
        const { data, error } = await getSupabaseClient().rpc('admin_perfiles', {
          p_texto: accountSearchDebounced,
          p_rol: roleFilter === 'todos' ? null : roleFilter,
          p_limite: 100,
        })
        if (error) {
          if (active) setPerfilesError(errorDeAcceso(error, 'No se pudieron cargar las cuentas.'))
          return
        }
        const parsed = parseArray(data, parsePerfil)
        if (!parsed) {
          if (active) setPerfilesError('No se pudieron interpretar las cuentas recibidas.')
          return
        }
        if (active) setPerfiles(parsed)
      } catch {
        if (active) setPerfilesError('No se pudieron cargar las cuentas.')
      } finally {
        if (active) setPerfilesLoading(false)
      }
    }
    void cargar()
    return () => {
      active = false
    }
  }, [tab, accountSearchDebounced, roleFilter])

  const openFicha = (id: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set('reserva', id)
    window.history.replaceState(null, '', url)
    setFicha(null)
    setFichaError('')
    setFichaDescuentos([])
    setFichaDescuentoError('')
    setFichaNotice('')
    setDescuentoModal(null)
    setFichaId(id)
  }

  const closeFicha = () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('reserva')
    window.history.replaceState(null, '', url)
    setFichaId(null)
    setFicha(null)
    setFichaError('')
    setFichaDescuentos([])
    setFichaDescuentoError('')
    setFichaNotice('')
    setDescuentoModal(null)
  }

  useEffect(() => {
    const reservaId = new URLSearchParams(window.location.search).get('reserva')
    if (reservaId) setFichaId(reservaId)
  }, [])

  useEffect(() => {
    if (!fichaId) return
    let active = true
    const cargarFicha = async () => {
      setFichaLoading(true)
      setFichaError('')
      setFichaDescuentoError('')
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      if (!uuidPattern.test(fichaId)) {
        setFichaError('La matrícula solicitada no es válida.')
        setFichaLoading(false)
        return
      }
      try {
        const supabase = getSupabaseClient()
        const descuentosPromise = supabase.rpc('admin_descuentos_hermanos').then(
          (result) => ({ kind: 'response' as const, result }),
          (cause: unknown) => ({ kind: 'rejected' as const, cause }),
        )
        const [fichaResult, descuentosResult] = await Promise.all([
          supabase.rpc('admin_ficha_alumno', { p_reserva_id: fichaId }),
          descuentosPromise,
        ])
        if (fichaResult.error) {
          if (active) setFichaError(errorDeAcceso(fichaResult.error, 'No se pudo cargar la ficha de matrícula.'))
          return
        }
        if (fichaResult.data === null) {
          if (active) setFichaError('No se encontró la ficha de matrícula.')
          return
        }
        const parsedFicha = parseFicha(fichaResult.data)
        if (!parsedFicha) {
          if (active) setFichaError('No se pudo interpretar la ficha de matrícula.')
          return
        }
        if (active) setFicha(parsedFicha)

        if (descuentosResult.kind === 'rejected') {
          if (active) setFichaDescuentoError('No se pudieron cargar los descuentos por hermano.')
        } else if (descuentosResult.result.error) {
          if (active) {
            setFichaDescuentoError(
              errorDeAcceso(descuentosResult.result.error, 'No se pudieron cargar los descuentos por hermano.'),
            )
          }
        } else {
          const parsedDescuentos = parseArray(
            descuentosResult.result.data,
            parseDescuentoHermanoAdminRow,
          )
          if (!parsedDescuentos) {
            if (active) setFichaDescuentoError('No se pudieron interpretar los descuentos por hermano recibidos.')
          } else if (active) {
            setFichaDescuentos(parsedDescuentos)
          }
        }
      } catch {
        if (active) setFichaError('No se pudo cargar la ficha de matrícula.')
      } finally {
        if (active) setFichaLoading(false)
      }
    }
    void cargarFicha()
    return () => {
      active = false
    }
  }, [fichaId, fichaRefreshKey])

  useEffect(() => {
    if (!fichaId) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !descuentoModal) closeFicha()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [fichaId, descuentoModal])

  const finishFichaDiscountAction = (mensaje: string) => {
    setDescuentoModal(null)
    setFichaNotice(mensaje)
    setFichaRefreshKey((key) => key + 1)
  }

  const manejarTeclaBusqueda = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (tab === 'matriculas') setMatriculaSearch('')
      else setAccountSearch('')
    }
  }

  const descuentoHermano = fichaId
    ? fichaDescuentos.find((descuento) => descuento.reserva_id === fichaId) ?? null
    : null
  const hermanosSugeridos = descuentoHermano
    ? fichaDescuentos
        .filter((descuento) => (
          descuento.familia === descuentoHermano.familia
          && descuento.reserva_id !== descuentoHermano.reserva_id
        ))
        .map((descuento) => ({
          reservaId: descuento.reserva_id,
          nombre: descuento.estudiante_nombre ?? '—',
        }))
    : []
  const chooseFichaDiscount = (accion: AccionDescuentoHermano) => {
    if (!ficha) return
    setDescuentoModal({
      reservaId: ficha.reserva.id,
      estudianteNombre: ficha.datos?.estudiante_nombre ?? '—',
      accion,
      hermanosSugeridos,
    })
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-semibold text-[#4B8ECB]">Administración</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Alumnos</h1>
      </header>

      <div className="flex gap-2 border-b border-slate-200" role="tablist" aria-label="Gestión de alumnos">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'matriculas'}
          onClick={() => setTab('matriculas')}
          className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${
            tab === 'matriculas'
              ? 'border-[#5B9CD8] text-[#1A2C42]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Matrículas
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cuentas'}
          onClick={() => setTab('cuentas')}
          className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${
            tab === 'cuentas'
              ? 'border-[#5B9CD8] text-[#1A2C42]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Cuentas
        </button>
      </div>

      {tab === 'matriculas' ? (
        <section role="tabpanel" className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
            <label className="relative block w-full md:max-w-2xl">
              <span className="sr-only">Buscar matrículas</span>
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={matriculaSearch}
                onChange={(event) => setMatriculaSearch(event.target.value)}
                onKeyDown={manejarTeclaBusqueda}
                placeholder="Buscar por RUT, nombre o correo del estudiante o apoderado"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm outline-none transition focus:border-[#5B9CD8] focus:ring-2 focus:ring-[#5B9CD8]/20"
              />
            </label>
            <label className="inline-flex min-h-10 shrink-0 items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={includeUnpaid}
                onChange={(event) => setIncludeUnpaid(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-[#5B9CD8]"
              />
              Incluir reservas sin pago
            </label>
          </div>

          {matriculasError && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {matriculasError}
            </p>
          )}
          {matriculasLoading ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              Cargando matrículas…
            </p>
          ) : !matriculasError ? (
            <MatriculasTable rows={matriculas} onOpen={openFicha} />
          ) : null}
        </section>
      ) : (
        <section role="tabpanel" className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row">
            <label className="relative block w-full md:flex-1">
              <span className="sr-only">Buscar cuentas</span>
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={accountSearch}
                onChange={(event) => setAccountSearch(event.target.value)}
                onKeyDown={manejarTeclaBusqueda}
                placeholder="Buscar por correo o nombre"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm outline-none transition focus:border-[#5B9CD8] focus:ring-2 focus:ring-[#5B9CD8]/20"
              />
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <span>Rol</span>
              <select
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value as RolFiltro)}
                className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#5B9CD8] focus:ring-2 focus:ring-[#5B9CD8]/20"
              >
                <option value="todos">Todos</option>
                <option value="admin">admin</option>
                <option value="docente">docente</option>
                <option value="alumno">alumno</option>
              </select>
            </label>
          </div>

          {perfilesError && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {perfilesError}
            </p>
          )}
          {perfilesLoading ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              Cargando cuentas…
            </p>
          ) : !perfilesError ? (
            perfiles.length === 0 ? (
              <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
                No se encontraron cuentas.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th scope="col" className="px-4 py-3">Correo</th>
                      <th scope="col" className="px-4 py-3">Nombre</th>
                      <th scope="col" className="px-4 py-3">Rol</th>
                      <th scope="col" className="px-4 py-3">Creada</th>
                      <th scope="col" className="px-4 py-3">Último ingreso</th>
                      <th scope="col" className="px-4 py-3">Nivel</th>
                      <th scope="col" className="px-4 py-3">Contraseña</th>
                      <th scope="col" className="px-4 py-3">Matrícula</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {perfiles.map((perfil) => (
                      <tr key={perfil.usuario_id}>
                        <th scope="row" className="max-w-64 break-all px-4 py-4 font-medium">{perfil.email}</th>
                        <td className="px-4 py-4">{mostrar(perfil.nombre)}</td>
                        <td className="px-4 py-4"><EstadoPill estado={perfil.rol} /></td>
                        <td className="px-4 py-4">{formatearFecha(perfil.creado_en)}</td>
                        <td className="px-4 py-4">{perfil.ultimo_ingreso ? formatearFecha(perfil.ultimo_ingreso) : 'Nunca'}</td>
                        <td className="px-4 py-4">{mostrar(perfil.nivel)}</td>
                        <td className="px-4 py-4">
                          {perfil.contrasena_creada === null
                            ? '—'
                            : perfil.contrasena_creada ? '✓' : 'Pendiente'}
                        </td>
                        <td className="px-4 py-4">
                          {perfil.reserva_id ? (
                            <button
                              type="button"
                              onClick={() => openFicha(perfil.reserva_id as string)}
                              className="inline-flex items-center gap-1 font-semibold text-[#4B8ECB] underline"
                            >
                              Ver matrícula <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}
        </section>
      )}

      {fichaId && (
        <FichaPanel
          ficha={ficha}
          loading={fichaLoading}
          error={fichaError}
          descuentoHermano={descuentoHermano}
          descuentoError={fichaDescuentoError}
          notice={fichaNotice}
          onClose={closeFicha}
          onChooseDiscount={chooseFichaDiscount}
        />
      )}
      {descuentoModal && (
        <DescuentoHermanoModal
          reservaId={descuentoModal.reservaId}
          estudianteNombre={descuentoModal.estudianteNombre}
          accion={descuentoModal.accion}
          hermanosSugeridos={descuentoModal.hermanosSugeridos}
          onClose={() => setDescuentoModal(null)}
          onDone={finishFichaDiscountAction}
        />
      )}
    </div>
  )
}
