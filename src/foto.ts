/** Reduz a foto para caber em internet ruim. */
export async function reduzir(f: File): Promise<Blob> {
  const b = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(b.width, b.height)), c = document.createElement('canvas')
  c.width = b.width * k; c.height = b.height * k; c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(new Error('Não foi possível ler a foto.')), 'image/jpeg', .75))
}
