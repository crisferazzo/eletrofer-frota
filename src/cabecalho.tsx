import { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sino } from './avisos'
import { Icone, useApp } from './ui'

const iniciais = (n: string) => { const p = n.split(/[\s.@_-]+/).filter(Boolean); return ((p[0]?.[0] ?? '') + (p.length > 1 && !n.includes('@') ? p.at(-1)![0] : '')).toUpperCase() }

/** Foto da conta Google. Sem foto ou sem sinal, as iniciais. */
function Avatar({ nome, foto }: { nome: string; foto?: string }) {
  const [ruim, setRuim] = useState(false)
  return <span className="avatar" aria-hidden>{foto && !ruim ? <img src={foto} alt="" referrerPolicy="no-referrer" onError={() => setRuim(true)} /> : iniciais(nome)}</span>
}
/** Nome, sino e foto. A foto abre o menu: ajustes, guia e sair. */
function Eu() {
  const { s, d, sair, verGuia } = useApp(), id = useId(), ir = useNavigate(), [certeza, setCerteza] = useState(false)
  const nome = d.motoristas.find(m => m.id === s.motorista_id)?.nome ?? s.nome ?? s.email, faltam = d.lancamentos.filter(l => l.pendente).length
  const fecha = () => document.getElementById(id)?.hidePopover(), vai = (f: () => void) => () => { fecha(); f() }
  return <><div className="eu"><b title={nome}>{nome.includes('@') ? nome.split('@')[0] : nome}</b><span>{s.papel === 'admin' ? 'Administrador' : 'Motorista'}</span></div><Sino />
    <button type="button" className="foto-menu" popoverTarget={id} aria-label="Abrir menu"><Avatar nome={nome} foto={s.foto} /></button>
    <div id={id} popover="auto" className="menu" onToggle={e => { if ((e as { newState?: string }).newState === 'closed') setCerteza(false) }}><div><b>{nome}</b><p className="suave p">{s.email}</p></div>
      {s.papel === 'admin' && <button type="button" onClick={vai(() => ir('/ajustes'))}><Icone n="ajustes" />Ajustes</button>}
      <button type="button" onClick={vai(verGuia)}><Icone n="livro" />Como usar o app</button>
      {certeza && <p className="nota" style={{ margin: '6px 0' }}>{faltam === 1 ? '1 gasto ainda não foi enviado' : `${faltam} gastos ainda não foram enviados`}. Espere ter sinal antes de sair.</p>}
      <button type="button" className="sair" onClick={() => faltam && !certeza ? setCerteza(true) : vai(sair)()}><Icone n="sair" />{certeza ? 'Sair mesmo assim' : 'Sair'}</button></div></>
}
/** Barra do topo no celular. No computador, os mesmos dados ficam no pé do menu lateral (Quem). */
export const Cabecalho = () => <header className="cab"><img className="simbolo" src="./simbolo-claro.svg" alt="Eletrofer" width="40" height="36" /><Eu /></header>
export const Quem = () => <div className="quem"><div><Eu /></div></div>
