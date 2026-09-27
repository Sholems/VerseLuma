// QR codes as SVG, drawn with the qrcode-generator library.
import qrcode from 'qrcode-generator'

export function qrSvg(text, { size = 360, dark = '#000000', light = '#ffffff' } = {}) {
  const code = qrcode(0, 'M')
  code.addData(String(text))
  code.make()
  const count = code.getModuleCount()
  const margin = 2
  const total = count + margin * 2
  let path = ''
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) path += `M${column + margin} ${row + margin}h1v1h-1z`
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${light}"/><path d="${path}" fill="${dark}"/></svg>`
}
