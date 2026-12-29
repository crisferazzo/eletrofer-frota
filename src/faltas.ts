/** Problema em um campo: a janela mostra o recado junto dele. Fora de uma janela, vale a mensagem comum. */
export class Falta extends Error { constructor(readonly campo: string, readonly curto: string, message = curto, readonly etapa?: number) { super(message) } }
/** Vários campos com problema de uma vez. Fora de uma janela, as mensagens saem juntas. */
export class Faltas extends Error { constructor(readonly lista: Falta[]) { super(lista.map(f => f.message).join(' ')) } }

/** Roda todas as conferências e só então reclama, com tudo o que achou. Outro tipo de erro para na hora. */
export function junta<T extends Record<string, () => unknown>>(regras: T): { [K in keyof T]: ReturnType<T[K]> } {
  const valores = {} as Record<string, unknown>, faltas: Falta[] = []
  for (const nome in regras) try { valores[nome] = regras[nome]() } catch (e) { if (!(e instanceof Falta)) throw e; faltas.push(e) }
  if (faltas.length) throw new Faltas(faltas)
  return valores as { [K in keyof T]: ReturnType<T[K]> }
}
