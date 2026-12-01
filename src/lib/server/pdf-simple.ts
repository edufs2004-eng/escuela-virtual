import 'server-only'
import { deflateSync } from 'node:zlib'

// Anchos (milésimas de em) de Helvetica para los códigos WinAnsi 32 a 255
// (métricas AFM de Adobe). Helvetica-Oblique usa los mismos anchos.
const ANCHOS_NORMAL: readonly number[] = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 350,
  556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350,
  350, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667,
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
]

const ANCHOS_NEGRITA: readonly number[] = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 350,
  556, 350, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350,
  350, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 350, 500, 667,
  278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278,
  611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
]

// ---------------------------------------------------------------------
// Generador de PDF mínimo (sin dependencias) para documentos de texto:
// títulos, párrafos con negrita/cursiva, listas, líneas, una imagen JPEG
// y pie de página. Usa las fuentes estándar del PDF (Helvetica), que todo
// lector de PDF trae, con codificación WinAnsi (español completo).
// ---------------------------------------------------------------------

export type Fuente = 'normal' | 'negrita' | 'cursiva'

export interface Tramo {
  texto: string
  fuente?: Fuente
}

export type Alineacion = 'izquierda' | 'centro' | 'justificado'

export type Bloque =
  | {
      tipo: 'parrafo'
      tramos: Tramo[]
      tamano?: number
      alineacion?: Alineacion
      sangria?: number
      espacioAntes?: number
      espacioDespues?: number
      color?: [number, number, number]
      /** Si no caben esta línea y las 2 siguientes del próximo bloque, pasa de página. */
      mantenerConSiguiente?: boolean
    }
  | {
      tipo: 'lista'
      items: Tramo[][]
      tamano?: number
      espacioAntes?: number
      espacioDespues?: number
    }
  | { tipo: 'espacio'; alto: number }
  | { tipo: 'linea'; espacioAntes?: number; espacioDespues?: number }
  | {
      tipo: 'imagen'
      jpeg: Uint8Array
      anchoPx: number
      altoPx: number
      ancho: number
      alineacion?: 'izquierda' | 'centro'
      espacioDespues?: number
    }

export interface OpcionesPdf {
  titulo: string
  autor: string
  /** Texto a la izquierda del pie de cada página. */
  pie?: string
  fecha?: Date
}

const ANCHO_PAGINA = 612 // carta
const ALTO_PAGINA = 792
const MARGEN_X = 62
const MARGEN_SUPERIOR = 60
const MARGEN_INFERIOR = 66
const ANCHO_UTIL = ANCHO_PAGINA - MARGEN_X * 2
const INTERLINEADO = 1.42

const NOMBRE_FUENTE: Record<Fuente, string> = {
  normal: 'F1',
  negrita: 'F2',
  cursiva: 'F3',
}

// Caracteres de Windows-1252 fuera de Latin-1.
const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
  0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
  0x017e: 0x9e, 0x0178: 0x9f,
}

/** Convierte texto Unicode a bytes WinAnsi (un carácter = un byte, 0-255). */
export function aWinAnsi(texto: string): string {
  let salida = ''
  for (const caracter of texto.replace(/[\t\r\n]+/g, ' ')) {
    const codigo = caracter.codePointAt(0) ?? 63
    if ((codigo >= 0x20 && codigo <= 0x7e) || (codigo >= 0xa0 && codigo <= 0xff)) {
      salida += caracter
    } else if (WIN_ANSI_EXTRA[codigo] !== undefined) {
      salida += String.fromCharCode(WIN_ANSI_EXTRA[codigo])
    } else if (codigo === 0x2010 || codigo === 0x2011 || codigo === 0x2012 || codigo === 0x2212) {
      salida += '-'
    } else if (codigo === 0x00a0 || codigo === 0x2007 || codigo === 0x202f) {
      salida += ' '
    } else {
      // Letras con otros acentos: se usa la letra base. El resto (emojis, etc.) se omite.
      const base = caracter.normalize('NFD').replace(/[̀-ͯ]/g, '')
      if (base.length === 1 && base.charCodeAt(0) >= 0x20 && base.charCodeAt(0) <= 0x7e) salida += base
    }
  }
  return salida
}

function anchoTexto(textoWinAnsi: string, fuente: Fuente, tamano: number): number {
  const tabla = fuente === 'negrita' ? ANCHOS_NEGRITA : ANCHOS_NORMAL
  let total = 0
  for (let i = 0; i < textoWinAnsi.length; i += 1) {
    const codigo = textoWinAnsi.charCodeAt(i)
    total += codigo >= 32 && codigo <= 255 ? tabla[codigo - 32] ?? 556 : 0
  }
  return (total * tamano) / 1000
}

function escaparCadena(textoWinAnsi: string): string {
  return textoWinAnsi.replace(/[\\()]/g, (c) => `\\${c}`)
}

function num(valor: number): string {
  return (Math.round(valor * 100) / 100).toString()
}

interface Segmento {
  texto: string // ya en WinAnsi
  fuente: Fuente
}

interface Palabra {
  segmentos: Segmento[]
  ancho: number
  fuenteEspacio: Fuente // fuente del espacio que la sigue
}

/** Separa los tramos en palabras (los tramos pegados sin espacio forman una palabra). */
function palabras(tramos: Tramo[], tamano: number): Palabra[] {
  const resultado: Palabra[] = []
  let actual: Segmento[] = []
  let fuenteEspacio: Fuente = 'normal'

  const cerrar = () => {
    if (actual.length === 0) return
    const ancho = actual.reduce((suma, s) => suma + anchoTexto(s.texto, s.fuente, tamano), 0)
    resultado.push({ segmentos: actual, ancho, fuenteEspacio })
    actual = []
  }

  for (const tramo of tramos) {
    const fuente = tramo.fuente ?? 'normal'
    const partes = aWinAnsi(tramo.texto).split(/( +)/)
    for (const parte of partes) {
      if (parte === '') continue
      if (parte.startsWith(' ')) {
        fuenteEspacio = fuente
        cerrar()
      } else {
        fuenteEspacio = fuente
        actual.push({ texto: parte, fuente })
      }
    }
  }
  cerrar()
  return resultado
}

/** Parte una palabra más ancha que la línea en trozos que sí caben. */
function partirPalabra(palabra: Palabra, anchoMaximo: number, tamano: number): Palabra[] {
  const trozos: Palabra[] = []
  let segmentos: Segmento[] = []
  let ancho = 0
  for (const segmento of palabra.segmentos) {
    let texto = ''
    for (const caracter of segmento.texto) {
      const anchoCaracter = anchoTexto(caracter, segmento.fuente, tamano)
      if (ancho + anchoCaracter > anchoMaximo && (texto !== '' || segmentos.length > 0)) {
        if (texto) segmentos.push({ texto, fuente: segmento.fuente })
        trozos.push({ segmentos, ancho, fuenteEspacio: palabra.fuenteEspacio })
        segmentos = []
        texto = ''
        ancho = 0
      }
      texto += caracter
      ancho += anchoCaracter
    }
    if (texto) segmentos.push({ texto, fuente: segmento.fuente })
  }
  if (segmentos.length > 0) trozos.push({ segmentos, ancho, fuenteEspacio: palabra.fuenteEspacio })
  return trozos
}

interface Linea {
  palabras: Palabra[]
  ancho: number // sin espacios extra
  espacios: number
  ultima: boolean
}

function partirEnLineas(tramos: Tramo[], tamano: number, anchoMaximo: number): Linea[] {
  const lineas: Linea[] = []
  let actual: Palabra[] = []
  let ancho = 0

  const anchoEspacio = (fuente: Fuente) => anchoTexto(' ', fuente, tamano)

  for (const original of palabras(tramos, tamano)) {
    const piezas = original.ancho > anchoMaximo ? partirPalabra(original, anchoMaximo, tamano) : [original]
    for (const palabra of piezas) {
      const separacion = actual.length > 0 ? anchoEspacio(actual[actual.length - 1].fuenteEspacio) : 0
      if (actual.length > 0 && ancho + separacion + palabra.ancho > anchoMaximo) {
        lineas.push({ palabras: actual, ancho, espacios: actual.length - 1, ultima: false })
        actual = []
        ancho = 0
      }
      ancho += (actual.length > 0 ? anchoEspacio(actual[actual.length - 1].fuenteEspacio) : 0) + palabra.ancho
      actual.push(palabra)
    }
  }
  if (actual.length > 0) lineas.push({ palabras: actual, ancho, espacios: actual.length - 1, ultima: true })
  return lineas
}

/** Operadores PDF para dibujar una línea de texto en (x, y). */
function dibujarLinea(linea: Linea, x: number, y: number, tamano: number, espacioExtra: number): string {
  // Une segmentos consecutivos de la misma fuente, con los espacios entre palabras.
  const corridas: Segmento[] = []
  linea.palabras.forEach((palabra, indice) => {
    for (const segmento of palabra.segmentos) {
      const ultimo = corridas[corridas.length - 1]
      if (ultimo && ultimo.fuente === segmento.fuente) ultimo.texto += segmento.texto
      else corridas.push({ ...segmento })
    }
    if (indice < linea.palabras.length - 1) {
      const ultimo = corridas[corridas.length - 1]
      if (ultimo && ultimo.fuente === palabra.fuenteEspacio) ultimo.texto += ' '
      else corridas.push({ texto: ' ', fuente: palabra.fuenteEspacio })
    }
  })

  let ops = `BT ${num(espacioExtra)} Tw ${num(x)} ${num(y)} Td`
  for (const corrida of corridas) {
    ops += ` /${NOMBRE_FUENTE[corrida.fuente]} ${num(tamano)} Tf (${escaparCadena(corrida.texto)}) Tj`
  }
  return `${ops} ET`
}

interface Pagina {
  ops: string[]
}

/** Crea el PDF y devuelve sus bytes. */
export function crearPdf(bloques: Bloque[], opciones: OpcionesPdf): Uint8Array {
  const paginas: Pagina[] = [{ ops: [] }]
  let y = ALTO_PAGINA - MARGEN_SUPERIOR
  let imagen: { jpeg: Uint8Array; anchoPx: number; altoPx: number } | null = null

  const paginaActual = () => paginas[paginas.length - 1]
  const nuevaPagina = () => {
    paginas.push({ ops: [] })
    y = ALTO_PAGINA - MARGEN_SUPERIOR
  }
  const asegurarEspacio = (alto: number) => {
    if (y - alto < MARGEN_INFERIOR) nuevaPagina()
  }
  const altoLinea = (tamano: number) => tamano * INTERLINEADO

  bloques.forEach((bloque, indice) => {
    if (bloque.tipo === 'espacio') {
      y -= bloque.alto
      if (y < MARGEN_INFERIOR) nuevaPagina()
      return
    }

    if (bloque.tipo === 'linea') {
      y -= bloque.espacioAntes ?? 4
      asegurarEspacio(2)
      paginaActual().ops.push(`q 0.75 0.8 0.86 RG 0.8 w ${num(MARGEN_X)} ${num(y)} m ${num(ANCHO_PAGINA - MARGEN_X)} ${num(y)} l S Q`)
      y -= bloque.espacioDespues ?? 10
      return
    }

    if (bloque.tipo === 'imagen') {
      imagen = { jpeg: bloque.jpeg, anchoPx: bloque.anchoPx, altoPx: bloque.altoPx }
      const alto = (bloque.ancho * bloque.altoPx) / bloque.anchoPx
      asegurarEspacio(alto)
      const x = bloque.alineacion === 'centro' ? (ANCHO_PAGINA - bloque.ancho) / 2 : MARGEN_X
      y -= alto
      paginaActual().ops.push(`q ${num(bloque.ancho)} 0 0 ${num(alto)} ${num(x)} ${num(y)} cm /Im1 Do Q`)
      y -= bloque.espacioDespues ?? 12
      return
    }

    if (bloque.tipo === 'lista') {
      const tamano = bloque.tamano ?? 10.5
      const sangria = 16
      y -= bloque.espacioAntes ?? 0
      for (const item of bloque.items) {
        const lineas = partirEnLineas(item, tamano, ANCHO_UTIL - sangria)
        lineas.forEach((linea, numeroLinea) => {
          asegurarEspacio(altoLinea(tamano))
          y -= altoLinea(tamano)
          if (numeroLinea === 0) {
            paginaActual().ops.push(`BT /F1 ${num(tamano)} Tf ${num(MARGEN_X + 4)} ${num(y)} Td (${String.fromCharCode(0x95)}) Tj ET`)
          }
          let extra = !linea.ultima && linea.espacios > 0 ? (ANCHO_UTIL - sangria - linea.ancho) / linea.espacios : 0
          if (extra > tamano * 0.5) extra = 0
          paginaActual().ops.push(dibujarLinea(linea, MARGEN_X + sangria, y, tamano, extra))
        })
        y -= tamano * 0.35
      }
      y -= bloque.espacioDespues ?? 6
      return
    }

    // Párrafo
    const tamano = bloque.tamano ?? 10.5
    const sangria = bloque.sangria ?? 0
    const anchoMaximo = ANCHO_UTIL - sangria
    const lineas = partirEnLineas(bloque.tramos, tamano, anchoMaximo)
    y -= bloque.espacioAntes ?? 0

    if (bloque.mantenerConSiguiente) {
      const siguiente = bloques[indice + 1]
      const tamanoSiguiente = siguiente && siguiente.tipo === 'parrafo' ? siguiente.tamano ?? 10.5 : 10.5
      asegurarEspacio(lineas.length * altoLinea(tamano) + 2 * altoLinea(tamanoSiguiente) + (bloque.espacioDespues ?? 0))
    }

    const [r, g, b] = bloque.color ?? [0.1, 0.1, 0.12]
    for (const linea of lineas) {
      asegurarEspacio(altoLinea(tamano))
      y -= altoLinea(tamano)
      let x = MARGEN_X + sangria
      let extra = 0
      if (bloque.alineacion === 'centro') x += (anchoMaximo - linea.ancho) / 2
      else if (bloque.alineacion === 'justificado' && !linea.ultima && linea.espacios > 0) {
        extra = (anchoMaximo - linea.ancho) / linea.espacios
        // Si los espacios quedarían muy abiertos (palabra larga en la línea siguiente), no justifica.
        if (extra > tamano * 0.5) extra = 0
      }
      paginaActual().ops.push(`${num(r)} ${num(g)} ${num(b)} rg ${dibujarLinea(linea, x, y, tamano, extra)} 0 g`)
    }
    y -= bloque.espacioDespues ?? 6
  })

  // Pie de página con numeración.
  const total = paginas.length
  paginas.forEach((pagina, indice) => {
    const yPie = MARGEN_INFERIOR - 30
    pagina.ops.push(`q 0.75 0.8 0.86 RG 0.6 w ${num(MARGEN_X)} ${num(yPie + 12)} m ${num(ANCHO_PAGINA - MARGEN_X)} ${num(yPie + 12)} l S Q`)
    if (opciones.pie) {
      pagina.ops.push(`0.4 0.45 0.52 rg BT /F1 7.5 Tf ${num(MARGEN_X)} ${num(yPie)} Td (${escaparCadena(aWinAnsi(opciones.pie))}) Tj ET 0 g`)
    }
    const numeracion = aWinAnsi(`Página ${indice + 1} de ${total}`)
    const anchoNumeracion = anchoTexto(numeracion, 'normal', 7.5)
    pagina.ops.push(`0.4 0.45 0.52 rg BT /F1 7.5 Tf ${num(ANCHO_PAGINA - MARGEN_X - anchoNumeracion)} ${num(yPie)} Td (${escaparCadena(numeracion)}) Tj ET 0 g`)
  })

  return serializar(paginas, imagen, opciones)
}

function textoPdfUnicode(texto: string): string {
  let hex = 'FEFF'
  for (let i = 0; i < texto.length; i += 1) {
    hex += texto.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()
  }
  return `<${hex}>`
}

function fechaPdf(fecha: Date): string {
  const p = (n: number) => n.toString().padStart(2, '0')
  return `D:${fecha.getUTCFullYear()}${p(fecha.getUTCMonth() + 1)}${p(fecha.getUTCDate())}${p(fecha.getUTCHours())}${p(fecha.getUTCMinutes())}${p(fecha.getUTCSeconds())}Z`
}

function serializar(
  paginas: Pagina[],
  imagen: { jpeg: Uint8Array; anchoPx: number; altoPx: number } | null,
  opciones: OpcionesPdf,
): Uint8Array {
  const partes: Buffer[] = []
  const desplazamientos: number[] = []
  let largo = 0

  const escribir = (contenido: string | Buffer) => {
    const buffer = typeof contenido === 'string' ? Buffer.from(contenido, 'latin1') : contenido
    partes.push(buffer)
    largo += buffer.length
  }
  const objeto = (numero: number, cuerpo: string | Buffer[]) => {
    desplazamientos[numero] = largo
    escribir(`${numero} 0 obj\n`)
    if (typeof cuerpo === 'string') escribir(cuerpo)
    else cuerpo.forEach((parte) => escribir(parte))
    escribir('\nendobj\n')
  }

  // Números de objeto: 1 catálogo, 2 páginas, 3-5 fuentes, 6 info, 7 imagen, luego páginas y contenidos.
  const primeraPagina = 8
  const idsPaginas = paginas.map((_, i) => primeraPagina + i * 2)

  escribir('%PDF-1.4\n')
  escribir(Buffer.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))

  objeto(1, '<< /Type /Catalog /Pages 2 0 R >>')
  objeto(2, `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] /Count ${paginas.length} >>`)
  objeto(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  objeto(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  objeto(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>')
  objeto(6, `<< /Title ${textoPdfUnicode(opciones.titulo)} /Author ${textoPdfUnicode(opciones.autor)} /Producer (Colegio Virtual Esencia) /CreationDate (${fechaPdf(opciones.fecha ?? new Date())}) >>`)
  if (imagen) {
    objeto(7, [
      Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${imagen.anchoPx} /Height ${imagen.altoPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imagen.jpeg.length} >>\nstream\n`, 'latin1'),
      Buffer.from(imagen.jpeg),
      Buffer.from('\nendstream', 'latin1'),
    ])
  } else {
    objeto(7, '<< >>')
  }

  const recursos = `<< /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>${imagen ? ' /XObject << /Im1 7 0 R >>' : ''} >>`
  paginas.forEach((pagina, i) => {
    const idPagina = idsPaginas[i]
    const contenido = deflateSync(Buffer.from(pagina.ops.join('\n'), 'latin1'))
    objeto(idPagina, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO_PAGINA} ${ALTO_PAGINA}] /Resources ${recursos} /Contents ${idPagina + 1} 0 R >>`)
    objeto(idPagina + 1, [
      Buffer.from(`<< /Length ${contenido.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      contenido,
      Buffer.from('\nendstream', 'latin1'),
    ])
  })

  const totalObjetos = primeraPagina + paginas.length * 2
  const inicioXref = largo
  let xref = `xref\n0 ${totalObjetos}\n0000000000 65535 f \n`
  for (let i = 1; i < totalObjetos; i += 1) {
    xref += `${(desplazamientos[i] ?? 0).toString().padStart(10, '0')} 00000 n \n`
  }
  escribir(xref)
  escribir(`trailer\n<< /Size ${totalObjetos} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`)

  return new Uint8Array(Buffer.concat(partes))
}
