// Gera os SVGs da marca e os ícones do PWA a partir de brand/logo-original.png
// Símbolo: polígonos exatos. Letras: vetorização (potrace) da máscara cinza.
import sharp from 'sharp'
import potrace from 'potrace'
import { writeFileSync } from 'node:fs'
const Z = 8, box = { left: 30, top: 515, width: 908, height: 134 }
const { data, info } = await sharp('brand/logo-original.png').removeAlpha().extract(box)
  .resize({ width: box.width * Z, kernel: 'cubic' }).blur(3).greyscale().raw().toBuffer({ resolveWithObject: true })
const png = await sharp(data, { raw: info }).png().toBuffer()
const svg = await new Promise((ok, no) => potrace.trace(png, { threshold: 165, turdSize: 200, optTolerance: 1.2, alphaMax: 1 }, (e, s) => e ? no(e) : ok(s)))
const letras = svg.match(/ d="([^"]+)"/)[1].replace(/-?\d+(\.\d+)?/g, n => +(n / Z).toFixed(1))
const barras = 'M391 333h38v166h-38zM438.5 286H477v213h-38.5zM489 392.5 530 357v142h-41zM537.5 251 577 286v213h-39.5z'
const telhado = 'M344.5 406.5 482 270 623 407.5h-32L482.300 299 375 406.500z'
// vão branco entre telhado e barras: a área sob o telhado à direita da 2ª barra fica vazia no original
const corpo = (c, l) => `<path fill="${c}" d="${barras}"/><path fill="${l}" d="${telhado}"/>`
const doc = (vb, body, t = 'Eletrofer') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${t}">${body}</svg>\n`
const texto = c => `<path fill="${c}" fill-rule="evenodd" transform="translate(${box.left} ${box.top})" d="${letras}"/>`
const CZ = '#4C4C4E', LJ = '#F15A29'
const saida = {
  'logo': doc('38 249 892 393', corpo(CZ, LJ) + texto(CZ)),
  'logo-clara': doc('38 249 892 393', corpo('#FFFFFF', LJ) + texto('#FFFFFF')),
  'simbolo': doc('343 249 282 252', corpo(CZ, LJ)),
  'simbolo-claro': doc('343 249 282 252', corpo('#FFFFFF', LJ)),
}
for (const [n, s] of Object.entries(saida)) writeFileSync(`public/${n}.svg`, s)
// Partes separadas para a animação do login (cada letra com seus vazados)
const letrasSep = letras.split(/(?=M)/).map(p => { const x = p.match(/-?[\d.]+/g).map(Number).filter((_, i) => i % 2 === 0); return { p, a: Math.min(...x), b: Math.max(...x) } })
  .sort((q, r) => q.a - r.a || r.b - q.b).reduce((g, s) => { const u = g.at(-1); if (u && s.a < u.b) u.p += s.p; else g.push({ ...s }); return g }, []).map(g => g.p.trim())
writeFileSync('src/logo-partes.ts', `// Gerado por scripts/logo.mjs\nexport const BARRAS = ${JSON.stringify(barras.split(/(?=M)/))}\nexport const TELHADO = '${telhado}'\nexport const LETRAS = ${JSON.stringify(letrasSep)}\n`)
const icone = f => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#000" d="M0 0h512v512H0z"/><g transform="translate(256 256) scale(${f}) translate(-484 -379)">${corpo('#FFFFFF', LJ)}</g></svg>`)
for (const [n, t, f] of [['icon-192', 192, 1.4], ['icon-512', 512, 1.4], ['icon-maskable', 512, 1.08], ['apple-touch-icon', 180, 1.3]])
  await sharp(icone(f), { density: 200 }).resize(t, t).png().toFile(`public/${n}.png`)
if (process.argv[2]) { // comparação com o original
  const r = await sharp(Buffer.from(doc('0 0 968 968', corpo(CZ, LJ) + texto(CZ))), { density: 72 }).resize(968, 968).flatten({ background: '#fff' }).png().toBuffer()
  const o = await sharp('brand/logo-original.png').removeAlpha().toBuffer()
  const d = await sharp(o).composite([{ input: r, blend: 'difference' }]).png().toBuffer()
  await sharp({ create: { width: 1936, height: 460, channels: 3, background: '#fff' } }).composite([
    { input: await sharp(r).extract({ left: 0, top: 220, width: 968, height: 440 }).toBuffer(), left: 0, top: 0 },
    { input: await sharp(d).extract({ left: 0, top: 220, width: 968, height: 440 }).toBuffer(), left: 968, top: 0 }]).png().toFile(process.argv[2])
}
