import { MAQUINAS, nomeMaquina } from './dominio/maquinas'
import type { Maquina } from './dominio/tipos'
import { Palco, Retrato } from './veiculo'

const tipoDe = (tipo?: string) => tipo && MAQUINAS[tipo] ? tipo : 'outra'
/** Desenho grande do cadastro: gira com o dedo, como o do caminhão. */
export const GiraMaquina = ({ tipo }: { tipo: string }) => <Palco v={tipoDe(tipo)} nome={`Desenho: ${nomeMaquina(tipo)}`} />
/** A máquina numa lista: a foto e, menor, a placa ou o número. */
export const Maq = ({ m, classe }: { m?: Pick<Maquina, 'tipo' | 'identificacao'>; classe?: string }) => <span className={'veiculo ' + (classe ?? '')}><Retrato v={tipoDe(m?.tipo)} />{m?.identificacao && <b className="chapa">{m.identificacao}</b>}</span>
export const rotuloMaq = (m?: Maquina) => m ? [nomeMaquina(m.tipo), m.modelo, m.identificacao].filter(Boolean).join(', ') : 'Máquina'
