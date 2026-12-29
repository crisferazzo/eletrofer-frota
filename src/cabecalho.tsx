import { useEffect, useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sino } from './avisos'
import { Perguntar } from './telas/perguntar'
import { funcao, naFila } from './dominio/obras'
import { PAPEIS } from './dominio/tipos'
import { EscolheIcones } from './icones3d'
import { Icone, Janela, useApp } from './ui'

const iniciais = (n: string) => { const p = n.split(/[\s.@_-]+/).filter(Boolean); return ((p[0]?.[0] ?? '') + (p.length > 1 && !n.includes('@') ? p.at(-1)![0] : '')).toUpperCase() }

/** Foto da conta Google. Sem foto ou sem sinal, as iniciais. */
export function Avatar({ nome, foto }: { nome: string; foto?: string }) {
  const [ruim, setRuim] = useState(false)
  return <span className="avatar" aria-hidden>{foto && !ruim ? <img src={foto} alt="" referrerPolicy="no-referrer" onError={() => setRuim(true)} /> : iniciais(nome)}</span>
}
/** Nome, sino e foto. A foto abre o menu: ajustes, guia, modo de demonstração e sair. */
function Eu() {
  const { s, d, sair, verGuia, modo } = useApp(), id = useId(), ir = useNavigate(), [certeza, setCerteza] = useState(false), [icones, setIcones] = useState(false)
  const cad = d.motoristas.find(m => m.id === s.motorista_id), nome = cad?.nome ?? s.nome ?? s.email, faltam = naFila(d), recusados = d.recusados?.length ?? 0
  const fecha = () => document.getElementById(id)?.hidePopover(), vai = (f: () => void) => () => { fecha(); f() }
  return <><div className="eu"><b title={nome}>{nome.includes('@') ? nome.split('@')[0] : nome}</b><span>{s.papel === 'motorista' ? funcao(cad) : PAPEIS[s.papel]}</span></div><Sino />
    <button type="button" className="foto-menu" popoverTarget={id} aria-label="Abrir menu"><Avatar nome={nome} foto={s.foto} /></button>
    <div id={id} popover="auto" className="menu" onToggle={e => { if ((e as { newState?: string }).newState === 'closed') setCerteza(false) }}><div><b>{nome}</b><p className="suave p">{s.email}</p></div>
      {s.papel === 'admin' && <button type="button" onClick={vai(() => ir('/auditoria'))}><Icone n="escudo" />Auditoria</button>}
      {s.papel === 'admin' && <button type="button" onClick={vai(() => ir('/ajustes'))}><Icone n="ajustes" />Ajustes</button>}
      {s.papel !== 'admin' && <button type="button" onClick={vai(() => setIcones(true))}><Icone n="painel" />Ícones</button>}
      <button type="button" onClick={vai(verGuia)}><Icone n="livro" />Como usar o app</button>
      {modo && <label className="check"><Icone n="tela" /><span>Modo de demonstração</span><input type="checkbox" checked={modo.ligado} onChange={e => { const liga = e.target.checked; fecha(); modo.muda(liga) }} /></label>}
      {certeza && faltam > 0 && <p className="nota" style={{ margin: '6px 0' }}>{faltam === 1 ? '1 registro ainda não foi enviado' : `${faltam} registros ainda não foram enviados`}. Espere ter sinal antes de sair. Se sair agora, ficam guardados neste aparelho, com as fotos, até você entrar de novo.</p>}
      {certeza && recusados > 0 && <p className="nota" style={{ margin: '6px 0' }}>{recusados === 1 ? '1 registro foi recusado e está' : `${recusados} registros foram recusados e estão`} em Não enviados. Resolva antes de sair.</p>}
      <button type="button" className="sair" onClick={() => (faltam || recusados) && !certeza ? setCerteza(true) : vai(sair)()}><Icone n="sair" />{certeza ? 'Sair mesmo assim' : 'Sair'}</button></div>
    {icones && <Janela titulo="Ícones" fechar={() => setIcones(false)}><p className="suave p">Dos menus e dos botões de gasto. Vale só para você, neste aparelho.</p><EscolheIcones email={s.email} /></Janela>}</>
}
/** Barra do topo no celular. */
export const Cabecalho = () => <header className="cab"><img className="simbolo" src="./simbolo-claro.svg" alt="Eletrofer" width="40" height="36" /><Eu /></header>
/** Barra do topo no computador: busca (Ctrl K), notificações e conta. */
export function TopoWeb() {
  const adm = useApp().s.papel === 'admin', [ab, setAb] = useState(false) // a busca responde sobre dinheiro: só o administrador tem
  useEffect(() => {
    if (!adm) return
    const t = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) setAb(true) } }
    addEventListener('keydown', t); return () => removeEventListener('keydown', t)
  }, [adm])
  useEffect(() => { if (ab) document.querySelector<HTMLInputElement>('dialog.busca input')?.focus() }, [ab])
  return <header className="topo-web">{adm && <button type="button" className="busca-web" onClick={() => setAb(true)}><Icone n="lupa" />Pergunte: quem está me devendo?<kbd>Ctrl K</kbd></button>}<div className="conta"><Eu /></div>{ab && <Perguntar fechar={() => setAb(false)} />}</header>
}
