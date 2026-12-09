'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'

export interface HermanoSugerido {
  reservaId: string
  nombre: string
}

export interface DescuentoHermanoAdminRow {
  familia: string
  apoderado_nombre: string | null
  apoderado_email: string | null
  reserva_id: string
  estudiante_nombre: string | null
  nivel: string
  matriculado_en: string | null
  estado_descuento: 'aplicado' | 'anulado' | 'sin_descuento'
  porcentaje: number
  arancel_lista: number
  descuento_clp: number
  arancel_final: number | null
  origen: 'automatico' | 'manual' | null
  nota: string | null
  reserva_hermano_id: string | null
  hermano_nombre: string | null
  alerta: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || isNumber(value)
}

export function parseDescuentoHermanoAdminRow(value: unknown): DescuentoHermanoAdminRow | null {
  if (
    !isRecord(value)
    || !isString(value.familia)
    || !isNullableString(value.apoderado_nombre)
    || !isNullableString(value.apoderado_email)
    || !isString(value.reserva_id)
    || !isNullableString(value.estudiante_nombre)
    || !isString(value.nivel)
    || !isNullableString(value.matriculado_en)
    || (value.estado_descuento !== 'aplicado'
      && value.estado_descuento !== 'anulado'
      && value.estado_descuento !== 'sin_descuento')
    || !isNumber(value.porcentaje)
    || !isNumber(value.arancel_lista)
    || !isNumber(value.descuento_clp)
    || !isNullableNumber(value.arancel_final)
    || (value.origen !== null && value.origen !== 'automatico' && value.origen !== 'manual')
    || !isNullableString(value.nota)
    || !isNullableString(value.reserva_hermano_id)
    || !isNullableString(value.hermano_nombre)
    || !isNullableString(value.alerta)
  ) return null

  return {
    familia: value.familia,
    apoderado_nombre: value.apoderado_nombre,
    apoderado_email: value.apoderado_email,
    reserva_id: value.reserva_id,
    estudiante_nombre: value.estudiante_nombre,
    nivel: value.nivel,
    matriculado_en: value.matriculado_en,
    estado_descuento: value.estado_descuento,
    porcentaje: value.porcentaje,
    arancel_lista: value.arancel_lista,
    descuento_clp: value.descuento_clp,
    arancel_final: value.arancel_final,
    origen: value.origen,
    nota: value.nota,
    reserva_hermano_id: value.reserva_hermano_id,
    hermano_nombre: value.hermano_nombre,
    alerta: value.alerta,
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

export default function DescuentoHermanoModal({
  reservaId,
  estudianteNombre,
  accion,
  hermanosSugeridos,
  onClose,
  onDone,
}: {
  reservaId: string
  estudianteNombre: string
  accion: 'aplicar' | 'quitar'
  hermanosSugeridos: HermanoSugerido[]
  onClose: () => void
  onDone: (mensaje: string) => void
}) {
  const [nota, setNota] = useState('')
  const [hermanoSeleccionado, setHermanoSeleccionado] = useState('')
  const [reservaHermanoId, setReservaHermanoId] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const notaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    notaRef.current?.focus()
  }, [])

  useEffect(() => {
    const manejarEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !guardando) onClose()
    }
    window.addEventListener('keydown', manejarEscape)
    return () => window.removeEventListener('keydown', manejarEscape)
  }, [guardando, onClose])

  const enviar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const notaLimpia = nota.trim()
    if (notaLimpia.length < 5 || notaLimpia.length > 500) {
      setError('La nota debe tener entre 5 y 500 caracteres.')
      return
    }

    const idIngresado = reservaHermanoId.trim()
    if (accion === 'aplicar' && idIngresado && !isUuid(idIngresado)) {
      setError('El ID de la matrícula del hermano debe tener formato UUID.')
      return
    }

    const reservaHermano = accion === 'aplicar'
      ? idIngresado || hermanoSeleccionado || null
      : null
    if (reservaHermano && !isUuid(reservaHermano)) {
      setError('El ID de la matrícula del hermano debe tener formato UUID.')
      return
    }

    setGuardando(true)
    setError('')
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc(
        'admin_ajustar_descuento_hermano',
        {
          p_reserva_id: reservaId,
          p_accion: accion,
          p_nota: notaLimpia,
          p_reserva_hermano_id: reservaHermano,
        },
      )
      if (rpcError) {
        setError(rpcError.code === '42501' ? 'Acceso solo para administración.' : rpcError.message)
        return
      }
      if (typeof data !== 'string') {
        setError('No se recibió una respuesta válida al actualizar el descuento.')
        return
      }
      onDone(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el descuento.')
    } finally {
      setGuardando(false)
    }
  }

  const titulo = accion === 'aplicar' ? 'Aplicar descuento por hermano' : 'Quitar descuento por hermano'

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !guardando) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="descuento-hermano-title"
        className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="descuento-hermano-title" className="text-xl font-extrabold text-[#1A2C42]">
              {titulo}
            </h2>
            <p className="mt-2 text-sm text-slate-600">{estudianteNombre}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            aria-label="Cerrar"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(event) => void enviar(event)} className="mt-5 space-y-4">
          {accion === 'aplicar' && (
            <>
              <label htmlFor="hermano-sugerido" className="block text-sm font-semibold text-slate-700">
                Hermano matriculado
              </label>
              <select
                id="hermano-sugerido"
                value={hermanoSeleccionado}
                onChange={(event) => setHermanoSeleccionado(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#5B9CD8] focus:ring-2 focus:ring-[#5B9CD8]/20"
              >
                <option value="">Detectar por el RUN del apoderado</option>
                {hermanosSugeridos.map((hermano) => (
                  <option key={hermano.reservaId} value={hermano.reservaId}>
                    {hermano.nombre}
                  </option>
                ))}
              </select>

              <label htmlFor="reserva-hermano-id" className="block text-sm font-semibold text-slate-700">
                ID de la matrícula del hermano (si es de otro apoderado)
              </label>
              <input
                id="reserva-hermano-id"
                type="text"
                value={reservaHermanoId}
                onChange={(event) => setReservaHermanoId(event.target.value)}
                aria-describedby="reserva-hermano-ayuda"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#5B9CD8] focus:ring-2 focus:ring-[#5B9CD8]/20"
              />
              <p id="reserva-hermano-ayuda" className="text-xs leading-5 text-slate-500">
                Está en la dirección de su ficha: /admin/alumnos?reserva=…
              </p>
            </>
          )}

          <div>
            <label htmlFor="descuento-hermano-nota" className="block text-sm font-semibold text-slate-700">
              Nota (obligatoria)
            </label>
            <textarea
              ref={notaRef}
              id="descuento-hermano-nota"
              value={nota}
              onChange={(event) => setNota(event.target.value)}
              required
              minLength={5}
              maxLength={500}
              rows={4}
              aria-describedby="descuento-hermano-nota-ayuda"
              className="mt-2 w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#5B9CD8] focus:ring-2 focus:ring-[#5B9CD8]/20"
            />
            <p id="descuento-hermano-nota-ayuda" className="mt-1 text-xs leading-5 text-slate-500">
              Queda registrada: por qué se aplica o se quita.
            </p>
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={guardando}
              className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando || nota.trim().length < 5 || nota.trim().length > 500}
              className="min-h-10 rounded-xl bg-[#5B9CD8] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {guardando ? 'Guardando…' : 'Confirmar'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
