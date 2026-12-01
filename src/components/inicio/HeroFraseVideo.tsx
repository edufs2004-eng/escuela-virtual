'use client'

import { useEffect, useRef, useState } from 'react'
import { Play, Volume2, VolumeX, X } from 'lucide-react'
import type { VideoSitio } from '@/config/sitio'

type Props = {
  frase: string
  video: VideoSitio | null
}

const claseFrase = 'text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl'
const claseBotonControl = 'absolute rounded-full bg-black/60 p-2 text-white transition-colors hover:bg-black/80'

// Frase principal del inicio. Si hay video configurado:
// 1. Tras una breve pausa, el video reemplaza la frase y se reproduce en silencio.
// 2. Al terminar, el video queda pequeño debajo de la frase y la frase vuelve al centro.
// 3. Al pulsar el video pequeño, se vuelve a reproducir en grande, con sonido.
export default function HeroFraseVideo({ frase, video }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [modo, setModo] = useState<'espera' | 'grande' | 'mini'>('espera')
  const [silenciado, setSilenciado] = useState(true)
  const inicioAutomaticoPendiente = useRef(false)
  const src = video?.src ?? null

  useEffect(() => {
    if (!src) return
    inicioAutomaticoPendiente.current = false
    const elementoInicial = videoRef.current
    if (elementoInicial) {
      elementoInicial.pause()
      elementoInicial.currentTime = 0
      elementoInicial.load()
    }
    const temporizador = window.setTimeout(() => {
      // Si el sistema del visitante pide reducir el movimiento, no se reproduce solo.
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setModo('mini')
        return
      }

      const elemento = videoRef.current
      if (!elemento) return
      inicioAutomaticoPendiente.current = true
      elemento.muted = true
      setSilenciado(true)
      setModo('grande')
      elemento.play().catch(() => setModo('mini'))
    }, 2500)

    return () => window.clearTimeout(temporizador)
  }, [src])

  if (!video) {
    return <h1 className={claseFrase}>{frase}</h1>
  }

  const grande = modo === 'grande'

  const reproducir = () => {
    const elemento = videoRef.current
    if (!elemento) return
    elemento.pause()
    elemento.currentTime = 0
    elemento.muted = false
    setSilenciado(false)
    setModo('grande')
    const iniciarDesdeCero = () => {
      elemento.currentTime = 0
      elemento.play().catch(() => {
        elemento.muted = true
        setSilenciado(true)
        elemento.play().catch(() => setModo('mini'))
      })
    }
    if (elemento.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      iniciarDesdeCero()
    } else {
      elemento.addEventListener('canplay', iniciarDesdeCero, { once: true })
    }
  }

  const cerrar = () => {
    inicioAutomaticoPendiente.current = false
    videoRef.current?.pause()
    setModo('mini')
  }

  const alternarSonido = () => {
    const elemento = videoRef.current
    if (!elemento) return
    elemento.muted = !elemento.muted
    setSilenciado(elemento.muted)
  }

  return (
    <div className="flex flex-col items-center">
      <h1
        className={`${claseFrase} overflow-hidden transition-all duration-500 ease-out ${
          grande ? 'max-h-0 scale-90 opacity-0' : 'max-h-[40rem] scale-100 opacity-100'
        }`}
      >
        {frase}
      </h1>

      <div
        className={`relative w-full overflow-hidden transition-all duration-700 ease-out ${
          modo === 'espera'
            ? 'max-h-0 max-w-[22.5rem] opacity-0'
            : grande
              ? 'max-h-[40rem] max-w-[22.5rem] opacity-100'
              : 'mt-6 max-w-24 opacity-100 sm:max-w-28'
        }`}
      >
        <video
          ref={videoRef}
          src={video.src}
          poster={video.poster ?? undefined}
          playsInline
          preload="auto"
          muted={silenciado}
          onLoadedMetadata={(event) => {
            if (event.currentTarget.currentTime > 0.25) {
              event.currentTarget.currentTime = 0
            }
          }}
          onLoadedData={(event) => {
            if (event.currentTarget.currentTime > 0.25) {
              event.currentTarget.currentTime = 0
            }
          }}
          onCanPlay={(event) => {
            if (!inicioAutomaticoPendiente.current) return
            event.currentTarget.currentTime = 0
            event.currentTarget.play().catch(() => setModo('mini'))
            inicioAutomaticoPendiente.current = false
          }}
          onEnded={() => {
            inicioAutomaticoPendiente.current = false
            setModo('mini')
          }}
          aria-label="Video de presentación del Colegio Virtual Esencia"
          className={`aspect-[9/16] w-full rounded-2xl bg-[#1A2C42] object-contain shadow-2xl ring-2 ring-white/60 ${
            grande ? 'animate-video-entrada' : ''
          }`}
        />

        {grande ? (
          <>
            <button
              type="button"
              onClick={alternarSonido}
              aria-label={silenciado ? 'Activar sonido' : 'Silenciar'}
              className={`${claseBotonControl} bottom-3 left-3`}
            >
              {silenciado ? (
                <VolumeX className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={cerrar}
              aria-label="Cerrar video"
              className={`${claseBotonControl} right-3 top-3`}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={reproducir}
            aria-label="Reproducir video"
            className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/30 text-white transition-colors hover:bg-black/45"
          >
            <Play className="h-8 w-8" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}
