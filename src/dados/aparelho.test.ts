import { afterEach, expect, test, vi } from 'vitest'
import { prepararSemSinal } from './aparelho'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
/** Navegador de mentira: cada tentativa termina no estado pedido. 'erro' = o próprio registro falha. */
function navegador(fins: string[]) {
  const register = vi.fn(async () => {
    const fim = fins[register.mock.calls.length - 1]
    if (fim === 'erro') throw new TypeError('sem rede')
    const w = Object.assign(new EventTarget(), { state: 'installing' })
    queueMicrotask(() => { w.state = fim; w.dispatchEvent(new Event('statechange')) })
    return { installing: w, active: null }
  })
  const janela = new EventTarget()
  vi.stubGlobal('navigator', { serviceWorker: { register } })
  vi.stubGlobal('addEventListener', janela.addEventListener.bind(janela)); vi.stubGlobal('removeEventListener', janela.removeEventListener.bind(janela))
  return { register, janela }
}
test('instala de primeira e não repete', async () => { const { register } = navegador(['activated']); await prepararSemSinal([.001]); expect(register).toHaveBeenCalledTimes(1) })
test('repete quando a instalação cai no meio ou nem começa', async () => { const { register } = navegador(['redundant', 'erro', 'activated']); await prepararSemSinal([.001, .001, .001]); expect(register).toHaveBeenCalledTimes(3) })
test('para depois da última espera', async () => { const { register } = navegador(['redundant', 'redundant', 'redundant']); await prepararSemSinal([.001, .001]); expect(register).toHaveBeenCalledTimes(3) })
test('tenta na hora quando o sinal volta', async () => {
  const { register, janela } = navegador(['redundant', 'activated']), p = prepararSemSinal([9999])
  await new Promise(r => setTimeout(r, 5)); expect(register).toHaveBeenCalledTimes(1)
  janela.dispatchEvent(new Event('online')); await p; expect(register).toHaveBeenCalledTimes(2)
})
