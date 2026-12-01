'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { X } from 'lucide-react'
import TerminosCondiciones from '@/components/legal/TerminosCondiciones'

/**
 * Ventana con los Términos y Condiciones. Se abre sobre la ficha de matrícula
 * sin salir de la página (no se pierde lo escrito).
 */
export default function TerminosModal({
  abierto,
  onCerrar,
  onAceptar,
}: {
  abierto: boolean
  onCerrar: () => void
  /** Si se entrega, muestra el botón "Leí y acepto" que marca la casilla. */
  onAceptar?: () => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const elemento = dialogo.current
    if (!elemento) return
    if (abierto && !elemento.open) elemento.showModal()
    if (!abierto && elemento.open) elemento.close()
  }, [abierto])

  return (
    <dialog
      ref={dialogo}
      aria-labelledby="terminos-titulo"
      onClose={onCerrar}
      onClick={(event) => {
        // Clic en el fondo oscuro: cierra.
        if (event.target === dialogo.current) onCerrar()
      }}
      className="m-auto w-[min(48rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-[#1A2C42]/60"
    >
      <div className="flex max-h-[calc(100dvh-1.5rem)] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 id="terminos-titulo" className="text-base font-bold text-[#1A2C42] sm:text-lg">
            Términos y Condiciones
          </h2>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5 sm:px-6">
          <TerminosCondiciones />
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <Link
            href="/terminos-y-condiciones"
            target="_blank"
            rel="noopener"
            className="rounded-xl px-4 py-2.5 text-center text-sm font-semibold text-[#4B8ECB] underline"
          >
            Abrir en otra pestaña
          </Link>
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-xl border border-[#5B9CD8] bg-white px-5 py-2.5 text-sm font-bold text-[#1A2C42]"
          >
            Cerrar
          </button>
          {onAceptar && (
            <button
              type="button"
              onClick={() => {
                onAceptar()
                onCerrar()
              }}
              className="rounded-xl bg-[#5B9CD8] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#4B8ECB]"
            >
              Leí y acepto
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}
