import { Check } from 'lucide-react'

const PASOS = ['Curso', 'Horarios', 'Ficha', 'Documentos', 'Pago', 'Cuenta'] as const

interface PasosMatriculaProps {
  actual: 1 | 2 | 3 | 4 | 5 | 6
}

export default function PasosMatricula({ actual }: PasosMatriculaProps) {
  return (
    <nav aria-label="Pasos de la matrícula" className="mt-6">
      <ol className="hidden items-center justify-between gap-2 sm:flex">
        {PASOS.map((nombre, indice) => {
          const paso = indice + 1
          const completado = paso < actual
          const activo = paso === actual

          return (
            <li
              key={nombre}
              aria-current={activo ? 'step' : undefined}
              className={`flex min-w-0 items-center gap-2 text-sm ${
                activo ? 'font-bold text-[#1A2C42]' : 'text-[#44556B]'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  completado
                    ? 'bg-[#3D7A56] text-white'
                    : activo
                      ? 'bg-[#2E6DA4] text-white'
                      : 'border border-[#AAB4C0] bg-white text-[#44556B]'
                }`}
              >
                {completado ? <Check className="h-4 w-4" aria-label="Completado" /> : paso}
              </span>
              <span className="truncate">{nombre}</span>
            </li>
          )
        })}
      </ol>

      <div className="sm:hidden">
        <p className="text-sm font-semibold">Paso {actual} de 6 · {PASOS[actual - 1]}</p>
        <div
          role="progressbar"
          aria-label="Progreso de la matrícula"
          aria-valuemin={1}
          aria-valuemax={6}
          aria-valuenow={actual}
          aria-valuetext={`Paso ${actual} de 6`}
          className="mt-3 flex gap-1.5"
        >
          {PASOS.map((nombre, indice) => {
            const paso = indice + 1
            return (
              <span
                key={nombre}
                aria-hidden="true"
                className={`h-1.5 flex-1 rounded-full ${
                  paso < actual ? 'bg-[#3D7A56]' : paso === actual ? 'bg-[#2E6DA4]' : 'bg-slate-300'
                }`}
              />
            )
          })}
        </div>
      </div>
    </nav>
  )
}
