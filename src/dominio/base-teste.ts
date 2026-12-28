import { vazio } from '../dados/api'
import type { Dados } from './tipos'
/** Dados mínimos para os testes: três caminhões e dois motoristas. */
export const demoDados = (): Dados => ({ ...structuredClone(vazio()), caminhoes: ['c1', 'c2', 'c3'].map(id => ({ id, placa: id, modelo: id, eixos: 3, km_atual: 0, consumo_kml: 3, ativo: true })), motoristas: ['m1', 'm2'].map(id => ({ id, nome: id, ativo: true })) }) as unknown as Dados
