'use client'

import { useEffect, useRef, useState } from 'react'

interface RelojReservaProps {
  segundos: number
}

function formatearTiempo(segundos: number) {
  const total = Math.max(0, Math.floor(segundos))
  const minutos = Math.floor(total / 60)
  const segundosRestantes = total % 60
  return `${String(minutos).padStart(2, '0')}:${String(segundosRestantes).padStart(2, '0')}`
}

export default function RelojReserva({ segundos }: RelojReservaProps) {
  const [mostrarAviso, setMostrarAviso] = useState(false)
  const avisoMostrado = useRef(false)
  const urgente = segundos <= 120

  useEffect(() => {
    if (urgente && !avisoMostrado.current) {
      avisoMostrado.current = true
      setMostrarAviso(true)
    }
  }, [urgente])

  return (
    <div className="flex flex-col items-end gap-1">
      <p
        role="timer"
        aria-label={`Cupos apartados · quedan ${formatearTiempo(segundos)}`}
        className={`whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold text-white sm:px-4 sm:text-sm ${
          urgente ? 'bg-[#9F3030]' : 'bg-[#1A2C42]'
        }`}
      >
        Cupos apartados · quedan{' '}
        <span className="font-bold text-[#F5D372]">{formatearTiempo(segundos)}</span>
      </p>
      {mostrarAviso && (
        <p aria-live="polite" className="text-right text-xs font-semibold text-[#9F3030]">
          Quedan 2 minutos para terminar
        </p>
      )}
    </div>
  )
}
