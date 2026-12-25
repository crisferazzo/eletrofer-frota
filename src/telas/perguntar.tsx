import { useState } from 'react'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { EXEMPLOS, entender, responder, type Resposta } from '../dominio/perguntas'
import { Campo, Janela, useApp } from '../ui'

/** Pergunta em português, resposta com os números do app. Nada sai do aparelho. */
export function Perguntar({ fechar }: { fechar(): void }) {
  const { d } = useApp(), [q, setQ] = useState(''), [r, setR] = useState<{ q: string; x: Resposta | null } | null>(null)
  const vai = (t: string) => { if (!t.trim()) return; const p = entender(t, d, hoje()); setQ(t); setR({ q: t, x: p && responder(p, d, hoje()) }) }
  const mx = Math.max(...(r?.x?.linhas ?? []).map(l => Math.abs(l.peso)), 1e-9)
  return <Janela titulo="Pergunte" classe="busca" fechar={fechar}>
    <Campo r="O que você quer saber?"><input value={q} autoFocus maxLength={160} placeholder="Ex.: qual cliente deu mais lucro em março?" enterKeyHint="search" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); vai(q); e.currentTarget.blur() } }} /></Campo>
    <button type="button" className="bt forte" onClick={() => vai(q)}>Perguntar</button>
    {r && <section key={r.q} className="pilha entra" aria-live="polite" style={{ gap: 10 }}>{r.x ? <><p className="suave p">{r.x.titulo}</p><p className="resp">{r.x.frase}</p>
      {r.x.linhas.length > 0 && <div>{r.x.linhas.map((l, i) => <div className="lx" key={i}><div className="lz"><span>{l.nome}</span><b className="num" style={{ color: l.peso < 0 ? 'var(--ruim)' : undefined }}>{l.valor}</b></div><div className="lb"><i style={{ width: Math.max(1, Math.abs(l.peso) / mx * 100) + '%', background: l.peso < 0 ? 'var(--ruim)' : 'var(--tinta)' }} /></div>{l.sub && <p className="p suave">{l.sub}</p>}</div>)}</div>}
      {r.x.nota && <p className="p suave">{r.x.nota}</p>}</> : <p className="nota">Não entendi essa. Tente dizer o que quer medir (lucro, gasto, km, média) e de quem: cliente, caminhão, motorista ou rota.</p>}</section>}
    <div className="campo"><span>{r ? 'Outras perguntas' : 'Por exemplo'}</span><div className="opcoes">{EXEMPLOS.filter(e => e !== r?.q).map(e => <button type="button" key={e} onClick={() => vai(e)}>{e}</button>)}</div></div>
    <div className="linha" style={{ gap: 2, flexWrap: 'nowrap' }}><p className="suave p">Respostas calculadas neste aparelho</p><Info k="limite_dados" /></div></Janela>
}
