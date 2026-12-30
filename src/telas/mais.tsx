import { Link, Navigate } from 'react-router-dom'
import { IconeMenu } from '../icones3d'
import { Icone, useApp } from '../ui'
import { useLargo } from '../web'

type Item = [rota: string, nome: string, icone: string, sobre: string]
const FROTA: Item[] = [['/frota', 'Caminhões', 'viagem', 'Documentos, revisão e custos'], ['/maquinas', 'Máquinas', 'maquina', 'Horímetro e valor por hora'], ['/depositos', 'Depósitos', 'deposito', 'Diesel e Arla em estoque'], ['/oleo', 'Troca de óleo', 'oleo', 'O que passou do prazo'], ['/oficinas', 'Oficinas', 'mecanica', 'Quem consertou o quê'], ['/postos', 'Postos', 'combustivel', 'Onde o diesel sai mais barato']]
const DINHEIRO: Item[] = [['/gastos', 'Gastos', 'servico', 'Lançar, corrigir e anexar notas'], ['/multas', 'Multas', 'triagem', 'Prazos, motorista e cobrança']]
const PESSOAS: Item[] = [['/motoristas', 'Equipe', 'volante', 'Motoristas, operadores e acessos'], ['/clientes', 'Clientes', 'clientes', 'Contatos e histórico']]
const APP: Item[] = [['/ajustes', 'Ajustes', 'ajustes', 'Painel, regras do cálculo e acessos'], ['/auditoria', 'Auditoria', 'escudo', 'Quem mudou o quê']]
/** Telas abertas pela aba Mais: a barra inferior continua marcando Mais nelas. */
export const ROTAS_MAIS = [...DINHEIRO, ...FROTA, ...PESSOAS, ...APP].map(x => x[0]).join(' ')

/** No celular, o índice do que não cabe na barra inferior. No computador, o menu lateral já mostra tudo. */
export function Mais() {
  const adm = useApp().s.papel === 'admin', largo = useLargo()
  if (largo) return <Navigate to="/frota" replace />
  const grupo = (t: string, xs: Item[]) => <section className="papel indice" key={t}><h2>{t}</h2>{xs.map(([p, n, ic, x]) => <Link key={p} to={p} className="fila"><IconeMenu n={ic} /><div><h3>{n}</h3><p className="suave p">{x}</p></div><Icone n="avancar" /></Link>)}</section>
  // O atendimento já tem Clientes na barra, e não tem Ajustes nem Auditoria
  return <><h1>Mais</h1>{adm && grupo('Dinheiro', DINHEIRO)}{grupo('Frota', FROTA)}{grupo('Pessoas', adm ? PESSOAS : PESSOAS.slice(0, 1))}{adm && grupo('App', APP)}</>
}
/** No alto de cada tela aberta pelo índice. */
export const VoltaMais = () => useLargo() ? null : <Link to="/mais" className="voltar"><Icone n="voltar" />Mais</Link>
