import { afterEach, expect, test, vi } from 'vitest'
import { acompanharVersao, prepararSemSinal } from './aparelho'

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

/** App aberto, já controlado por uma versão (ou não, na primeira instalação). */
function aberto(controlado = true) {
  vi.useFakeTimers()
  const update = vi.fn(async () => {}), sw = Object.assign(new EventTarget(), { controller: controlado ? {} : null, getRegistration: async () => ({ update }) })
  const tela = { janela: false }, doc = Object.assign(new EventTarget(), { visibilityState: 'visible', querySelector: () => tela.janela ? {} : null }), janela = new EventTarget(), recarregar = vi.fn()
  vi.stubGlobal('navigator', { serviceWorker: sw }); vi.stubGlobal('document', doc); vi.stubGlobal('window', { setInterval })
  vi.stubGlobal('addEventListener', janela.addEventListener.bind(janela))
  acompanharVersao(recarregar)
  const digita = (campo: object) => { const e = new Event('input'); Object.defineProperty(e, 'target', { value: campo }); doc.dispatchEvent(e) }
  return { sw, doc, janela, tela, update, recarregar, digita, versaoNova: () => sw.dispatchEvent(new Event('controllerchange')) }
}
test('versão nova recarrega o app', () => { const a = aberto(); a.versaoNova(); expect(a.recarregar).toHaveBeenCalledTimes(1) })
test('a primeira instalação não recarrega', () => { const a = aberto(false); a.versaoNova(); expect(a.recarregar).not.toHaveBeenCalled(); a.versaoNova(); expect(a.recarregar).toHaveBeenCalledTimes(1) })
test('com janela aberta, espera ela fechar', () => {
  const a = aberto(); a.tela.janela = true; a.versaoNova(); vi.advanceTimersByTime(30000); expect(a.recarregar).not.toHaveBeenCalled()
  a.tela.janela = false; vi.advanceTimersByTime(3000); expect(a.recarregar).toHaveBeenCalledTimes(1)
})
test('campo preenchido segura a troca até sair da tela', () => {
  const a = aberto(), campo = { type: 'text', value: '350', isConnected: true }; a.digita(campo); a.versaoNova(); vi.advanceTimersByTime(9000); expect(a.recarregar).not.toHaveBeenCalled()
  campo.isConnected = false; vi.advanceTimersByTime(3000); expect(a.recarregar).toHaveBeenCalledTimes(1)
})
test('procura versão ao voltar para a tela e quando o sinal volta, sem repetir a cada toque', async () => {
  const a = aberto(); a.doc.dispatchEvent(new Event('visibilitychange')); a.janela.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(0); expect(a.update).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(61000); a.janela.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(0); expect(a.update).toHaveBeenCalledTimes(2)
})
