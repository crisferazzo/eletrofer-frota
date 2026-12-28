import { useEffect, useRef, useState } from 'react'
import type { Rascunho } from './dominio/tipos'
import { Icone, useApp } from './ui'

/**
 * Guarda sozinho o que está sendo preenchido. Fica no banco, só para quem escreveu: vale em qualquer aparelho e nada sigiloso fica no celular.
 * `dados` precisa caber em JSON. Nada é guardado até a pessoa mudar alguma coisa.
 */
export function useRascunho(tipo: Rascunho['tipo'], ligado: boolean, r: Rascunho | undefined, dados: object) {
  const { api, fazer } = useApp(), txt = JSON.stringify(dados), [estado, setEstado] = useState<'' | 'salvo' | 'falhou'>('')
  const x = useRef({ id: r?.id ?? crypto.randomUUID(), salvo: txt, txt, existe: !!r, mexeu: false, feito: false, fila: Promise.resolve() as Promise<unknown>, t: 0 as unknown as ReturnType<typeof setTimeout> }).current
  x.txt = txt
  const salva = () => { const t = x.txt; return x.fila = x.fila.catch(() => { /* a falha já apareceu */ }).then(async () => { if (x.feito || t === x.salvo) return; await api.salvarRascunho({ id: x.id, tipo, dados: JSON.parse(t), atualizado_em: new Date().toISOString() }); x.salvo = t; x.existe = x.mexeu = true }) }
  useEffect(() => {
    if (!ligado || txt === x.salvo) return
    x.t = setTimeout(() => { salva().then(() => setEstado('salvo'), () => setEstado('falhou')) }, 900)
    return () => clearTimeout(x.t)
  }, [txt, ligado]) // eslint-disable-line
  // Fechou sem criar: guarda o que faltava e mostra o rascunho na lista
  useEffect(() => () => { if (ligado && !x.feito && (x.mexeu || x.txt !== x.salvo)) fazer(async () => { await salva() }, tipo === 'frete' ? 'Rascunho guardado em Fretes' : 'Rascunho guardado em Obras').catch(() => { /* sem sinal */ }) }, []) // eslint-disable-line
  return {
    /** Depois de criar: o rascunho não serve mais. Se a limpeza falhar, ele só continua na lista. */
    concluir: async () => { if (!ligado) return; clearTimeout(x.t); await x.fila.catch(() => { /* nada */ }); x.feito = true; if (x.existe) await api.excluirRascunho(x.id).catch(() => { /* nada */ }) },
    aviso: ligado && estado ? <p className={estado === 'falhou' ? 'nota' : 'suave p'} role="status">{estado === 'falhou' ? 'Sem conexão: o rascunho ainda não foi guardado.' : 'Rascunho guardado. Pode fechar e continuar depois.'}</p> : null,
  }
}

const nomeR = (r: Rascunho) => { const f = r.dados.f ?? {}; return r.tipo === 'frete' ? f.destino?.trim() ? `Frete para ${f.destino.split(',')[0]}` : 'Frete sem destino' : f.nome?.trim() || r.dados.cliente?.nome || 'Obra sem nome' }
export function Rascunhos({ tipo, abrir }: { tipo: Rascunho['tipo']; abrir(r: Rascunho): void }) {
  const { d, api, fazer } = useApp(), [certeza, setCerteza] = useState(''), xs = d.rascunhos.filter(r => r.tipo === tipo).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em))
  return xs.length ? <section className="papel rascunhos"><h2>Rascunhos</h2>{xs.map(r => <div className="linha" key={r.id}><button type="button" className="fila via" onClick={() => abrir(r)}><div><h3>{nomeR(r)}</h3><p className="suave p">Guardado em {new Date(r.atualizado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p></div><span className="p dir">Continuar</span></button>
    <button type="button" className="bt txt" aria-label={certeza === r.id ? `Confirmar: apagar ${nomeR(r)}` : `Apagar rascunho ${nomeR(r)}`} onClick={() => certeza === r.id ? void fazer(() => api.excluirRascunho(r.id), 'Rascunho apagado') : setCerteza(r.id)}>{certeza === r.id ? 'Apagar?' : <Icone n="x" />}</button></div>)}</section> : null
}
