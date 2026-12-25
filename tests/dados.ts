import { vazio } from '../src/dados/api'
import type { Caminhao, Cliente, Dados, Frete, Lancamento, Viagem } from '../src/dominio/tipos'

/** Peças prontas para os testes das regras. */
const H = '2026-12-26'
export const cam = (o: Partial<Caminhao> = {}): Caminhao => ({ id: 'c1', placa: 'ABC1D23', modelo: 'X', ano: null, eixos: 3, km_atual: 100000, consumo_kml: 2.5, altura_m: null, largura_m: null, comprimento_m: null, peso_kg: null, ativo: true, ...o })
export const via = (o: Partial<Viagem> = {}): Viagem => ({ id: 'v1', numero: 1, caminhao_id: 'c1', motorista_id: 'm1', origem: 'Curitiba, PR', destino: 'Santos, SP', carga: null, status: 'concluida', data_saida: '2026-12-01', data_chegada: '2026-12-02', dias_previstos: 2, km_previsto: 400, km_vazio: 400, pedagio_previsto: 0, km_inicial: 1000, km_final: 1800, ...o })
export const fre = (o: Partial<Frete> = {}): Frete => ({ id: 'f1', viagem_id: 'v1', trecho: null, peso_t: null, valor_t: null, valor: 5000, vale_pedagio: 0, forma_pagamento: null, recebido_por: 'empresa', visivel_motorista: false, ordem: 0, cliente_id: 'k1', vencimento: null, recebido: 0, recebido_em: null, ...o })
export const lan = (o: Partial<Lancamento> = {}): Lancamento => ({ id: 'l1', caminhao_id: 'c1', motorista_id: 'm1', viagem_id: null, tipo: 'outros', data: H, valor: 100, litros: null, km: null, tanque_cheio: false, descricao: null, comprovante: null, pago_por: 'empresa', vencimento: null, ...o })
export const cli = (o: Partial<Cliente> = {}): Cliente => ({ id: 'k1', nome: 'Metalúrgica Sul', telefone: null, prazo_dias: 20, ativo: true, ...o })
export const base = (o: Partial<Dados> = {}): Dados => ({ ...vazio(), motoristas: [{ id: 'm1', nome: 'Ana Lima', telefone: null, cnh_categoria: 'E', cnh_validade: null, ativo: true }], caminhoes: [cam()], clientes: [cli()], viagens: [via()], fretes: [fre()], ...o })
