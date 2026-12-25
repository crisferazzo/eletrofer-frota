import { useState } from 'react'
import { Sino } from './avisos'
import { Icone, useApp } from './ui'

const iniciais = (n: string) => { const p = n.split(/[\s.@_-]+/).filter(Boolean); return ((p[0]?.[0] ?? '') + (p.length > 1 && !n.includes('@') ? p.at(-1)![0] : '')).toUpperCase() }

/** Foto da conta Google. Sem foto ou sem sinal, as iniciais. */
function Avatar({ nome, foto }: { nome: string; foto?: string }) {
  const [ruim, setRuim] = useState(false)
  return <span className="avatar" aria-hidden>{foto && !ruim ? <img src={foto} alt="" referrerPolicy="no-referrer" onError={() => setRuim(true)} /> : iniciais(nome)}</span>
}
function Eu() {
  const { s, d } = useApp(), nome = d.motoristas.find(m => m.id === s.motorista_id)?.nome ?? s.nome ?? s.email
  return <><div className="eu"><b title={nome}>{nome.includes('@') ? nome.split('@')[0] : nome}</b><span>{s.papel === 'admin' ? 'Administrador' : 'Motorista'}</span></div><Sino /><Avatar nome={nome} foto={s.foto} /></>
}
/** Barra do topo no celular. No computador, os mesmos dados ficam no pé do menu lateral (Quem). */
export function Cabecalho() {
  const { sair } = useApp()
  return <header className="cab"><img className="simbolo" src="./simbolo-claro.svg" alt="Eletrofer" width="40" height="36" /><Eu /><button onClick={sair} aria-label="Sair"><Icone n="sair" /></button></header>
}
export function Quem() {
  const { sair } = useApp()
  return <div className="quem"><div><Eu /></div><button onClick={sair}>Sair</button></div>
}
