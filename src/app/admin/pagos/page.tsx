'use client'

import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { CheckCircle2, Download, X } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import DescuentoHermanoModal, {
  type DescuentoHermanoAdminRow,
  type HermanoSugerido,
  parseDescuentoHermanoAdminRow,
} from '@/app/admin/DescuentoHermanoModal'

type SubTab = 'revision' | 'confirmados' | 'todos' | 'aranceles' | 'hermanos'
type Decision = 'aprobar' | 'devolver'
type FlowOrder = string | number | null
type PagoEstado =
  | 'pagado'
  | 'requiere_revision'
  | 'devuelto'
  | 'rechazado'
  | 'anulado'
  | 'pendiente'
  | 'creado'
  | 'error_creacion'
  | string
type NullableString = string | null

interface Pago {
  pago_id: string
  creado_en: string
  actualizado_en: string
  estado: PagoEstado
  monto: number
  motivo: NullableString
  flow_order: FlowOrder
  reserva_id: string
  nivel: string
  estudiante_nombre: NullableString
  apoderado_nombre: NullableString
  apoderado_email: NullableString
  apoderado_telefono: NullableString
}

interface Arancel {
  reserva_id: string
  nivel: string
  estudiante_nombre: NullableString
  apoderado_nombre: NullableString
  apoderado_email: NullableString
  apoderado_telefono: NullableString
  forma_pago_arancel: 'contado' | 'cuotas'
  arancel_clp: number
}

interface PagoAction {
  pago: Pago
  decision: Decision
}

interface DescuentoAction {
  row: DescuentoHermanoAdminRow
  accion: 'aplicar' | 'quitar'
  hermanosSugeridos: HermanoSugerido[]
}

const ZONA_HORARIA = 'America/Santiago'
const FORMATO_CLP = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
})
const ESTADOS_PAGO: PagoEstado[] = [
  'pagado',
  'requiere_revision',
  'devuelto',
  'rechazado',
  'anulado',
  'pendiente',
  'creado',
  'error_creacion',
]
const ETIQUETAS_ESTADO: Record<string, string> = {
  pagado: 'Pagado',
  requiere_revision: 'En revisión',
  devuelto: 'Devuelto',
  rechazado: 'Rechazado',
  anulado: 'Anulado',
  pendiente: 'Pendiente',
  creado: 'Iniciado',
  error_creacion: 'Error al crear',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isNullableString(value: unknown): value is NullableString {
  return value === null || isString(value)
}

function isFlowOrder(value: unknown): value is FlowOrder {
  return value === null || isString(value) || isNumber(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parsePago(value: unknown): Pago | null {
  if (
    !isRecord(value)
    || !isString(value.pago_id)
    || !isString(value.creado_en)
    || !isString(value.actualizado_en)
    || !isString(value.estado)
    || !isNumber(value.monto)
    || !isNullableString(value.motivo)
    || !isFlowOrder(value.flow_order)
    || !isString(value.reserva_id)
    || !isString(value.nivel)
    || !isNullableString(value.estudiante_nombre)
    || !isNullableString(value.apoderado_nombre)
    || !isNullableString(value.apoderado_email)
    || !isNullableString(value.apoderado_telefono)
  ) return null

  return {
    pago_id: value.pago_id,
    creado_en: value.creado_en,
    actualizado_en: value.actualizado_en,
    estado: value.estado,
    monto: value.monto,
    motivo: value.motivo,
    flow_order: value.flow_order,
    reserva_id: value.reserva_id,
    nivel: value.nivel,
    estudiante_nombre: value.estudiante_nombre,
    apoderado_nombre: value.apoderado_nombre,
    apoderado_email: value.apoderado_email,
    apoderado_telefono: value.apoderado_telefono,
  }
}

function parseArancel(value: unknown): Arancel | null {
  if (
    !isRecord(value)
    || !isString(value.reserva_id)
    || !isString(value.nivel)
    || !isNullableString(value.estudiante_nombre)
    || !isNullableString(value.apoderado_nombre)
    || !isNullableString(value.apoderado_email)
    || !isNullableString(value.apoderado_telefono)
    || (value.forma_pago_arancel !== 'contado' && value.forma_pago_arancel !== 'cuotas')
    || !isNumber(value.arancel_clp)
  ) return null

  return {
    reserva_id: value.reserva_id,
    nivel: value.nivel,
    estudiante_nombre: value.estudiante_nombre,
    apoderado_nombre: value.apoderado_nombre,
    apoderado_email: value.apoderado_email,
    apoderado_telefono: value.apoderado_telefono,
    forma_pago_arancel: value.forma_pago_arancel,
    arancel_clp: value.arancel_clp,
  }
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

function formatRpcError(error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === '42501') return 'Acceso solo para administración.'
  return error.message || fallback
}

function formatDate(value: string): string {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('es-CL', { timeZone: ZONA_HORARIA })
}

function display(value: string | number | null): string {
  if (value === null) return '—'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '—'
  return value.trim() || '—'
}

function montoArancel(arancel: Arancel, descuentos: Map<string, DescuentoHermanoAdminRow>): number {
  const descuento = descuentos.get(arancel.reserva_id)
  return descuento?.arancel_final ?? arancel.arancel_clp
}

function statusLabel(status: string): string {
  return ETIQUETAS_ESTADO[status] ?? status.replaceAll('_', ' ')
}

function StatusBadge({ status }: { status: string }) {
  const positive = status === 'pagado'
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
      positive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
    }`}>
      {statusLabel(status)}
    </span>
  )
}

function PagoCard({
  pago,
  showActions,
  onChooseAction,
}: {
  pago: Pago
  showActions: boolean
  onChooseAction: (pago: Pago, decision: Decision) => void
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={pago.estado} />
            <span className="text-sm font-bold text-[#1A2C42]">{pago.nivel}</span>
          </div>
          <p className="mt-2 text-sm text-slate-600">{formatDate(pago.creado_en)}</p>
        </div>
        <p className="text-xl font-extrabold tabular-nums text-[#1A2C42]">
          {FORMATO_CLP.format(pago.monto)}
        </p>
      </div>

      <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
        <div className="sm:col-span-2">
          <dt className="text-xs font-semibold text-slate-500">Motivo</dt>
          <dd className="mt-1 break-words">{display(pago.motivo)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-500">Estudiante</dt>
          <dd className="mt-1">{display(pago.estudiante_nombre)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-500">Apoderado</dt>
          <dd className="mt-1">{display(pago.apoderado_nombre)}</dd>
          <dd className="break-all text-xs text-slate-600">{display(pago.apoderado_email)}</dd>
          <dd className="text-xs text-slate-600">{display(pago.apoderado_telefono)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-500">N.º de orden Flow</dt>
          <dd className="mt-1 break-all">{display(pago.flow_order)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-slate-500">Actualizado</dt>
          <dd className="mt-1">{formatDate(pago.actualizado_en)}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <Link
          href={`/admin/alumnos?reserva=${encodeURIComponent(pago.reserva_id)}`}
          className="text-sm font-semibold text-[#4B8ECB] underline"
        >
          Ver ficha
        </Link>
        {showActions && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onChooseAction(pago, 'aprobar')}
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-800"
            >
              Aprobar
            </button>
            <button
              type="button"
              onClick={() => onChooseAction(pago, 'devolver')}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50"
            >
              Devolver
            </button>
          </div>
        )}
      </div>
    </article>
  )
}

function DescuentoFamiliaCard({
  familia,
  rows,
  onChooseAction,
}: {
  familia: string
  rows: DescuentoHermanoAdminRow[]
  onChooseAction: (
    row: DescuentoHermanoAdminRow,
    accion: 'aplicar' | 'quitar',
    hermanosSugeridos: HermanoSugerido[],
  ) => void
}) {
  const principal = rows[0]

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-[#1A2C42]">
        {display(principal.apoderado_nombre)} · {familia} · {display(principal.apoderado_email)}
      </h3>
      <div className="mt-4 divide-y divide-slate-100">
        {rows.map((row) => {
          const hermanosSugeridos = rows
            .filter((hermano) => hermano.reserva_id !== row.reserva_id)
            .map((hermano) => ({
              reservaId: hermano.reserva_id,
              nombre: display(hermano.estudiante_nombre),
            }))
          const aplicado = row.estado_descuento === 'aplicado'
          const quitado = row.estado_descuento === 'anulado'

          return (
            <section key={row.reserva_id} className="space-y-3 py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{display(row.estudiante_nombre)}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {row.nivel} · {row.matriculado_en ? formatDate(row.matriculado_en) : '—'}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-semibold ${
                    aplicado ? 'text-emerald-700' : 'text-slate-600'
                  }`}>
                    {aplicado
                      ? 'Descuento aplicado'
                      : quitado
                        ? 'Descuento quitado'
                        : <>Sin descuento{row.alerta === null ? ' (primer hijo)' : ''}</>}
                  </p>
                  {aplicado && row.arancel_final !== null && (
                    <p className="mt-1 text-sm tabular-nums">
                      <s className="text-slate-500">{FORMATO_CLP.format(row.arancel_lista)}</s>
                      {' → '}
                      <strong>{FORMATO_CLP.format(row.arancel_final)}</strong>
                      {' · '}−{row.porcentaje}%
                    </p>
                  )}
                </div>
              </div>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold text-slate-500">Origen</dt>
                  <dd>{row.origen === 'automatico' ? 'Automático' : row.origen === 'manual' ? 'Manual' : '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-slate-500">Nota</dt>
                  <dd className="break-words">{display(row.nota)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-slate-500">Hermano</dt>
                  <dd>{display(row.hermano_nombre)}</dd>
                </div>
              </dl>
              {row.alerta !== null && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                  {row.alerta}
                </p>
              )}
              <button
                type="button"
                onClick={() => onChooseAction(row, aplicado ? 'quitar' : 'aplicar', hermanosSugeridos)}
                className={`min-h-10 rounded-xl px-4 py-2 text-sm font-bold ${
                  aplicado
                    ? 'border border-red-300 bg-white text-red-700 hover:bg-red-50'
                    : 'bg-[#5B9CD8] text-white hover:bg-[#4B8ECB]'
                }`}
              >
                {aplicado ? 'Quitar descuento' : 'Aplicar descuento'}
              </button>
            </section>
          )
        })}
      </div>
    </article>
  )
}

function PagoConfirmationModal({
  action,
  note,
  setNote,
  error,
  saving,
  onClose,
  onSubmit,
}: {
  action: PagoAction
  note: string
  setNote: (value: string) => void
  error: string
  saving: boolean
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, saving])

  const approving = action.decision === 'aprobar'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pago-confirmation-title"
        className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="pago-confirmation-title" className="text-xl font-extrabold text-[#1A2C42]">
              {approving ? 'Aprobar pago' : 'Devolver pago'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {display(action.pago.estudiante_nombre)} · {action.pago.nivel} · {FORMATO_CLP.format(action.pago.monto)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar confirmación"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <label htmlFor="pago-nota" className="block text-sm font-semibold text-slate-700">
            Nota{approving ? ' (opcional)' : ''}
          </label>
          <textarea
            id="pago-nota"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            required={!approving}
            rows={4}
            className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#5B9CD8] focus:ring-2 focus:ring-[#5B9CD8]/20"
          />
          {!approving && (
            <p className="text-xs leading-5 text-amber-800">
              Devolver solo marca el pago como devuelto. El dinero se devuelve desde el panel de Flow o por transferencia a los datos bancarios de la ficha del alumno.
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || (!approving && !note.trim())}
              className={`min-h-10 rounded-xl px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60 ${
                approving ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              {saving ? 'Procesando…' : approving ? 'Confirmar aprobación' : 'Confirmar devolución'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function csvCell(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`
}

function downloadArancelCsv(rows: Arancel[], descuentos: Map<string, DescuentoHermanoAdminRow>) {
  const header = [
    'Reserva',
    'Nivel',
    'Estudiante',
    'Apoderado',
    'Correo apoderado',
    'Teléfono apoderado',
    'Modalidad',
    'Arancel lista CLP',
    'Descuento hermano CLP',
    'Arancel a cobrar CLP',
  ]
  const records = rows.map((row) => {
    const descuento = descuentos.get(row.reserva_id)
    return [
      row.reserva_id,
      row.nivel,
      row.estudiante_nombre ?? '',
      row.apoderado_nombre ?? '',
      row.apoderado_email ?? '',
      row.apoderado_telefono ?? '',
      row.forma_pago_arancel,
      row.arancel_clp,
      descuento?.descuento_clp ?? 0,
      montoArancel(row, descuentos),
    ]
  })
  const csv = [header, ...records].map((record) => record.map(csvCell).join(';')).join('\r\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'aranceles-por-cobrar.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export default function AdminPagosPage() {
  const [tab, setTab] = useState<SubTab>('revision')
  const [pagos, setPagos] = useState<Pago[]>([])
  const [aranceles, setAranceles] = useState<Arancel[]>([])
  const [descuentos, setDescuentos] = useState<DescuentoHermanoAdminRow[]>([])
  const [descuentoLoadWarning, setDescuentoLoadWarning] = useState('')
  const [selectedEstado, setSelectedEstado] = useState('todos')
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [action, setAction] = useState<PagoAction | null>(null)
  const [note, setNote] = useState('')
  const [actionError, setActionError] = useState('')
  const [savingAction, setSavingAction] = useState(false)
  const [descuentoAction, setDescuentoAction] = useState<DescuentoAction | null>(null)

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setLoadError('')
      setDescuentoLoadWarning('')
      setDescuentos([])
      try {
        const supabase = getSupabaseClient()
        if (tab === 'aranceles') {
          const descuentosPromise = supabase.rpc('admin_descuentos_hermanos').then(
            (result) => ({ kind: 'response' as const, result }),
            (cause: unknown) => ({ kind: 'rejected' as const, cause }),
          )
          const [arancelesResult, descuentosResult] = await Promise.all([
            supabase.rpc('admin_aranceles_por_cobrar'),
            descuentosPromise,
          ])
          if (arancelesResult.error) {
            if (active) setLoadError(formatRpcError(arancelesResult.error, 'No se pudieron cargar los aranceles.'))
            return
          }
          const parsedAranceles = parseArray(arancelesResult.data, parseArancel)
          if (!parsedAranceles) {
            if (active) setLoadError('No se pudieron interpretar los aranceles recibidos.')
            return
          }
          let parsedDescuentos: DescuentoHermanoAdminRow[] = []
          if (descuentosResult.kind === 'rejected') {
            if (active) {
              setDescuentoLoadWarning('No se pudieron cargar los descuentos por hermano: los montos pueden estar sobrestimados.')
            }
          } else if (descuentosResult.result.error) {
            if (active) {
              setDescuentoLoadWarning('No se pudieron cargar los descuentos por hermano: los montos pueden estar sobrestimados.')
            }
          } else {
            const parsed = parseArray(descuentosResult.result.data, parseDescuentoHermanoAdminRow)
            if (parsed === null) {
              if (active) {
                setDescuentoLoadWarning('No se pudieron cargar los descuentos por hermano: los montos pueden estar sobrestimados.')
              }
            } else {
              parsedDescuentos = parsed
            }
          }
          if (active) {
            setAranceles(parsedAranceles)
            setDescuentos(parsedDescuentos)
          }
          return
        }

        if (tab === 'hermanos') {
          const { data, error } = await supabase.rpc('admin_descuentos_hermanos')
          if (error) {
            if (active) setLoadError(formatRpcError(error, 'No se pudieron cargar los descuentos por hermano.'))
            return
          }
          const parsed = parseArray(data, parseDescuentoHermanoAdminRow)
          if (!parsed) {
            if (active) setLoadError('No se pudieron interpretar los descuentos por hermano recibidos.')
            return
          }
          if (active) setDescuentos(parsed)
          return
        }

        const estado = tab === 'revision'
          ? 'requiere_revision'
          : tab === 'confirmados'
            ? 'pagado'
            : null
        const { data, error } = await supabase.rpc('admin_pagos', {
          p_estado: estado,
          p_limite: 200,
        })
        if (error) {
          if (active) setLoadError(formatRpcError(error, 'No se pudieron cargar los pagos.'))
          return
        }
        const parsed = parseArray(data, parsePago)
        if (!parsed) {
          if (active) setLoadError('No se pudieron interpretar los pagos recibidos.')
          return
        }
        if (active) setPagos(parsed)
      } catch {
        if (active) {
          setLoadError(
            tab === 'hermanos'
              ? 'No se pudieron cargar los descuentos por hermano.'
              : tab === 'aranceles'
                ? 'No se pudieron cargar los aranceles.'
                : 'No se pudieron cargar los pagos.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [tab, refreshKey])

  const pagosVisibles = useMemo(() => (
    tab === 'todos' && selectedEstado !== 'todos'
      ? pagos.filter((pago) => pago.estado === selectedEstado)
      : pagos
  ), [pagos, selectedEstado, tab])

  const descuentosAplicados = useMemo(
    () => new Map(
      descuentos
        .filter((descuento) => descuento.estado_descuento === 'aplicado' && descuento.arancel_final !== null)
        .map((descuento) => [descuento.reserva_id, descuento]),
    ),
    [descuentos],
  )
  const familias = useMemo(() => {
    const grupos = new Map<string, DescuentoHermanoAdminRow[]>()
    for (const descuento of descuentos) {
      const familia = grupos.get(descuento.familia) ?? []
      familia.push(descuento)
      grupos.set(descuento.familia, familia)
    }
    return Array.from(grupos.entries())
  }, [descuentos])
  const arancelesTotal = useMemo(
    () => aranceles.reduce((sum, item) => sum + montoArancel(item, descuentosAplicados), 0),
    [aranceles, descuentosAplicados],
  )
  const arancelesContado = useMemo(
    () => aranceles.filter((item) => item.forma_pago_arancel === 'contado'),
    [aranceles],
  )
  const arancelesCuotas = useMemo(
    () => aranceles.filter((item) => item.forma_pago_arancel === 'cuotas'),
    [aranceles],
  )
  const sumaContado = useMemo(
    () => arancelesContado.reduce((sum, item) => sum + montoArancel(item, descuentosAplicados), 0),
    [arancelesContado, descuentosAplicados],
  )
  const sumaCuotas = useMemo(
    () => arancelesCuotas.reduce((sum, item) => sum + montoArancel(item, descuentosAplicados), 0),
    [arancelesCuotas, descuentosAplicados],
  )
  const descuentosIncluidos = useMemo(() => {
    let cantidad = 0
    let monto = 0
    for (const arancel of aranceles) {
      const descuento = descuentosAplicados.get(arancel.reserva_id)
      if (!descuento) continue
      cantidad += 1
      monto += descuento.descuento_clp
    }
    return { cantidad, monto }
  }, [aranceles, descuentosAplicados])
  const totalConfirmados = useMemo(
    () => pagos.reduce((sum, pago) => sum + pago.monto, 0),
    [pagos],
  )

  const chooseAction = (pago: Pago, decision: Decision) => {
    setAction({ pago, decision })
    setNote('')
    setActionError('')
  }

  const closeAction = () => {
    if (savingAction) return
    setAction(null)
    setNote('')
    setActionError('')
  }

  const resolvePayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!action) return
    if (action.decision === 'devolver' && !note.trim()) {
      setActionError('La nota es obligatoria para devolver el pago.')
      return
    }

    setSavingAction(true)
    setActionError('')
    try {
      const { data, error } = await getSupabaseClient().rpc('admin_resolver_pago', {
        p_pago_id: action.pago.pago_id,
        p_decision: action.decision,
        p_nota: note.trim() || null,
      })
      if (error) {
        setActionError(formatRpcError(error, 'No se pudo resolver el pago.'))
        return
      }
      if (!isString(data)) {
        setActionError('No se recibió una respuesta válida al resolver el pago.')
        return
      }

      setNotice(data)
      setAction(null)
      setNote('')
      setRefreshKey((key) => key + 1)
    } catch {
      setActionError('No se pudo resolver el pago.')
    } finally {
      setSavingAction(false)
    }
  }

  const chooseDiscountAction = (
    row: DescuentoHermanoAdminRow,
    accion: 'aplicar' | 'quitar',
    hermanosSugeridos: HermanoSugerido[],
  ) => {
    setNotice('')
    setDescuentoAction({ row, accion, hermanosSugeridos })
  }

  const finishDiscountAction = (mensaje: string) => {
    setDescuentoAction(null)
    setNotice(mensaje)
    setRefreshKey((key) => key + 1)
  }

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: SubTab) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const tabs: SubTab[] = ['revision', 'confirmados', 'todos', 'aranceles', 'hermanos']
    const position = tabs.indexOf(current)
    const nextPosition = event.key === 'ArrowRight'
      ? (position + 1) % tabs.length
      : (position + tabs.length - 1) % tabs.length
    setTab(tabs[nextPosition])
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-semibold text-[#4B8ECB]">Administración</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Pagos</h1>
      </header>

      <div role="tablist" aria-label="Secciones de pagos" className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {([
          ['revision', 'En revisión'],
          ['confirmados', 'Confirmados'],
          ['todos', 'Todos'],
          ['aranceles', 'Aranceles por cobrar'],
          ['hermanos', 'Hermanos'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            onKeyDown={(event) => onTabKeyDown(event, value)}
            className={`min-h-11 shrink-0 border-b-2 px-4 text-sm font-semibold ${
              tab === value
                ? 'border-[#5B9CD8] text-[#1A2C42]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="flex-1">{notice}</p>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Cerrar aviso"
            className="rounded-md p-1 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {tab === 'todos' && (
        <label className="flex w-fit items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
          Estado
          <select
            value={selectedEstado}
            onChange={(event) => setSelectedEstado(event.target.value)}
            className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal outline-none focus:border-[#5B9CD8]"
          >
            <option value="todos">Todos los estados</option>
            {ESTADOS_PAGO.map((estado) => (
              <option key={estado} value={estado}>{statusLabel(estado)}</option>
            ))}
          </select>
        </label>
      )}

      {tab === 'aranceles' ? (
        <section role="tabpanel" className="space-y-4">
          {descuentoLoadWarning && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {descuentoLoadWarning}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-600">Total general</h2>
              <p className="mt-2 text-xl font-extrabold tabular-nums">{FORMATO_CLP.format(arancelesTotal)}</p>
              <p className="mt-1 text-xs text-slate-500">{aranceles.length} matrículas</p>
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-600">Al contado</h2>
              <p className="mt-2 text-xl font-extrabold tabular-nums">{FORMATO_CLP.format(sumaContado)}</p>
              <p className="mt-1 text-xs text-slate-500">{arancelesContado.length} matrículas</p>
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-600">En cuotas</h2>
              <p className="mt-2 text-xl font-extrabold tabular-nums">{FORMATO_CLP.format(sumaCuotas)}</p>
              <p className="mt-1 text-xs text-slate-500">{arancelesCuotas.length} matrículas</p>
            </article>
          </div>
          <p className="text-sm text-slate-600">
            Incluye {descuentosIncluidos.cantidad} descuentos por hermano (−{FORMATO_CLP.format(descuentosIncluidos.monto)}).
          </p>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => downloadArancelCsv(aranceles, descuentosAplicados)}
              disabled={aranceles.length === 0}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#5B9CD8] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Descargar CSV
            </button>
          </div>

          {loading ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              Cargando aranceles…
            </p>
          ) : loadError ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</p>
          ) : aranceles.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              No hay aranceles por cobrar.
            </p>
          ) : (
            <div className="grid gap-3">
              {aranceles.map((arancel) => (
                <article key={arancel.reserva_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-bold">{display(arancel.estudiante_nombre)}</p>
                      <p className="mt-1 text-sm text-slate-600">{arancel.nivel} · {arancel.forma_pago_arancel === 'contado' ? 'Contado' : 'Cuotas'}</p>
                    </div>
                    {descuentosAplicados.get(arancel.reserva_id) ? (
                      <div className="text-right">
                        <p className="text-sm text-slate-500">
                          <s>{FORMATO_CLP.format(arancel.arancel_clp)}</s>
                        </p>
                        <p className="text-lg font-extrabold tabular-nums">
                          {FORMATO_CLP.format(montoArancel(arancel, descuentosAplicados))}
                        </p>
                        <p className="text-xs font-semibold text-emerald-700">
                          Hermano −{descuentosAplicados.get(arancel.reserva_id)?.porcentaje}%
                        </p>
                      </div>
                    ) : (
                      <p className="text-lg font-extrabold tabular-nums">{FORMATO_CLP.format(arancel.arancel_clp)}</p>
                    )}
                  </div>
                  <p className="mt-3 text-sm">{display(arancel.apoderado_nombre)}</p>
                  <p className="break-all text-sm text-slate-600">{display(arancel.apoderado_email)}</p>
                  <p className="text-sm text-slate-600">{display(arancel.apoderado_telefono)}</p>
                  <Link
                    href={`/admin/alumnos?reserva=${encodeURIComponent(arancel.reserva_id)}`}
                    className="mt-4 inline-flex text-sm font-semibold text-[#4B8ECB] underline"
                  >
                    Ver ficha
                  </Link>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : tab === 'hermanos' ? (
        <section role="tabpanel" className="space-y-4">
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
            El descuento se aplica solo cuando se confirma la matrícula de un hijo cuyo apoderado (mismo RUN) ya tiene otro hijo matriculado. Revisa las alertas antes de cobrar los aranceles de enero.
          </p>
          {loading ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              Cargando descuentos por hermano…
            </p>
          ) : loadError ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</p>
          ) : familias.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              No hay familias con más de un hijo matriculado.
            </p>
          ) : (
            <div className="grid gap-3">
              {familias.map(([familia, rows]) => (
                <DescuentoFamiliaCard
                  key={familia}
                  familia={familia}
                  rows={rows}
                  onChooseAction={(row, accion, hermanosSugeridos) => {
                    chooseDiscountAction(row, accion, hermanosSugeridos)
                  }}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <section role="tabpanel" className="space-y-4">
          {tab === 'revision' && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
              Devolver solo marca el pago como devuelto. El dinero se devuelve desde el panel de Flow o por transferencia a los datos bancarios de la ficha del alumno.
            </p>
          )}
          {tab === 'confirmados' && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <p className="text-sm font-semibold text-emerald-900">Total confirmado</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-950">
                {FORMATO_CLP.format(totalConfirmados)}
              </p>
            </div>
          )}
          {loading ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              Cargando pagos…
            </p>
          ) : loadError ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</p>
          ) : pagosVisibles.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
              {tab === 'revision'
                ? 'No hay pagos en revisión.'
                : tab === 'confirmados'
                  ? 'No hay pagos confirmados.'
                  : 'No hay pagos para mostrar.'}
            </p>
          ) : (
            <div className="grid gap-3">
              {pagosVisibles.map((pago) => (
                <PagoCard
                  key={pago.pago_id}
                  pago={pago}
                  showActions={tab === 'revision'}
                  onChooseAction={chooseAction}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {action && (
        <PagoConfirmationModal
          action={action}
          note={note}
          setNote={setNote}
          error={actionError}
          saving={savingAction}
          onClose={closeAction}
          onSubmit={(event) => void resolvePayment(event)}
        />
      )}
      {descuentoAction && (
        <DescuentoHermanoModal
          reservaId={descuentoAction.row.reserva_id}
          estudianteNombre={display(descuentoAction.row.estudiante_nombre)}
          accion={descuentoAction.accion}
          hermanosSugeridos={descuentoAction.hermanosSugeridos}
          onClose={() => setDescuentoAction(null)}
          onDone={finishDiscountAction}
        />
      )}
    </div>
  )
}
