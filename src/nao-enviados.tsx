import { useState } from 'react'
import { useApp } from './ui'

/** Lançado sem sinal e recusado depois pelo servidor. Nada some sozinho: a pessoa tenta de novo ou descarta. */
export function NaoEnviados() {
  const { d, api, fazer } = useApp(), [certeza, setCerteza] = useState(''), r = d.recusados ?? []
  if (!r.length) return null
  const faz = (f: () => Promise<void>) => { setCerteza(''); void fazer(f).catch(() => { /* o aviso já apareceu */ }) }
  return <section className="nota pilha" aria-label="Não enviados">
    <div><h2>{r.length === 1 ? '1 registro não foi enviado' : `${r.length} registros não foram enviados`}</h2><p>O servidor recusou. Nada foi apagado: confira, tente de novo ou descarte e lance outra vez.</p></div>
    {r.map(x => <div className="papel pilha" key={x.id} style={{ gap: 8, color: 'var(--tinta)' }}>
      <div><h3>{x.titulo}</h3><p className="suave p">{x.detalhe}</p></div>
      <p className="erro">{x.erro}</p>
      <div className="linha"><button type="button" className="bt forte" style={{ flex: 1 }} onClick={() => faz(() => api.reenviar(x.id))}>Tentar de novo</button><button type="button" className="bt" style={{ color: 'var(--ruim)' }} onClick={() => certeza === x.id ? faz(() => api.descartar(x.id)) : setCerteza(x.id)}>{certeza === x.id ? 'Apagar de vez' : 'Descartar'}</button></div>
    </div>)}
    {r.length > 1 && <button type="button" className="bt" onClick={() => faz(() => api.reenviar())}>Tentar todos de novo, na ordem</button>}
  </section>
}
