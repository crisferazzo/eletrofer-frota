// Gerado por "npm run funcao" a partir de servidor/ e src/dominio/. Não edite aqui.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
// src/dominio/deposito.ts
const PRODUTO = {
	s10: "S10",
	s500: "S500"
};
const nomeDeposito = (x) => x ? `${x.nome} (${PRODUTO[x.produto]})` : "Depósito";
const DIA$2 = 864e5, uma = (n) => Math.round(n * 10) / 10, cent = (n) => Math.round(n * 100) / 100;
const diaDe = (em) => new Date(em).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
/** Os movimentos que contam para o saldo, do mais antigo ao mais novo. */
const movimentosDe = (d, x) => d.movimentos.filter((m) => m.deposito_id === x.id && (!x.saldo_em || Date.parse(m.em) > Date.parse(x.saldo_em))).sort((a, b) => Date.parse(a.em) - Date.parse(b.em) || Number(a.bomba ?? 0) - Number(b.bomba ?? 0));
const sinal = (m) => m.tipo === "saida" ? -Number(m.litros) : Number(m.litros);
/** Nulo enquanto ninguém informou quanto havia no tanque. */
const saldoDe = (d, x) => x.saldo_inicial == null ? null : uma(movimentosDe(d, x).reduce((s, m) => s + sinal(m), Number(x.saldo_inicial)));
/** Confere cada saída: o número da bomba precisa subir exatamente os litros anotados. A comparação é com a leitura anterior. */
function leituras(d, x) {
	let antes = x.bomba_inicial == null ? null : Number(x.bomba_inicial);
	const r = [];
	for (const m of movimentosDe(d, x)) {
		if (m.tipo !== "saida" || m.bomba == null) continue;
		const lido = Number(m.bomba);
		if (antes != null) {
			const esperado = uma(antes + Number(m.litros));
			r.push({
				m,
				antes,
				esperado,
				falta: uma(lido - esperado)
			});
		}
		antes = lido;
	}
	return r;
}
/** baixo: chegou ao mínimo. comprar: chegou ou chega em até 5 dias, no ritmo dos últimos 30. */
function situacaoDeposito(d, x, agora = Date.now()) {
	const saldo = saldoDe(d, x), ms = movimentosDe(d, x), saidas = ms.filter((m) => m.tipo === "saida" && Date.parse(m.em) > agora - 30 * DIA$2);
	const desde = Math.max(agora - 30 * DIA$2, Math.min(...[x.saldo_em, ms[0]?.em].filter((y) => !!y).map((y) => Date.parse(y)), agora)), mediaDia = saidas.reduce((s, m) => s + Number(m.litros), 0) / Math.max(7, (agora - desde) / DIA$2);
	const minimo = Number(x.minimo_litros), dias = saldo == null || !mediaDia ? null : Math.max(0, Math.floor((saldo - minimo) / mediaDia)), baixo = saldo != null && saldo <= minimo;
	return {
		saldo,
		mediaDia,
		dias,
		baixo,
		comprar: baixo || dias != null && dias <= 5,
		cabe: x.capacidade && saldo != null ? Math.max(0, uma(Number(x.capacidade) - Math.max(0, saldo))) : null,
		semRegistro: uma(leituras(d, x).reduce((s, l) => s + (l.falta > 2 ? l.falta : 0), 0))
	};
}
/** Quanto custa o litro que está no tanque depois de cada entrada: média do que havia com o que chegou. Entrada ainda sem valor não muda a média. */
function custoLitro(d, x) {
	const compra = new Map(d.compras.map((c) => [c.movimento_id, Number(c.valor)])), pontos = [];
	let litros = Number(x.saldo_inicial ?? 0), custo = null;
	for (const m of movimentosDe(d, x)) {
		const v = m.tipo === "entrada" ? compra.get(m.id) : void 0, n = Number(m.litros);
		if (v) {
			const base = Math.max(0, litros);
			custo = custo == null ? v / n : (base * custo + v) / (base + n);
			pontos.push([Date.parse(m.em), custo]);
		}
		litros += sinal(m);
	}
	const padrao = pontos[0]?.[1] ?? Number(d.parametros.preco_diesel);
	return (em) => pontos.findLast((p) => p[0] <= Date.parse(em))?.[1] ?? padrao;
}
/**
* Põe os abastecimentos do depósito junto dos outros gastos, para a média de consumo, o tanque e o custo da viagem e da obra ficarem certos.
* São só para conta e leitura: na tabela de gastos eles não existem. semValor: quem abastece não vê preço.
*/
function comDeposito(d, semValor = false) {
	if (!d.movimentos.length) return d;
	const preco = new Map(d.depositos.map((x) => [x.id, semValor ? () => 0 : custoLitro(d, x)])), nome = new Map(d.depositos.map((x) => [x.id, nomeDeposito(x)])), ls = [], gs = [];
	for (const m of d.movimentos) {
		if (m.tipo !== "saida") continue;
		const base = {
			id: "dep:" + m.id,
			motorista_id: m.motorista_id,
			tipo: "combustivel",
			data: diaDe(m.em),
			valor: cent(Number(m.litros) * (preco.get(m.deposito_id)?.(m.em) ?? 0)),
			litros: Number(m.litros),
			descricao: nome.get(m.deposito_id) ?? "Depósito da empresa",
			comprovante: m.foto,
			pago_por: "empresa",
			criado_em: m.criado_em ?? m.em,
			deposito_id: m.deposito_id,
			pendente: m.pendente
		};
		if (m.caminhao_id) ls.push({
			...base,
			caminhao_id: m.caminhao_id,
			viagem_id: m.viagem_id ?? null,
			km: m.km,
			tanque_cheio: m.tanque_cheio,
			vencimento: null,
			conferido: true
		});
		else if (m.obra_maquina_id) gs.push({
			...base,
			obra_maquina_id: m.obra_maquina_id,
			horimetro: m.horimetro
		});
	}
	const novo = (a, b) => b.data.localeCompare(a.data);
	return {
		...d,
		lancamentos: [...d.lancamentos, ...ls].sort(novo),
		obraGastos: [...d.obraGastos, ...gs].sort(novo)
	};
}
/** Uma compra de diesel no formato dos outros gastos. */
const compraComoGasto = (d, c) => {
	const m = d.movimentos.find((x) => x.id === c.movimento_id), x = d.depositos.find((y) => y.id === m?.deposito_id);
	return !m ? [] : [{
		id: "compra:" + c.movimento_id,
		caminhao_id: "",
		motorista_id: null,
		viagem_id: null,
		tipo: "combustivel",
		data: diaDe(m.em),
		valor: Number(c.valor),
		litros: Number(m.litros),
		km: null,
		tanque_cheio: false,
		descricao: `Diesel do ${nomeDeposito(x)}${m.fornecedor ? `, ${m.fornecedor}` : ""}`,
		comprovante: null,
		pago_por: "empresa",
		vencimento: c.vencimento,
		pago_em: c.pago_em,
		forma: c.forma,
		dados_pagamento: c.dados_pagamento,
		deposito_id: m.deposito_id
	}];
};
/** Compra de diesel a prazo, no formato das outras contas. O custo dela já aparece em cada abastecimento: aqui é só o que falta pagar. */
const comprasAPagar = (d, pagas = false) => d.compras.filter((c) => c.vencimento && !!c.pago_em === pagas).flatMap((c) => compraComoGasto(d, c));
// src/dominio/rota.ts
function decodifica(s) {
	const r = [];
	let i = 0, a = 0, b = 0;
	const um = () => {
		let v = 0, d = 0, c;
		do {
			c = s.charCodeAt(i++) - 63;
			v |= (c & 31) << d;
			d += 5;
		} while (c >= 32 && i < s.length);
		return v & 1 ? ~(v >> 1) : v >> 1;
	};
	while (i < s.length) {
		a += um();
		b += um();
		r.push([a / 1e5, b / 1e5]);
	}
	return r;
}
const RAD = Math.PI / 180;
function distKm(a, b) {
	const x = Math.sin((b[0] - a[0]) * RAD / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin((b[1] - a[1]) * RAD / 2) ** 2;
	return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}
/** Ponto mais próximo em um pedaço da rota, em plano: entre dois pontos vizinhos a curva da Terra não pesa. */
function noTrecho(p, a, b) {
	const k = Math.cos(p[0] * RAD), bx = (b[1] - a[1]) * k, by = b[0] - a[0], px = (p[1] - a[1]) * k, py = p[0] - a[0], q = bx * bx + by * by;
	const t = q ? Math.max(0, Math.min(1, (px * bx + py * by) / q)) : 0;
	return {
		t,
		km: Math.hypot(px - t * bx, py - t * by) * 111.195
	};
}
/** Onde este ponto cai na rota, quanto falta e a que distância dela ele está. */
function onde(ps, p) {
	let indice = 0, fora = 1e400, t = 0, falta = 0, total = 0;
	for (let i = 0; i < ps.length - 1; i++) {
		const x = noTrecho(p, ps[i], ps[i + 1]);
		if (x.km < fora) {
			fora = x.km;
			indice = i;
			t = x.t;
		}
	}
	for (let i = 0; i < ps.length - 1; i++) {
		const km = distKm(ps[i], ps[i + 1]);
		total += km;
		if (i > indice) falta += km;
		else if (i === indice) falta += km * (1 - t);
	}
	return {
		indice,
		foraKm: fora,
		faltaKm: falta,
		feito: total ? 1 - falta / total : 0
	};
}
// src/dominio/analise.ts
const maisDias = (s, n) => {
	const d = /* @__PURE__ */ new Date(s + "T12:00:00Z");
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
};
// src/dominio/feriados.ts
/** Domingo de Páscoa (Meeus). Carnaval, Sexta-feira Santa e Corpus Christi são contados a partir dele. */
function pascoa(ano) {
	const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
	return `${ano}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String(n % 31 + 1).padStart(2, "0")}`;
}
const FIXOS = [
	["01-01", "Confraternização Universal"],
	["04-21", "Tiradentes"],
	["05-01", "Dia do Trabalho"],
	["09-07", "Independência"],
	["10-12", "Nossa Senhora Aparecida"],
	["11-02", "Finados"],
	["11-15", "Proclamação da República"],
	["11-20", "Consciência Negra"],
	["12-25", "Natal"]
];
/** Feriados nacionais e os dias em que os bancos não abrem no país todo (Carnaval e Corpus Christi). */
function nacionais(ano) {
	const p = pascoa(ano), m = (n, nome) => ({
		data: maisDias(p, n),
		nome
	});
	return [
		...FIXOS.map(([d, nome]) => ({
			data: `${ano}-${d}`,
			nome
		})),
		m(-48, "Carnaval"),
		m(-47, "Carnaval"),
		m(-2, "Sexta-feira Santa"),
		m(60, "Corpus Christi")
	].sort((a, b) => a.data.localeCompare(b.data));
}
/** Por que o dia não é útil: o nome do feriado, "sábado" ou "domingo". Nulo em dia útil. */
function fechado(data, fs) {
	return (fs.find((x) => x.data === data || x.anual && x.data.slice(5) === data.slice(5)) ?? nacionais(Number(data.slice(0, 4))).find((x) => x.data === data))?.nome ?? {
		0: "domingo",
		6: "sábado"
	}[(/* @__PURE__ */ new Date(data + "T12:00:00Z")).getUTCDay()] ?? null;
}
/** Os dias não úteis logo depois desta data, até a véspera do próximo dia útil. */
function folgas(hoje, fs) {
	const r = [];
	for (let x = maisDias(hoje, 1), m = fechado(x, fs); m && r.length < 30; x = maisDias(x, 1), m = fechado(x, fs)) r.push({
		data: x,
		motivo: m
	});
	return r;
}
// src/dominio/tipos.ts
/** Como um gasto é pago. Diferente da forma de receber frete: aqui há boleto, cartão e tag, e não há carta-frete. */
const FORMAS_GASTO = [
	["boleto", "Boleto"],
	["pix", "PIX"],
	["cheque", "Cheque"],
	["transferencia", "Transferência"],
	["dinheiro", "Dinheiro"],
	["cartao", "Cartão"],
	["tag", "Tag de pedágio"]
];
const DOCUMENTOS = [
	["licenciamento", "Licenciamento"],
	["seguro", "Seguro"],
	["ipva", "IPVA"],
	["tacografo", "Tacógrafo"]
];
const FORMAS = [
	["cheque", "Cheque"],
	["pix", "Pix"],
	["dinheiro", "Dinheiro"],
	["carta_frete", "Carta-frete"]
];
// src/dominio/gastos.ts
/** Todo gasto que se lança, na ordem em que aparece. Os seis últimos antes de "outros" são despesas da viagem, como o pedágio. */
const TIPOS = [
	["combustivel", "Abastecimento"],
	["pedagio", "Pedágio"],
	["mecanica", "Mecânica"],
	["pneus", "Pneus"],
	["arla", "ARLA 32"],
	["alimentacao", "Alimentação"],
	["estacionamento", "Estacionamento"],
	["descarga", "Descarga"],
	["triagem", "Triagem"],
	["limpeza", "Limpeza"],
	["outros", "Outro gasto"]
];
/** Só o escritório lança. Seguro e IPVA já pesam nas viagens pelo valor anual do cadastro: não entram de novo no custo. */
const TIPOS_ESCRITORIO = [
	["seguro", "Seguro"],
	["ipva", "IPVA e licenciamento"],
	["multa", "Multa"]
];
const TODOS_TIPOS = [
	...TIPOS.slice(0, -1),
	...TIPOS_ESCRITORIO,
	...TIPOS.slice(-1)
];
const nomeTipo = (t) => TODOS_TIPOS.find((x) => x[0] === t)?.[1] ?? "Gasto";
/** Entram na conta da viagem pelo valor lançado, no grupo "Pedágio e despesas". */
const DESPESAS = [
	"arla",
	"alimentacao",
	"estacionamento",
	"descarga",
	"triagem",
	"limpeza",
	"multa",
	"outros"
];
const nomeFormaGasto = (f) => FORMAS_GASTO.find((x) => x[0] === f)?.[1];
// src/dominio/maquinas.ts
const MAQUINAS = {
	retroescavadeira: { nome: "Retroescavadeira" },
	escavadeira: { nome: "Escavadeira hidráulica" },
	miniescavadeira: { nome: "Miniescavadeira" },
	escavadeira_pneus: { nome: "Escavadeira de pneus" },
	trator_esteira: { nome: "Trator de esteira" },
	minicarregadeira: { nome: "Minicarregadeira (Bobcat)" },
	pa_carregadeira: { nome: "Pá carregadeira" },
	motoniveladora: { nome: "Motoniveladora (patrol)" },
	rolo_liso: { nome: "Rolo compactador liso" },
	rolo_pe_carneiro: { nome: "Rolo pé de carneiro" },
	rolo_pneus: { nome: "Rolo de pneus" },
	scraper: { nome: "Motoscraper" },
	valetadeira: { nome: "Valetadeira" },
	trator_agricola: { nome: "Trator agrícola" },
	manipulador: { nome: "Manipulador telescópico" },
	empilhadeira: { nome: "Empilhadeira" },
	guindaste: { nome: "Guindaste" },
	plataforma: { nome: "Plataforma elevatória" },
	perfuratriz: { nome: "Perfuratriz" },
	bate_estaca: { nome: "Bate-estaca" },
	rompedor: { nome: "Escavadeira com rompedor" },
	fresadora: { nome: "Fresadora de asfalto" },
	vibroacabadora: { nome: "Vibroacabadora de asfalto" },
	recicladora: { nome: "Recicladora de solo" },
	usina_britagem: { nome: "Britador móvel" },
	compressor: { nome: "Compressor de ar" },
	gerador: { nome: "Gerador" },
	forrageira: { nome: "Forrageira (silagem)" },
	colheitadeira: { nome: "Colheitadeira" },
	caminhao_munck: { nome: "Caminhão munck" },
	caminhao_prancha: { nome: "Caminhão prancha" },
	caminhao_cacamba: { nome: "Caminhão caçamba" },
	caminhao_tanque: { nome: "Caminhão tanque" },
	outra: { nome: "Outra máquina" }
};
const nomeMaquina = (tipo) => MAQUINAS[tipo ?? ""]?.nome ?? "Máquina";
// src/dominio/pagar.ts
/** A máquina do gasto: direto nela ou pela obra. */
const maquinaDo = (d, g) => d.maquinas.find((m) => m.id === (g.maquina_id ?? d.obraItens.find((i) => i.id === g.obra_maquina_id)?.maquina_id));
/** Gasto de máquina no formato dos outros, para as telas de gasto e de contas. */
const comoGasto = (d, g) => ({
	id: "obra:" + g.id,
	caminhao_id: "",
	maquina_id: maquinaDo(d, g)?.id ?? null,
	motorista_id: g.motorista_id,
	viagem_id: null,
	tipo: g.tipo,
	data: g.data,
	valor: Number(g.valor),
	litros: g.litros,
	km: null,
	tanque_cheio: false,
	descricao: g.descricao,
	comprovante: g.comprovante,
	pago_por: g.pago_por,
	vencimento: g.vencimento ?? null,
	pago_em: g.pago_em,
	forma: g.forma,
	dados_pagamento: g.dados_pagamento,
	criado_em: g.criado_em,
	oleos: g.oleos,
	pendente: g.pendente,
	...g.deposito_id && { deposito_id: g.deposito_id }
});
const maquinasAPagar = (d, pagas = false) => d.obraGastos.filter((g) => g.vencimento && g.pago_por === "empresa" && !!g.pago_em === pagas).map((g) => comoGasto(d, g));
const SEM_VEICULO = "Sem caminhão ou máquina";
/** O escritório lançou sem saber de quem é: fica fora do custo de cada caminhão e máquina até alguém ligar. */
const semVeiculo = (l) => l.caminhao_id === null;
/** Placa, máquina ou depósito: de quem é a conta. */
function deQuem(d, l) {
	if (l.caminhao_id === null) return SEM_VEICULO;
	const m = d.maquinas.find((x) => x.id === l.maquina_id);
	return d.caminhoes.find((c) => c.id === l.caminhao_id)?.placa ?? (m ? `${nomeMaquina(m.tipo)} ${m.identificacao ?? m.modelo}` : l.deposito_id ? "Depósito" : "Máquina");
}
/** A conta pelo id, paga ou não: 'compra:…' é diesel do depósito, 'obra:…' é gasto de máquina. */
const contaDe = (d, id) => id.startsWith("compra:") ? d.compras.filter((c) => "compra:" + c.movimento_id === id).flatMap((c) => compraComoGasto(d, c))[0] : id.startsWith("obra:") ? d.obraGastos.filter((g) => "obra:" + g.id === id).map((g) => comoGasto(d, g))[0] : d.lancamentos.find((l) => l.id === id);
/** Tudo que vence de uma data a outra. Sem "de", entram também as contas atrasadas. */
function vencendo(d, hoje, de, ate) {
	const cs = aPagar(d).filter((l) => (!de || l.vencimento >= de) && l.vencimento <= ate).map((l) => ({
		id: l.id,
		data: l.vencimento,
		valor: Number(l.valor),
		nome: l.descricao || nomeTipo(l.tipo),
		sub: l.id.startsWith("compra:") ? "Compra de diesel" : `${nomeTipo(l.tipo)}, ${semVeiculo(l) ? SEM_VEICULO.toLowerCase() : deQuem(d, l)}`,
		forma: l.forma ?? null,
		dados: l.dados_pagamento ?? null,
		l,
		solto: semVeiculo(l)
	}));
	const inicio = !de || de < hoje ? hoje : de, ps = d.financiamentos.flatMap((f) => {
		const s = situacao(f, maisDias(inicio, -1)), r = [];
		for (let i = 0; i < s.restantes && s.proximo && somaMeses(s.proximo, i) <= ate; i++) r.push({
			id: `parcela:${f.caminhao_id}:${s.pagas + i}`,
			data: somaMeses(s.proximo, i),
			valor: arredonda(s.parcela),
			nome: `Parcela ${s.pagas + i + 1} de ${s.total}`,
			sub: `Financiamento, ${deQuem(d, f)}`,
			forma: "parcela",
			dados: null
		});
		return r;
	});
	return [...cs, ...ps].sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor);
}
const nomeFormaPagar = (f) => f === "parcela" ? "Financiamento" : FORMAS_GASTO.find((x) => x[0] === f)?.[1] ?? "Sem forma";
const total = (xs) => arredonda(xs.reduce((s, x) => s + x.valor, 0));
/** Total de cada forma, da maior para a menor. O que está sem forma vai no fim: falta completar. */
function porForma(xs) {
	const m = /* @__PURE__ */ new Map();
	for (const x of xs) m.set(x.forma, [...m.get(x.forma) ?? [], x]);
	return [...m].map(([forma, itens]) => ({
		forma,
		nome: nomeFormaPagar(forma),
		itens,
		n: itens.length,
		total: total(itens)
	})).sort((a, b) => +!a.forma - +!b.forma || b.total - a.total);
}
function pagarHoje(d, hoje) {
	const fs = folgas(hoje, d.feriados ?? []), ate = fs.at(-1)?.data ?? hoje, itens = vencendo(d, hoje, null, ate);
	return {
		ate,
		folgas: fs,
		itens,
		atrasadas: itens.filter((x) => x.data < hoje),
		deHoje: itens.filter((x) => x.data === hoje),
		nasFolgas: itens.filter((x) => x.data > hoje),
		total: total(itens)
	};
}
// src/dominio/custos.ts
const semCustoCaminhao = (id = "") => ({
	caminhao_id: id,
	ipva_anual: 0,
	seguro_anual: 0,
	outros_anual: 0,
	pneus_valor_jogo: 0,
	pneus_vida_km: 1e5,
	manutencao_km: 0
});
const semCustoMotorista = (id = "") => ({
	motorista_id: id,
	salario_mensal: 0,
	encargos_pct: 0,
	comissao_pct: 0,
	diaria: 0,
	regime: "clt"
});
/** Quanto o motorista custa por mês, sem diárias nem comissão. */
const mensalDe = (m) => m.salario_mensal * (1 + (m.regime === "pj" ? 0 : m.encargos_pct) / 100);
const provisaoKm = (c) => c.pneus_valor_jogo / c.pneus_vida_km + c.manutencao_km;
/**
* Custo completo de um frete.
* - Combustível: km / consumo x preço. Não usa os abastecimentos da viagem: o tanque não começa nem termina com ela.
* - Pneus e mecânica: provisão por km. A nota da oficina não entra aqui (contaria duas vezes); ela aparece em previsto x realizado.
* - Fixos, salário e financiamento: valor anual dividido pelos dias de operação do ano.
*/
function calcular(e) {
	const km = e.km + e.kmVazio;
	const p = e.parametros;
	const c = e.caminhao, m = e.motorista;
	const comissao = m.comissao_pct / 100;
	const grupos = {
		combustivel: km / e.consumo * e.precoDiesel,
		pedagio: e.pedagioDespesas,
		motorista: (mensalDe(m) * 12 / p.dias_operacao_ano + m.diaria) * e.dias,
		manutencao: km * provisaoKm(c),
		fixos: (c.ipva_anual + c.seguro_anual + c.outros_anual) / p.dias_operacao_ano * e.dias,
		financiamento: e.parcelaMes * 12 / p.dias_operacao_ano * e.dias
	};
	const base = Object.values(grupos).reduce((a, b) => a + b, 0);
	grupos.motorista += (e.frete ?? 0) * comissao;
	const total = base + (e.frete ?? 0) * comissao;
	const alvo = p.margem_alvo_pct / 100;
	const lucro = (e.frete ?? 0) - total;
	const margem = e.frete ? lucro / e.frete : 0;
	const veredito = e.frete == null ? null : lucro < 0 ? "prejuizo" : margem < alvo ? "limite" : "compensou";
	return {
		grupos,
		km,
		total,
		custoKm: km ? total / km : 0,
		frete: e.frete,
		lucro,
		margem,
		veredito,
		freteMinimo: base / (1 - comissao),
		freteAlvo: base / Math.max(.01, 1 - comissao - alvo)
	};
}
const mesDe = (s) => {
	const [a, m] = s.split("-").map(Number);
	return a * 12 + m - 1;
};
/** Soma meses mantendo o dia; 31 vira o último dia dos meses curtos. */
function somaMeses(s, n) {
	const alvo = mesDe(s) + n, a = Math.floor(alvo / 12), m = alvo % 12;
	const dia = Math.min(Number(s.slice(8)), new Date(Date.UTC(a, m + 1, 0)).getUTCDate());
	return `${a}-${String(m + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}
const valorParcela = (f) => f.valor_total / (f.parcelas_pagas + f.parcelas_restantes);
/** Posição do financiamento em uma data, contando cada parcela como paga no vencimento. */
function situacao(f, em) {
	let n = Math.max(0, mesDe(em) - mesDe(f.proximo_vencimento));
	if (somaMeses(f.proximo_vencimento, n) <= em) n++;
	n = Math.min(n, f.parcelas_restantes);
	const pagas = f.parcelas_pagas + n, restantes = f.parcelas_restantes - n, parcela = valorParcela(f);
	return {
		parcela,
		pagas,
		restantes,
		total: pagas + restantes,
		saldo: restantes * parcela,
		proximo: restantes ? somaMeses(f.proximo_vencimento, n) : null
	};
}
/** Parcela que pesa sobre uma viagem: vale do mês da primeira ao mês da última parcela. */
function parcelaNoMes(f, data) {
	if (!f) return 0;
	const k = mesDe(data) - mesDe(f.proximo_vencimento);
	return k >= -f.parcelas_pagas && k < f.parcelas_restantes ? valorParcela(f) : 0;
}
/** Consumo real entre o primeiro e o último tanque cheio; null se não houver dois registros confiáveis. */
function consumoReal(ls) {
	const a = ls.filter((l) => l.tipo === "combustivel" && l.km != null && l.litros).sort((x, y) => x.km - y.km);
	const i = a.findIndex((l) => l.tanque_cheio);
	const f = a.findLastIndex((l) => l.tanque_cheio);
	if (i < 0 || f <= i) return null;
	const litros = a.slice(i + 1, f + 1).reduce((s, l) => s + l.litros, 0);
	const r = (a[f].km - a[i].km) / litros;
	return r >= .8 && r <= 15 ? r : null;
}
/** Preço médio pago nos últimos 5 abastecimentos do caminhão até a data. */
function precoDiesel(ls, padrao, ate = "9999") {
	const a = ls.filter((l) => l.tipo === "combustivel" && l.litros && l.valor > 0 && l.data <= ate).sort((x, y) => y.data.localeCompare(x.data)).slice(0, 5);
	const lit = a.reduce((s, l) => s + l.litros, 0);
	return lit ? a.reduce((s, l) => s + l.valor, 0) / lit : padrao;
}
const diasEntre = (a, b) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1);
const consumoDe = (c, ls) => consumoReal(ls) ?? c.consumo_kml;
const some = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const fretesDe = (d, viagem) => d.fretes.filter((f) => f.viagem_id === viagem);
const arredonda = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Cada frete pode ter a sua comissão; sem ela, vale a do cadastro. pct: a média, pelo peso de cada frete. */
function comissaoDe(fs, padrao) {
	const frete = some(fs, (f) => f.valor), valor = some(fs, (f) => f.valor * (f.comissao_pct ?? padrao)) / 100;
	return {
		valor,
		pct: frete ? valor / frete * 100 : padrao
	};
}
function analisarViagem(v, d) {
	const doCam = d.lancamentos.filter((l) => l.caminhao_id === v.caminhao_id);
	const cam = d.caminhoes.find((c) => c.id === v.caminhao_id);
	const daViagem = doCam.filter((l) => l.viagem_id === v.id);
	const soma = (t) => daViagem.filter((l) => l.tipo === t).reduce((s, l) => s + l.valor, 0);
	const pedagioReal = soma("pedagio");
	const fretes = fretesDe(d, v.id), fim = v.status === "concluida", cm = d.motoristaCustos.find((m) => m.motorista_id === v.motorista_id) ?? semCustoMotorista();
	const dias = fim && v.data_chegada ? diasEntre(v.data_saida, v.data_chegada) : v.dias_previstos;
	const pedagioEstimado = fim ? pedagioReal === 0 && v.pedagio_previsto > 0 : pedagioReal < v.pedagio_previsto;
	const pedagio = pedagioEstimado ? v.pedagio_previsto : pedagioReal;
	const rodado = fim && v.km_final != null && v.km_inicial != null ? v.km_final - v.km_inicial : null;
	return {
		viagem: v,
		pedagioEstimado,
		dias,
		...calcular({
			km: rodado ?? v.km_previsto,
			kmVazio: rodado == null ? v.km_vazio : 0,
			dias,
			pedagioDespesas: Math.max(0, pedagio - some(fretes, (f) => f.vale_pedagio)) + some(DESPESAS, soma),
			frete: fretes.length ? some(fretes, (f) => f.valor) : null,
			consumo: consumoDe(cam, doCam),
			precoDiesel: precoDiesel(doCam, d.parametros.preco_diesel, v.data_chegada ?? void 0),
			caminhao: d.caminhaoCustos.find((c) => c.caminhao_id === cam.id) ?? semCustoCaminhao(),
			motorista: {
				...cm,
				comissao_pct: comissaoDe(fretes, cm.comissao_pct).pct
			},
			parametros: d.parametros,
			parcelaMes: parcelaNoMes(d.financiamentos.find((f) => f.caminhao_id === cam.id), v.data_saida)
		})
	};
}
/** Contas a prazo em aberto, da que venceu há mais tempo para a mais distante: gastos dos caminhões e das máquinas e diesel comprado para os depósitos. */
const aPagar = (d) => [
	...d.lancamentos.filter((l) => l.vencimento && l.pago_por === "empresa" && !l.pago_em),
	...maquinasAPagar(d),
	...comprasAPagar(d)
].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
/** Km por litro do último tanque: entre este abastecimento completo e o completo anterior. */
function ultimoTanque(l, d) {
	if (l.tipo !== "combustivel" || !l.tanque_cheio || l.km == null) return null;
	const ls = d.lancamentos.filter((x) => x.caminhao_id === l.caminhao_id && x.tipo === "combustivel" && x.km != null && x.km <= l.km);
	const antes = ls.filter((x) => x.tanque_cheio && x.km < l.km).sort((a, b) => b.km - a.km)[0];
	return antes ? consumoReal(ls.filter((x) => x.km >= antes.km)) : null;
}
// src/dominio/oficina.ts
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/**
* Mesmo serviço, mesmo caminhão, dentro do prazo do serviço: conta como retorno para quem fez o ANTERIOR.
* No mesmo dia não conta: costuma ser a mesma visita em duas notas (peça e mão de obra).
*/
function retornos(d) {
	const prazo = new Map(d.servicos.map((s) => [s.id, s.retorno_dias])), ultimo = /* @__PURE__ */ new Map(), r = [];
	for (const f of [...d.oficina].sort((a, b) => a.data.localeCompare(b.data))) {
		const k = f.caminhao_id + f.servico_id, a = ultimo.get(k), p = prazo.get(f.servico_id), n = a ? dias(a.data, f.data) : 0;
		if (a && p && n > 0 && n <= p) r.push({
			de: a,
			para: f,
			dias: n,
			km: a.km != null && f.km != null && f.km > a.km ? f.km - a.km : null
		});
		ultimo.set(k, f);
	}
	return r;
}
// src/dominio/dinheiro.ts
const diasAte = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5);
const fim = (v) => v.data_chegada ?? maisDias(v.data_saida, v.dias_previstos - 1);
/** Data combinada ou, sem ela, a chegada mais o prazo do cliente. */
const venceFrete = (f, v, c) => f.vencimento ?? maisDias(fim(v), c?.prazo_dias ?? 0);
/** O que a empresa ainda tem para receber. Frete que o motorista recebe em mãos entra no acerto dele, não aqui. */
function aReceber(d, hoje) {
	const vs = new Map(d.viagens.map((v) => [v.id, v])), cs = new Map(d.clientes.map((c) => [c.id, c]));
	return d.fretes.flatMap((f) => {
		const v = vs.get(f.viagem_id), aberto = arredonda(f.valor - (f.recebido ?? 0));
		if (!v || v.status === "cancelada" || f.recebido_por !== "empresa" || aberto < .01) return [];
		const cliente = cs.get(f.cliente_id ?? "") ?? null, vence = venceFrete(f, v, cliente);
		return [{
			f,
			v,
			cliente,
			aberto,
			vence,
			situacao: v.status === "concluida" || !!f.vencimento ? vence < hoje ? "atrasado" : "avencer" : "rodando"
		}];
	}).sort((a, b) => a.vence.localeCompare(b.vence));
}
const nu = (n, c = 0) => n.toLocaleString("pt-BR", {
	minimumFractionDigits: c,
	maximumFractionDigits: c
});
/** O que parece erro de digitação ou nota repetida. Vazio se está normal ou se o administrador já conferiu. */
function estranhos(l, d) {
	if (l.conferido) return [];
	const r = [], c = d.caminhoes.find((x) => x.id === l.caminhao_id);
	if (l.tipo !== "pedagio" && d.lancamentos.find((x) => x.id !== l.id && x.caminhao_id === l.caminhao_id && x.tipo === l.tipo && Math.abs(x.valor - l.valor) < .005 && x.litros === l.litros && !(x.vencimento && l.vencimento && x.vencimento !== l.vencimento) && Math.abs(diasAte(x.data, l.data)) <= 3)) r.push("Parece repetido: há outro igual, com o mesmo valor e quase a mesma data");
	if (l.tipo === "combustivel" && l.litros && c) {
		if (c.tanque_litros && l.litros > c.tanque_litros * 1.03) r.push(`${nu(l.litros)} litros, e o tanque leva ${nu(c.tanque_litros)}`);
		const normal = precoDiesel(d.lancamentos.filter((x) => x.id !== l.id && x.caminhao_id === l.caminhao_id), d.parametros.preco_diesel), p = l.valor / l.litros;
		if (p < normal * .7 || p > normal * 1.35) r.push(`R$ ${nu(p, 2)} por litro. O normal é R$ ${nu(normal, 2)}`);
		const kml = ultimoTanque(l, d);
		if (kml && kml > c.consumo_kml * 1.5) r.push(`Fez ${nu(kml, 1)} km/l, muito acima do normal. Pode faltar um abastecimento`);
	}
	return r;
}
/** Próxima revisão: a última registrada no cadastro ou lançada pelo motorista, mais o intervalo. */
function revisao(d, c) {
	if (!c.revisao_cada_km) return null;
	const conta = new Set(d.servicos.filter((s) => s.conta_revisao).map((s) => s.id));
	const ultima = Math.max(c.revisao_ultima_km ?? -1, ...d.oficina.filter((o) => o.caminhao_id === c.id && o.km != null && conta.has(o.servico_id)).map((o) => o.km));
	return ultima < 0 ? null : {
		ultima,
		proxima: ultima + c.revisao_cada_km,
		faltam: ultima + c.revisao_cada_km - c.km_atual
	};
}
/** Tudo que vence por data: documentos do caminhão, CNH e exame toxicológico. O mais próximo primeiro. */
function vencimentos(d) {
	return [...d.documentos.filter((x) => d.caminhoes.some((c) => c.id === x.caminhao_id && c.ativo)).map((x) => ({
		k: `${x.tipo}:${x.caminhao_id}`,
		nome: DOCUMENTOS.find((t) => t[0] === x.tipo)[1],
		de: d.caminhoes.find((c) => c.id === x.caminhao_id).placa,
		data: x.validade,
		motorista: null
	})), ...d.motoristas.filter((m) => m.ativo).flatMap((m) => [...m.cnh_validade ? [{
		k: "cnh:" + m.id,
		nome: "CNH",
		de: m.nome,
		data: m.cnh_validade,
		motorista: m.id
	}] : [], ...m.toxicologico_validade ? [{
		k: "tox:" + m.id,
		nome: "Exame toxicológico",
		de: m.nome,
		data: m.toxicologico_validade,
		motorista: m.id
	}] : []])].sort((a, b) => a.data.localeCompare(b.data));
}
/** Reserva que a conta nunca gasta: o consumo muda com carga, serra e vento. */
const RESERVA = .12;
const DIA$1 = 864e5;
/** Diesel no tanque agora: parte do último "completei" (ou do que o motorista informou), desconta o que rodou e soma o que entrou. */
function tanque(d, c, kmAgora = c.km_atual) {
	const cap = c.tanque_litros;
	if (!cap) return null;
	const ls = d.lancamentos.filter((l) => l.caminhao_id === c.id && l.tipo === "combustivel" && l.km != null && l.litros).sort((a, b) => a.km - b.km || +a.tanque_cheio - +b.tanque_cheio);
	const consumo = consumoDe(c, ls), cheio = ls.filter((l) => l.tanque_cheio).at(-1), med = c.medidor_km != null && c.medidor_litros != null && c.medidor_km >= (cheio?.km ?? 0) ? {
		km: c.medidor_km,
		litros: c.medidor_litros,
		em: c.medidor_em ?? ""
	} : null;
	if (!cheio && !med) return null;
	let km = med ? med.km : cheio.km, litros = med ? +med.litros : cap;
	for (const l of ls) if (l.km > km || l.km === km && !l.tanque_cheio && (!med || (l.criado_em ?? "") > med.em)) {
		litros = Math.max(0, litros - (l.km - km) / consumo);
		litros = Math.min(cap, litros + l.litros);
		km = l.km;
	}
	return {
		litros: Math.max(0, litros - Math.max(0, kmAgora - km) / consumo),
		capacidade: cap,
		consumo,
		km: Math.max(km, kmAgora),
		base: med ? "medidor" : "cheio"
	};
}
const precoVale = (p, hoje) => p.preco != null && p.em && (Date.parse(hoje) - Date.parse(p.em)) / DIA$1 <= 45 ? +p.preco : null;
const cache = /* @__PURE__ */ new WeakMap();
const desenho = (r) => {
	let x = cache.get(r);
	if (!x) {
		const ps = decodifica(r.linha);
		cache.set(r, x = {
			ps,
			total: ps.length > 1 ? onde(ps, ps[0]).faltaKm : 0
		});
	}
	return x;
};
/** Postos à frente, da posição atual até o fim: o resto da ida e, se o caminhão volta pela mesma estrada, a volta. */
function paradas(r, postos, hoje, feitoKm, voltando, temVolta) {
	const { ps, total } = desenho(r), lista = [];
	if (ps.length < 2) return {
		lista,
		faltaKm: 0
	};
	const add = (id, nome, ponto, preco, em, raio) => {
		const o = onde(ps, ponto);
		if (o.foraKm > raio) return;
		const no = total - o.faltaKm, x = {
			id,
			nome,
			ponto,
			preco,
			em,
			desvio: o.foraKm
		};
		if (voltando) {
			if (no < feitoKm - .3) lista.push({
				...x,
				km: feitoKm - no,
				volta: true
			});
			return;
		}
		if (no > feitoKm + .3) lista.push({
			...x,
			km: no - feitoKm,
			volta: false
		});
		if (temVolta) lista.push({
			...x,
			km: total - feitoKm + total - no,
			volta: true
		});
	};
	const meus = postos.filter((p) => p.ativo && p.lat != null && p.lon != null);
	for (const p of meus) {
		const v = precoVale(p, hoje);
		add(p.id, p.nome, [+p.lat, +p.lon], v, v == null ? null : p.em, 3);
	}
	for (const [nome, la, lo] of r.postos ?? []) if (!meus.some((p) => distKm([+p.lat, +p.lon], [la, lo]) < .35)) add(null, nome, [la, lo], null, null, 1);
	return {
		lista: lista.sort((a, b) => a.km - b.km),
		faltaKm: voltando ? feitoKm : total - feitoKm + (temVolta ? total : 0)
	};
}
const PERTO = 40;
function planejar(t, lista, faltaKm, media) {
	const autonomia = t.litros * t.consumo, folga = t.capacidade * RESERVA, alcance = Math.max(0, (t.litros - folga) * t.consumo);
	const base = {
		nivel: "ok",
		tanque: t,
		autonomia,
		alcance,
		faltaKm,
		melhor: null,
		por: 0,
		encher: false,
		depois: null,
		economia: 0,
		proximo: lista[0] ?? null,
		ultimo: null,
		lista
	};
	if (alcance >= faltaKm) return base;
	const da = lista.filter((p) => p.km <= alcance), pago = da.filter((p) => p.preco != null);
	base.ultimo = da.at(-1) ?? null;
	if (!da.length) return {
		...base,
		nivel: alcance < PERTO ? "critico" : "planeje",
		melhor: lista[0] ?? null
	};
	if (!pago.length) return {
		...base,
		nivel: base.ultimo.km <= PERTO ? "agora" : "planeje"
	};
	const menor = Math.min(...pago.map((p) => p.preco)), melhor = pago.find((p) => p.preco <= menor + .02);
	const chega = t.litros - melhor.km / t.consumo, cheio = t.capacidade * .97 - chega;
	const depois = lista.filter((p) => p.preco != null && p.preco < melhor.preco - .04 && p.km > alcance && p.km - melhor.km <= (t.capacidade - folga) * t.consumo).sort((a, b) => a.km - b.km)[0] ?? null;
	const por = Math.max(Math.min(cheio, t.capacidade * .15), Math.ceil(Math.min(cheio, depois ? (depois.km - melhor.km) / t.consumo + folga - chega : cheio) / 10) * 10);
	const preciso = Math.min(por, Math.max(0, faltaKm / t.consumo - (t.litros - folga)));
	return {
		...base,
		nivel: melhor.km <= PERTO ? "agora" : "planeje",
		melhor,
		por: Math.round(por / 10) * 10,
		encher: !depois,
		depois,
		economia: Math.max(0, (media - melhor.preco) * preciso)
	};
}
/** Preço médio que a frota vem pagando, para comparar. */
function precoMedio(postos, hoje, padrao) {
	const v = postos.map((p) => precoVale(p, hoje)).filter((x) => x != null);
	return v.length ? v.reduce((a, b) => a + b, 0) / v.length : padrao;
}
/** gps: distância já feita na rota pela posição do celular. Sem ela, usa o último km informado. */
function dieselDaViagem(d, v, hoje, gps) {
	const c = d.caminhoes.find((x) => x.id === v.caminhao_id), r = d.rotas.find((x) => x.viagem_id === v.id);
	if (!c?.tanque_litros) return "tanque";
	const ini = v.km_inicial ?? c.km_atual, total = r ? desenho(r).total : v.km_previsto, temVolta = v.km_vazio >= v.km_previsto * .6;
	const rodou = Math.max(0, Math.max(...d.lancamentos.filter((l) => l.viagem_id === v.id && l.km).map((l) => l.km), c.km_atual, ini) - ini);
	const voltando = gps ? gps.voltando : v.status === "em_andamento" && temVolta && rodou > total * 1.03;
	const feitoKm = gps ? gps.feitoKm : Math.max(0, Math.min(total, voltando ? total * 2 - rodou : rodou));
	const t = tanque(d, c, Math.max(ini + (gps ? voltando ? total * 2 - feitoKm : feitoKm : 0), ini + rodou));
	if (!t) return "medida";
	if (!r) return "rota";
	const { lista, faltaKm } = paradas(r, d.postos, hoje, feitoKm, voltando, temVolta && !voltando);
	return planejar(t, lista, faltaKm, precoMedio(d.postos, hoje, +d.parametros.preco_diesel));
}
// src/dominio/multas.ts
/** Prazos que ainda valem: depois da cobrança ou do cancelamento, nenhum. Na multa por não indicar e na da ANTT não há motorista a indicar. */
function prazosDaMulta(m) {
	if (m.cancelada_em || m.lancamento_id) return [];
	return [...m.tipo === "transito" && m.indicar_ate ? [{
		k: "indicar",
		nome: "Indicar o motorista",
		ate: m.indicar_ate,
		feito: m.indicacao
	}] : [], ...m.defesa_ate ? [{
		k: "defesa",
		nome: "Apresentar defesa",
		ate: m.defesa_ate,
		feito: m.defesa
	}] : []].sort((a, b) => a.ate.localeCompare(b.ate));
}
// src/dominio/oleo.ts
const OLEOS = [
	["motor", "Óleo de motor"],
	["caixa", "Óleo de caixa"],
	["diferencial", "Óleo de diferencial"]
];
/** Quando avisar que está perto: km no caminhão, horas na máquina. */
const PERTO_OLEO = {
	caminhao: 1e3,
	maquina: 25
};
/** Os três óleos de um veículo: a última troca (a do cadastro ou a lançada, o que for mais novo) e quanto falta para a próxima. */
function oleosDe(d, x) {
	const v = x.c ?? x.m, agora = Number(x.c ? x.c.km_atual : x.m.horimetro), perto = x.c ? PERTO_OLEO.caminhao : PERTO_OLEO.maquina;
	const meus = d.trocas.filter((t) => x.c ? t.caminhao_id === v.id : t.maquina_id === v.id);
	return OLEOS.map(([oleo, nome]) => {
		const p = v.oleo?.[oleo], cada = p?.cada ? Number(p.cada) : null;
		const u = [...p?.ultima != null || p?.em ? [{
			data: p.em ?? "",
			marca: p.ultima ?? null
		}] : [], ...meus.filter((t) => t.oleos.includes(oleo))].sort((a, b) => a.data.localeCompare(b.data) || Number(a.marca ?? 0) - Number(b.marca ?? 0)).at(-1);
		const ultima = u?.marca != null ? Number(u.marca) : null, proxima = cada && ultima != null ? ultima + cada : null, faltam = proxima == null ? null : Math.round((proxima - agora) * 10) / 10;
		return {
			oleo,
			nome,
			ultima,
			em: u?.data || null,
			cada,
			rodou: ultima == null ? null : Math.max(0, Math.round((agora - ultima) * 10) / 10),
			faltam,
			proxima,
			situacao: !u ? "sem_registro" : faltam == null ? "sem_intervalo" : faltam <= 0 ? "passou" : faltam <= perto ? "perto" : "em_dia"
		};
	});
}
/** A frota inteira. Quem está mais atrasado vem primeiro. */
function mapaOleo(d) {
	const xs = [...d.caminhoes.filter((c) => c.ativo).map((c) => ({ c })), ...d.maquinas.filter((m) => m.ativo && !m.rascunho).map((m) => ({ m }))].map((v) => ({
		v,
		l: oleosDe(d, v)
	}));
	const peso = (l) => Math.min(...l.map((x) => ({
		passou: 0,
		perto: 1,
		sem_registro: 2,
		sem_intervalo: 3,
		em_dia: 4
	})[x.situacao]));
	return xs.sort((a, b) => peso(a.l) - peso(b.l));
}
// src/dominio/avisos.ts
const DIA = 864e5;
const somaDias = (s, n) => new Date(Date.parse(s) + n * DIA).toISOString().slice(0, 10);
const faltam = (hoje, data) => Math.round((Date.parse(data) - Date.parse(hoje)) / DIA);
const MES = [
	"jan",
	"fev",
	"mar",
	"abr",
	"mai",
	"jun",
	"jul",
	"ago",
	"set",
	"out",
	"nov",
	"dez"
];
const dm = (s) => `${Number(s.slice(8, 10))} de ${MES[Number(s.slice(5, 7)) - 1]}`;
const quando = (n) => n <= 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`;
const rs = (n) => "R$ " + n.toLocaleString("pt-BR", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
});
const cidade = (s) => s.split(",")[0].trim();
const lt = (n) => `${Math.round(n).toLocaleString("pt-BR")} litros`;
const n1 = (n) => n.toLocaleString("pt-BR", {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1
});
const ajuda = (d) => ({
	placa: (id) => d.caminhoes.find((c) => c.id === id)?.placa ?? "caminhão",
	nome: (id) => d.motoristas.find((m) => m.id === id)?.nome ?? "Motorista",
	rota: (v) => `${cidade(v.origem)} → ${cidade(v.destino)}`
});
const aviso = (para, grupo, chave, titulo, corpo, link, o = {}) => ({
	para,
	grupo,
	chave,
	titulo,
	corpo,
	link,
	urgente: o.urgente ?? false,
	horas: o.horas ?? 72,
	...o.mesmoAutor && { mesmoAutor: true }
});
/** O mesmo aviso para quem administra e para quem atende. */
const escritorio = (...a) => [aviso("admins", ...a), aviso("atendimento", ...a)];
/** Avisos na hora em que algo acontece. */
function deEvento(e, d, hoje = (/* @__PURE__ */ new Date()).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })) {
	const { placa, nome, rota } = ajuda(d), v = d.viagens.find((x) => x.id === e.ref), m = e.motorista_id;
	switch (e.tipo) {
		case "ligado": return [aviso("autor", "", `ligado:${e.id}`, "Notificações ligadas", "As notificações da frota vão chegar aqui, mesmo com o app fechado.", "/", {
			urgente: true,
			horas: 1
		})];
		case "viagem_nova": return v && m ? [aviso(m, "viagens", `nova:${v.id}:${e.id}`, "Nova viagem", `${rota(v)}, saída ${dm(v.data_saida)}, ${placa(v.caminhao_id)}.`, "/", { urgente: true })] : [];
		case "viagem_alterada": return v ? [aviso(v.motorista_id, "viagens", `alterada:${e.id}`, "Viagem alterada", `Agora: ${rota(v)}, saída ${dm(v.data_saida)}, ${placa(v.caminhao_id)}.`, "/", { urgente: true })] : [];
		case "viagem_cancelada": return v && m ? [aviso(m, "viagens", `cancelada:${e.id}`, v.status === "cancelada" ? "Viagem cancelada" : "Viagem passou para outro motorista", `${rota(v)}, ${dm(v.data_saida)}, saiu da sua agenda.`, "/", { urgente: true })] : [];
		case "viagem_iniciada": return v ? [
			...v.km_vazio > 0 ? [aviso("atendimento", "captacao", `retorno:${v.id}:0`, `${placa(v.caminhao_id)} vai voltar vazio de ${cidade(v.destino)}`, `São ${v.km_vazio.toLocaleString("pt-BR")} km sem carga, com volta prevista até ${dm(somaDias(v.data_saida, v.dias_previstos - 1))}. Procure um frete de retorno.`, "/captar", { horas: 24 })] : [],
			...escritorio("viagens", `inicio:${v.id}`, `${placa(v.caminhao_id)} saiu para ${cidade(v.destino)}`, `${nome(v.motorista_id)} iniciou a viagem ${v.numero}.`, `/viagens?v=${v.id}`),
			...doDiesel(v, d, hoje)
		] : [];
		case "viagem_concluida": {
			if (!v) return [];
			const r = analisarViagem(v, d).veredito, ls = d.lancamentos.filter((l) => l.viagem_id === v.id), falta = [!ls.some((l) => l.tipo === "combustivel") && "abastecimento", v.pedagio_previsto > 0 && !ls.some((l) => l.tipo === "pedagio") && "pedágio"].filter(Boolean);
			return [
				aviso(v.motorista_id, "lembretes", `confira:${v.id}`, falta.length ? `Faltou lançar ${falta.join(" e ")}?` : "Lançou todos os gastos?", `Viagem para ${cidade(v.destino)}, ${ls.length} ${ls.length === 1 ? "gasto lançado" : "gastos lançados"}. Inclua o que faltar antes do acerto: pedágio, alimentação, descarga, estacionamento.`, "/", {
					urgente: true,
					horas: 24,
					mesmoAutor: true
				}),
				aviso("admins", r === "prejuizo" ? "dinheiro" : "viagens", `fim:${v.id}`, `Viagem ${v.numero}: ${r === "prejuizo" ? "o frete não pagou os custos" : r === "limite" ? "ficou no limite" : r ? "compensou" : "falta informar o frete"}`, `${nome(v.motorista_id)}, ${rota(v)}. Toque para ver a conta.`, `/viagens?v=${v.id}`),
				aviso("atendimento", "viagens", `fim:${v.id}`, `${placa(v.caminhao_id)} voltou de ${cidade(v.destino)}`, `${nome(v.motorista_id)} concluiu a viagem ${v.numero}.`, `/viagens?v=${v.id}`)
			];
		}
		case "adiantamento": {
			const a = d.adiantamentos.find((x) => x.id === e.ref), va = a && d.viagens.find((x) => x.id === a.viagem_id), f = FORMAS.find((x) => x[0] === a?.forma_pagamento)?.[1];
			return a && va ? [aviso(va.motorista_id, "dinheiro", `adiant:${a.id}`, "Adiantamento registrado", `${rs(a.valor)}${f ? ` em ${f.toLowerCase()}` : ""}, viagem para ${cidade(va.destino)}.`, "/", { urgente: true })] : [];
		}
		case "frete_liberado": {
			const f = d.fretes.find((x) => x.id === e.ref), vf = f && d.viagens.find((x) => x.id === f.viagem_id);
			return f?.visivel_motorista && vf ? [aviso(vf.motorista_id, "dinheiro", `frete:${f.id}`, "Valor do frete liberado", `${f.trecho ?? rota(vf)}. Toque para ver.`, "/")] : [];
		}
		case "caminhao": {
			const a = d.atribuicoes.find((x) => x.id === e.ref && !x.fim), c = a && d.caminhoes.find((x) => x.id === a.caminhao_id);
			return a && c ? [aviso(a.motorista_id, "viagens", `cam:${a.id}`, `Você agora dirige o ${c.placa}`, `${c.modelo}. Lance os gastos dele pelo app.`, "/", { urgente: true })] : [];
		}
		case "acerto":
		case "acerto_pago":
		case "acerto_resposta": {
			const a = d.acertos.find((x) => x.viagem_id === e.ref);
			return a && v ? doAcerto(e, a, v, nome(a.motorista_id)) : [];
		}
		case "acesso_novo": return m ? [aviso("admins", "viagens", `acesso:${e.id}`, `${nome(m)} agora entra no app`, "O acesso foi liberado pelo escritório. Confira o e-mail no cadastro.", "/motoristas")] : [];
		case "deposito_saida":
		case "deposito_entrada": return doTanque(e, d, hoje);
		case "gasto": {
			const l = d.lancamentos.find((x) => x.id === e.ref);
			const vl = l && d.viagens.find((x) => x.id === l.viagem_id && x.status === "em_andamento");
			return l ? [...doGasto(l, d, hoje), ...vl && l.km != null ? doDiesel(vl, d, hoje) : []] : [];
		}
	}
	return [];
}
function doAcerto(e, a, v, nome) {
	const conta = a.saldo > 0 ? `Você recebe ${rs(a.saldo)}` : a.saldo < 0 ? `Você devolve ${rs(-a.saldo)}` : "Nada a pagar nem a receber";
	if (e.tipo === "acerto") return [aviso(a.motorista_id, "dinheiro", `acerto:${v.id}:${e.id}`, `Acerto da viagem para ${cidade(v.destino)}`, `${conta}. Confira e confirme no app.`, "/gastos?acerto=" + v.id, { urgente: true })];
	if (e.tipo === "acerto_pago") return [aviso(a.motorista_id, "dinheiro", `acertopago:${v.id}:${e.id}`, a.saldo > 0 ? "Acerto pago" : "Acerto quitado", `${rs(Math.abs(a.saldo))}, viagem para ${cidade(v.destino)}.`, "/gastos?acerto=" + v.id, { urgente: true })];
	return a.concorda == null ? [] : [aviso("admins", "dinheiro", `acertoresp:${v.id}:${e.id}`, a.concorda ? `${nome} confirmou o acerto` : `${nome} não concordou com o acerto`, `Viagem ${v.numero}, ${cidade(v.destino)}.${a.motivo ? ` "${a.motivo}"` : ""}`, `/acertos?v=${v.id}`)];
}
const l2 = (n) => rs(n) + " por litro";
/** Avisa enquanto ainda dá para escolher o posto. Um aviso por abastecimento: só volta depois do próximo, ou se chegar à reserva. */
function doDiesel(v, d, hoje) {
	const p = dieselDaViagem(d, v, hoje);
	if (typeof p === "string" || p.nivel === "ok") return [];
	const ult = d.lancamentos.filter((l) => l.caminhao_id === v.caminhao_id && l.tipo === "combustivel").sort((a, b) => (b.km ?? 0) - (a.km ?? 0))[0]?.id ?? "0", critico = p.nivel === "critico", m = p.melhor, km = Math.round(m?.km ?? 0);
	const titulo = critico ? "Diesel perto da reserva" : m?.preco ? `Abasteça no ${m.nome}, ${km ? `daqui a ${km} km` : "logo à frente"}` : "O diesel não dá para a viagem toda";
	const corpo = m?.preco ? `${l2(m.preco)}, o mais barato até onde o diesel chega. Coloque perto de ${p.por} litros.` : critico ? m ? `Abasteça no próximo posto: ${m.nome}, daqui a ${km} km.` : "Abasteça no próximo posto." : `Ainda leva uns ${Math.floor(p.alcance / 10) * 10} km com folga. Abasteça antes disso.${p.lista.length ? " Veja os postos no mapa do app." : ""}`;
	return [aviso(v.motorista_id, "diesel", `diesel:${v.id}:${ult}:${critico ? 1 : 0}`, titulo, corpo, "/", {
		urgente: true,
		horas: 10,
		mesmoAutor: true
	})];
}
/** Pagou caro com posto mais barato na mesma rota. Só quando a diferença pesa. */
function pagouCaro(l, d, hoje, placa) {
	const r = d.rotas.find((x) => x.viagem_id === l.viagem_id), preco = l.litros ? l.valor / l.litros : 0;
	if (l.tipo !== "combustivel" || l.deposito_id || !r || !preco) return [];
	const ps = decodifica(r.linha), b = d.postos.filter((p) => p.ativo && p.id !== l.posto_id && p.lat != null && precoVale(p, hoje) != null && onde(ps, [+p.lat, +p.lon]).foraKm <= 3).sort((x, y) => x.preco - y.preco)[0];
	const dif = b ? preco - b.preco : 0;
	return dif >= .15 && dif * l.litros >= 60 ? [aviso("admins", "oficina", `caro:${l.id}`, `${placa} abasteceu a ${rs(preco)}`, `No ${b.nome}, na mesma rota, a frota pagou ${rs(b.preco)}. Diferença de ${rs(dif * l.litros)} neste abastecimento.`, "/postos")] : [];
}
function doGasto(l, d, hoje) {
	const { placa, nome } = ajuda(d), r = [], p = l.caminhao_id ? placa(l.caminhao_id) : SEM_VEICULO, por = l.motorista_id ? `por ${nome(l.motorista_id)}` : "pelo escritório", link = l.viagem_id ? `/viagens?v=${l.viagem_id}` : l.caminhao_id ? "/" : `/pagar?g=${l.id}`;
	const servico = d.servicos.find((s) => s.id === l.servico_id)?.nome, quem = d.prestadores.find((x) => x.id === l.prestador_id)?.nome;
	const volta = l.servico_id ? retornos(d).find((x) => x.para.id === l.id) : void 0;
	if (volta) r.push(aviso("admins", "oficina", `gasto:${l.id}`, `${p}: ${servico}, de novo após ${volta.dias} dia${volta.dias === 1 ? "" : "s"}`, `O conserto anterior foi feito por ${d.prestadores.find((x) => x.id === volta.de.prestador_id)?.nome ?? "outra oficina"}. Novo gasto de ${rs(l.valor)}.`, "/oficinas"));
	else if (l.tipo === "mecanica" || l.tipo === "pneus" || l.tipo === "outros" || l.valor >= 500 && l.tipo !== "combustivel" && l.tipo !== "pedagio") r.push(aviso("admins", "oficina", `gasto:${l.id}`, `${p}: ${servico ?? nomeTipo(l.tipo)}, ${rs(l.valor)}`, `Lançado ${por}${quem ? `, feito por ${quem}` : ""}${l.descricao ? `. ${l.descricao}` : ""}.`, link));
	const kml = ultimoTanque(l, d), normal = d.caminhoes.find((c) => c.id === l.caminhao_id)?.consumo_kml;
	if (kml && normal && kml < normal * .8) r.push(aviso("admins", "oficina", `consumo:${l.id}`, `${p} gastou mais diesel que o normal`, `Fez ${n1(kml)} km/l no último tanque. O esperado é ${n1(normal)}.`, link));
	const esquisito = estranhos(l, d);
	if (esquisito.length) r.push(aviso("admins", "oficina", `estranho:${l.id}`, `${p}: confira este gasto de ${rs(l.valor)}`, `${nomeTipo(l.tipo)}, lançado ${por}. ${esquisito.join(". ")}.`, `/pagar?g=${l.id}`));
	r.push(...pagouCaro(l, d, hoje, p));
	const v = d.viagens.find((x) => x.id === l.viagem_id);
	if (v && analisarViagem(v, d).veredito === "prejuizo" && analisarViagem(v, {
		...d,
		lancamentos: d.lancamentos.filter((x) => x.id !== l.id)
	}).veredito !== "prejuizo") r.push(aviso("admins", "dinheiro", `prejuizo:${v.id}`, `Viagem ${v.numero} entrou no prejuízo`, `${p} para ${cidade(v.destino)}: os custos passaram do frete.`, link));
	return r;
}
const veiculo = (d, m) => {
	const q = d.maquinas.find((x) => x.id === m.maquina_id);
	return d.caminhoes.find((c) => c.id === m.caminhao_id)?.placa ?? (q ? `${nomeMaquina(q.tipo)} ${q.identificacao ?? q.modelo}` : "Veículo");
};
/** Depósito: estoque no mínimo, bomba que não bate, mais litros que o tanque leva e entrada sem valor. */
function doTanque(e, d, hoje) {
	const m = d.movimentos.find((x) => x.id === e.ref), x = d.depositos.find((y) => y.id === m?.deposito_id), r = [];
	if (!m || !x) return r;
	const s = situacaoDeposito(d, x, Date.parse(hoje) + DIA), quem = m.motorista_id ? `por ${ajuda(d).nome(m.motorista_id)}` : "pelo escritório";
	if (m.tipo === "entrada") return d.compras.some((c) => c.movimento_id === m.id) ? [] : [aviso("admins", "diesel", `entrada:${m.id}`, `Chegaram ${lt(m.litros)} no ${nomeDeposito(x)}`, "Informe o valor da compra, para o custo do litro ficar certo.", `/depositos?m=${m.id}`, { mesmoAutor: true })];
	const l = leituras(d, x).find((y) => y.m.id === m.id);
	if (l && Math.abs(l.falta) > 2) r.push(aviso("admins", "diesel", `bomba:${m.id}`, l.falta > 0 ? `${n1(l.falta)} litros sem registro no ${x.nome}` : `A bomba do ${x.nome} não confere`, `${veiculo(d, m)}, ${quem}: a bomba deveria marcar ${n1(l.esperado)} e foi anotado ${n1(Number(m.bomba))}. Confira se faltou lançar algum abastecimento.`, `/depositos?m=${m.id}`, { urgente: true }));
	const cap = d.caminhoes.find((c) => c.id === m.caminhao_id)?.tanque_litros;
	if (cap && m.litros > cap * 1.03) r.push(aviso("admins", "diesel", `excesso:${m.id}`, `${veiculo(d, m)}: ${lt(m.litros)} no ${x.nome}`, `O tanque leva ${lt(cap)}. Lançado ${quem}.`, `/depositos?m=${m.id}`));
	if (s.baixo) {
		const ult = d.movimentos.filter((y) => y.deposito_id === x.id && y.tipo === "entrada").sort((a, b) => b.em.localeCompare(a.em))[0]?.id ?? "0";
		r.push(aviso("admins", "diesel", `tanque:${x.id}:${ult}`, `Compre diesel para o ${nomeDeposito(x)}`, textoTanque(s, x.minimo_litros), "/depositos", { urgente: true }));
	}
	const k = d.lancamentos.find((y) => y.id === "dep:" + m.id);
	if (k) r.push(...doGasto(k, d, hoje));
	return r;
}
const textoTanque = (s, minimo) => `Restam ${lt(Math.max(0, s.saldo ?? 0))}${s.baixo ? `, e o mínimo é ${lt(minimo)}` : s.dias != null ? `. No ritmo atual, chega ao mínimo ${quando(s.dias)}` : ""}.${s.mediaDia ? ` Saem ${lt(s.mediaDia)} por dia.` : ""}${s.cabe ? ` Cabem mais ${lt(s.cabe)}.` : ""}`;
/** Às 18h: quem está na estrada e não lançou nada hoje, e o operador com o dia aberto. */
function daTarde(d, hoje) {
	const r = [], { placa } = ajuda(d), o = { horas: 5 };
	for (const v of d.viagens) if (v.status === "em_andamento" && v.data_saida <= hoje && !d.lancamentos.some((l) => l.viagem_id === v.id && (l.data === hoje || l.criado_em && diaDe(l.criado_em) === hoje))) r.push(aviso(v.motorista_id, "lembretes", `tarde:${v.id}:${hoje}`, "Gastou algo hoje? Lance agora", `Viagem para ${cidade(v.destino)}, ${placa(v.caminhao_id)}: diesel, pedágio, alimentação, estacionamento, descarga. Leva um minuto.`, "/", o));
	for (const h of d.obraHoras) if (h.final == null && h.data <= hoje) {
		const i = d.obraItens.find((x) => x.id === h.obra_maquina_id), ob = d.obras.find((x) => x.id === i?.obra_id);
		if (ob) r.push(aviso(h.motorista_id, "lembretes", `dia:${h.id}:${hoje}`, "Encerre o dia da máquina", `Obra ${ob.nome}: digite o horímetro e lance os gastos de hoje.`, "/obra", o));
	}
	return r;
}
/**
* Na hora que o administrador escolheu: o que pagar hoje, por forma de pagamento. Antes de fim de semana e feriado, já inclui o que vence neles.
* Só com conta atrasada, avisa em dia útil. Sem nada a pagar, não incomoda.
*/
function doPagamento(d, hoje) {
	const r = pagarHoje(d, hoje), n = r.itens.length, util = !fechado(hoje, d.feriados ?? []);
	if (!r.deHoje.length && !r.nasFolgas.length && !(util && r.atrasadas.length)) return [];
	const contas = (k) => k === 1 ? "1 conta" : `${k} contas`, soma = (xs) => rs(xs.reduce((s, x) => s + x.valor, 0));
	const formas = porForma(r.itens).map((x) => `${x.forma === "cheque" ? x.n === 1 ? "Cheque a compensar" : "Cheques a compensar" : x.nome}: ${rs(x.total)}${x.n > 1 ? ` (${x.n})` : ""}`);
	const dias = [...new Set(r.nasFolgas.map((x) => x.data))].map((x) => `${dm(x)}, ${r.folgas.find((f) => f.data === x).motivo}`);
	const corpo = [
		formas.slice(0, 5).join("\n") + (formas.length > 5 ? `\ne mais ${formas.length - 5}` : ""),
		dias.length && `Inclui ${soma(r.nasFolgas)} que vence em ${dias.slice(0, 3).join("; ")}${dias.length > 3 ? " e nos dias seguintes" : ""}.`,
		r.atrasadas.length && `${contas(r.atrasadas.length)} em atraso: ${soma(r.atrasadas)}.`
	].filter(Boolean).join("\n");
	return [aviso("admins", "dinheiro", `pagar:${hoje}`, `Pagar hoje: ${rs(r.total)} em ${contas(n)}`, corpo, "/pagar?hoje=1", { horas: 12 })];
}
/** Avisos do dia, às 8h. As etapas (30, 7, 3 dias, hoje) entram na chave: um dia sem rodar não perde nem repete nenhuma. */
function doDia(d, hoje) {
	const { placa, nome, rota } = ajuda(d), r = [], hora = { horas: 20 };
	const cada = (xs, f) => {
		try {
			for (const x of xs()) try {
				f(x);
			} catch (e) {
				console.error("aviso do dia", String(e));
			}
		} catch (e) {
			console.error("avisos do dia", String(e));
		}
	};
	const etapa = (n, ...xs) => xs.find((x) => n <= x);
	cada(() => aPagar(d), (l) => {
		const n = faltam(hoje, l.vencimento), e = n < 0 ? -1 : n === 0 ? null : etapa(n, 3);
		if (n >= -30 && e != null) r.push(aviso("admins", "dinheiro", `conta:${l.id}:${l.vencimento}:${e}`, n < 0 ? `Conta venceu em ${dm(l.vencimento)}` : `Conta vence ${quando(n)}`, `${rs(l.valor)}, ${l.descricao || nomeTipo(l.tipo)}${l.deposito_id ? "" : `, ${deQuem(d, l)}`}${l.forma ? `, ${nomeFormaGasto(l.forma).toLowerCase()}` : ""}. ${n < 0 ? "Se já pagou, marque como paga." : ""}`.trim(), "/pagar", hora));
	});
	cada(() => (d.multas ?? []).flatMap((m) => prazosDaMulta(m).map((p) => ({
		m,
		p
	}))), ({ m, p }) => {
		const n = faltam(hoje, p.ate), e = n < 0 ? -1 : etapa(n, 0, 3, 10), ind = p.k === "indicar";
		if (p.feito || n < -5 || e == null) return;
		r.push(aviso("admins", "dinheiro", `multa:${m.id}:${p.k}:${p.ate}:${e}`, `${placa(m.caminhao_id)}: ${n < 0 ? `o prazo ${ind ? "para indicar o motorista" : "da defesa"} da multa acabou` : `${ind ? "indique o motorista" : "defesa"} da multa ${n === 0 ? "até hoje" : `até ${dm(p.ate)}`}`}`, `${m.descricao}, em ${dm(m.data)}. ${n < 0 ? "Se já fez, marque no app." : ind ? `Sem a indicação, se o caminhão está no CNPJ da empresa, vem outra multa com o dobro do valor${m.valor ? `: ${rs(m.valor * 2)}` : ""}.` : "Depois dessa data, a defesa não é mais aceita."}`, `/multas?m=${m.id}`, hora));
	});
	cada(() => aReceber(d, hoje).filter((x) => x.situacao === "atrasado"), (x) => {
		const n = -faltam(hoje, x.vence), e = [
			30,
			15,
			7,
			1
		].find((y) => n >= y);
		if (n <= 90 && e) r.push(aviso("admins", "dinheiro", `receber:${x.f.id}:${x.vence}:${e}`, `Frete não recebido: ${rs(x.aberto)}`, `${x.cliente?.nome ?? `Viagem ${x.v.numero}, ${cidade(x.v.destino)}`}. Venceu em ${dm(x.vence)}${n > 1 ? `, há ${n} dias` : ""}.`, "/dinheiro", hora));
	});
	cada(() => d.caminhoes.filter((c) => c.ativo), (c) => {
		const x = revisao(d, c);
		if (x && x.faltam <= 1e3) r.push(aviso("admins", "oficina", `revisao:${c.id}:${x.proxima}:${x.faltam <= 0 ? 0 : 1e3}`, x.faltam <= 0 ? `${c.placa} passou da revisão` : `${c.placa}: revisão em ${x.faltam.toLocaleString("pt-BR")} km`, `Prevista para ${x.proxima.toLocaleString("pt-BR")} km.`, "/frota"));
	});
	cada(() => mapaOleo(d), ({ v, l }) => {
		for (const x of l) if (x.situacao === "perto" || x.situacao === "passou") {
			const un = v.c ? "km" : "horas", passou = x.situacao === "passou", nomeV = v.c ? v.c.placa : `${nomeMaquina(v.m.tipo)} ${v.m.identificacao ?? v.m.modelo}`, a = [
				`oleo:${(v.c ?? v.m).id}:${x.oleo}:${x.proxima}:${passou ? 0 : 1}`,
				passou ? `${nomeV} passou da troca: ${x.nome.toLowerCase()}` : `${nomeV}: ${x.nome.toLowerCase()} em ${x.faltam.toLocaleString("pt-BR")} ${un}`,
				`Troca prevista com ${x.proxima.toLocaleString("pt-BR")} ${un}. A última foi com ${x.ultima.toLocaleString("pt-BR")}.`,
				"/oleo"
			];
			r.push(aviso("admins", "oficina", ...a), aviso("atendimento", "documentos", ...a));
		}
	});
	cada(() => d.depositos.filter((x) => x.ativo), (x) => {
		const s = situacaoDeposito(d, x, Date.parse(hoje) + DIA / 2);
		if (s.comprar) r.push(aviso("admins", "diesel", `tanque:${x.id}:${hoje}`, s.baixo ? `Compre diesel para o ${nomeDeposito(x)}` : `${nomeDeposito(x)}: programe a compra de diesel`, textoTanque(s, x.minimo_litros), "/depositos", hora));
	});
	cada(() => d.caminhoes.filter((c) => c.ativo), (c) => {
		const vs = d.viagens.filter((v) => v.caminhao_id === c.id && v.status !== "cancelada"), prox = vs.some((v) => v.status === "planejada"), roda = vs.find((v) => v.status === "em_andamento");
		if (roda && roda.km_vazio > 0 && !prox) {
			const volta = somaDias(roda.data_saida, roda.dias_previstos - 1), n = faltam(hoje, volta);
			if (n === 1 || n === 0 && roda.dias_previstos > 1) r.push(aviso("atendimento", "captacao", `retorno:${roda.id}:${volta}`, `${c.placa} volta ${quando(n)}, sem próxima carga`, `Está em ${cidade(roda.destino)}, com ${nome(roda.motorista_id)}. Procure um frete.`, "/captar", hora));
		}
		if (roda || prox) return;
		const ult = vs.map((v) => v.data_chegada ?? "").sort().at(-1), n = ult ? -faltam(hoje, ult) : 0;
		if (n >= 2 && n <= 60) r.push(aviso("atendimento", "captacao", `parado:${c.id}:${ult}:${Math.floor((n - 2) / 3)}`, `${c.placa} está parado há ${n} dias`, "Sem viagem programada. Procure um frete para ele.", "/captar", hora));
	});
	cada(() => d.financiamentos, (f) => {
		const s = situacao(f, somaDias(hoje, -1)), n = s.proximo ? faltam(hoje, s.proximo) : 99, e = n > 0 ? etapa(n, 3) : null;
		if (e != null) r.push(aviso("admins", "dinheiro", `parcela:${f.caminhao_id}:${s.proximo}:${e}`, `Parcela do ${placa(f.caminhao_id)} vence ${quando(n)}`, `Parcela ${s.pagas + 1} de ${s.total}.`, "/frota", hora));
	});
	cada(() => vencimentos(d), (x) => {
		const n = faltam(hoje, x.data), e = n < 0 ? -1 : etapa(n, 7, 30), t = n < 0 ? "venceu" : `vence ${quando(n)}`;
		if (e == null) return;
		r.push(aviso("admins", "documentos", `${x.k}:${x.data}:${e}`, x.motorista ? `${x.nome} de ${x.de} ${t}` : `${x.nome} do ${x.de} ${t}`, `Validade: ${dm(x.data)} de ${x.data.slice(0, 4)}.`, x.motorista ? "/motoristas" : "/frota"));
		r.push(aviso("atendimento", "documentos", `${x.k}:${x.data}:${e}`, `${x.nome} ${x.motorista ? "de" : "do"} ${x.de} ${t}`, `Validade: ${dm(x.data)} de ${x.data.slice(0, 4)}.`, x.motorista ? "/motoristas" : "/frota"));
		if (x.motorista) r.push(aviso(x.motorista, "documentos", `${x.k}:${x.data}:${e}`, `${x.nome === "CNH" ? "Sua CNH" : "Seu exame toxicológico"} ${t}`, "Renove e avise o administrador para atualizar o cadastro.", "/"));
	});
	cada(() => d.viagens, (v) => {
		if (v.status === "planejada") {
			const n = faltam(hoje, v.data_saida);
			if (n === 0 || n === 1) r.push(aviso(v.motorista_id, "viagens", `saida:${v.id}:${v.data_saida}:${n}`, `Viagem ${quando(n)}: ${cidade(v.destino)}`, `${placa(v.caminhao_id)}, saindo de ${cidade(v.origem)}. Ao sair, registre o km do painel.`, "/", hora), ...d.viagens.some((x) => x.caminhao_id === v.caminhao_id && x.status === "em_andamento") ? [] : doDiesel(v, d, hoje));
			if (n < 0) {
				r.push(aviso(v.motorista_id, "lembretes", `naosaiu:${v.id}:${v.data_saida}`, `Já saiu para ${cidade(v.destino)}?`, "Inicie a viagem no app com o km do painel.", "/", hora));
				r.push(...escritorio("viagens", `naosaiu:${v.id}:${v.data_saida}`, `Viagem ${v.numero} ainda não saiu`, `${rota(v)}, prevista para ${dm(v.data_saida)}, com ${nome(v.motorista_id)}.`, `/viagens?v=${v.id}`));
			}
		} else if (v.status === "em_andamento") {
			if (-faltam(hoje, somaDias(v.data_saida, v.dias_previstos - 1)) > 0) {
				r.push(aviso(v.motorista_id, "lembretes", `prazo:${v.id}`, `Já voltou de ${cidade(v.destino)}?`, "Conclua a viagem com o km do painel.", "/", hora));
				r.push(...escritorio("viagens", `prazo:${v.id}`, `Viagem ${v.numero} passou do prazo`, `${placa(v.caminhao_id)} para ${cidade(v.destino)}, com ${nome(v.motorista_id)}. Deveria ter voltado em ${dm(somaDias(v.data_saida, v.dias_previstos - 1))}.`, `/viagens?v=${v.id}`));
			} else {
				const ult = d.lancamentos.filter((l) => l.viagem_id === v.id).reduce((a, l) => l.data > a ? l.data : a, v.data_saida), n = -faltam(hoje, ult);
				if (n >= 2) r.push(aviso(v.motorista_id, "lembretes", `lancar:${v.id}:${ult}:${Math.floor(n / 2)}`, "Algum gasto para lançar?", `Nada lançado há ${n} dias na viagem para ${cidade(v.destino)}.`, "/", hora));
				if (n >= 3) r.push(aviso("atendimento", "lembretes", `semgasto:${v.id}:${ult}:${Math.floor(n / 3)}`, `${nome(v.motorista_id)} não lança gastos há ${n} dias`, `${placa(v.caminhao_id)}, viagem para ${cidade(v.destino)}. Fale com quem está dirigindo.`, `/viagens?v=${v.id}`, hora));
			}
		} else if (v.status === "concluida" && v.data_chegada && v.data_chegada < hoje && faltam(hoje, v.data_chegada) >= -30 && !fretesDe(d, v.id).length) r.push(aviso("admins", "viagens", `semfrete:${v.id}`, `Falta o frete da viagem ${v.numero}`, `${rota(v)}, concluída em ${dm(v.data_chegada)}. Sem ele, não dá para saber se compensou.`, `/viagens?v=${v.id}`));
	});
	if (new Date(hoje).getUTCDay() === 1) cada(() => [0], () => {
		const vs = d.viagens.filter((v) => v.status === "concluida" && v.data_chegada && v.data_chegada < hoje && v.data_chegada >= somaDias(hoje, -7)).map((v) => analisarViagem(v, d).veredito);
		const q = (x) => vs.filter((y) => y === x).length;
		const partes = [
			[
				q("compensou"),
				"compensou",
				"compensaram"
			],
			[
				q("limite"),
				"ficou no limite",
				"ficaram no limite"
			],
			[
				q("prejuizo"),
				"deu prejuízo",
				"deram prejuízo"
			],
			[
				q(null),
				"está sem frete",
				"estão sem frete"
			]
		];
		if (vs.length) r.push(aviso("admins", "resumo", `semana:${hoje}`, `Semana passada: ${vs.length} ${vs.length === 1 ? "viagem concluída" : "viagens concluídas"}`, partes.filter((p) => p[0]).map((p) => `${p[0]} ${p[0] === 1 ? p[1] : p[2]}`).join(", ") + ".", "/"));
	});
	return r;
}
/** Vários avisos de uma vez viram uma notificação só no celular. */
const juntar = (xs) => xs.length === 1 ? xs[0] : {
	titulo: `${xs.length} notificações da frota`,
	corpo: xs.slice(0, 5).map((x) => x.titulo).join("\n") + (xs.length > 5 ? `\ne mais ${xs.length - 5}` : ""),
	link: "/?avisos=1"
};
// src/dominio/acoes.ts
/**
* Ícone, cor e botão de uma notificação. O tipo sai da chave (ver avisos.ts). O botão olha os dados de agora:
* se alguém já resolveu, no lugar dele aparece o que foi feito. O servidor usa a mesma conta para o botão da notificação no celular.
*/
function sinalDe(a, d, papel, hoje) {
	const [tipo, id = "", x2 = "", x3 = ""] = (a.chave ?? "").replace(/^conta:(compra|obra):/, "conta:$1.").split(":"), adm = papel === "admin", mot = papel === "motorista";
	const v = d.viagens.find((x) => x.id === id), l = d.lancamentos.find((x) => x.id === id), etapa = (e) => e === "-1" ? "ruim" : "atencao";
	const s = (icone, tom, r = {}) => ({
		icone,
		tom,
		...r
	});
	const faz = (rotulo, link) => ({ acao: {
		rotulo,
		link
	} }), feito = (t) => ({ feito: t });
	switch (tipo) {
		case "ligado": return s("sino", "bom");
		case "nova": return s("rota", "neutro");
		case "alterada": return s("repetir", "atencao");
		case "cancelada": return s("x", "ruim");
		case "inicio": return s("viagem", "neutro");
		case "cam": return s("viagem", "neutro");
		case "fim": return s("chegada", /não pagou/.test(a.titulo) ? "ruim" : /limite|falta/.test(a.titulo) ? "atencao" : "bom", !adm || v?.status !== "concluida" ? {} : !fretesDe(d, id).length ? faz("Informar frete", `/viagens?v=${id}&editar=1`) : d.acertos.some((x) => x.viagem_id === id) ? feito("Acerto fechado") : faz("Fazer acerto", `/acertos?v=${id}`));
		case "semfrete": return s("dinheiro", "atencao", !v ? {} : fretesDe(d, id).length ? feito("Frete informado") : faz("Informar frete", `/viagens?v=${id}&editar=1`));
		case "adiant":
		case "frete": return s("dinheiro", "bom");
		case "acertopago": return s("acerto", "bom");
		case "acerto": {
			const x = d.acertos.find((y) => y.viagem_id === id);
			return s("acerto", "atencao", !x ? {} : x.concorda == null ? faz("Conferir acerto", `/gastos?acerto=${id}`) : feito(x.concorda ? "Você confirmou" : "Você discordou"));
		}
		case "acertoresp": {
			const x = d.acertos.find((y) => y.viagem_id === id);
			return s("acerto", /não concordou/.test(a.titulo) ? "ruim" : "bom", !x || x.concorda == null ? {} : x.pago_em ? feito("Acerto quitado") : faz(x.concorda ? "Registrar pagamento" : "Rever acerto", `/acertos?v=${id}`));
		}
		case "diesel": return s("combustivel", x3 === "1" ? "ruim" : "atencao", v?.status === "em_andamento" || v?.status === "planejada" ? faz("Ver postos", "/rota") : {});
		case "caro":
		case "consumo": return s("combustivel", "atencao");
		case "gasto": return s(!l || l.tipo === "mecanica" ? "mecanica" : l.tipo === "pneus" ? "pneus" : "outros", "neutro", l?.caminhao_id === null ? faz("Escolher veículo", `/pagar?g=${id}`) : {});
		case "estranho": return s("alerta", "atencao", !l ? {} : l.conferido ? feito("Conferido") : faz("Conferir gasto", `/pagar?g=${id}`));
		case "prejuizo": return s("ruim", "ruim");
		case "conta": {
			const k = id.replace(".", ":"), c = contaDe(d, k);
			return s("conta", etapa(x3), !c ? {} : c.pago_em ? feito("Conta paga") : faz("Marcar como paga", `/pagar?p=${k}`));
		}
		case "multa": {
			const m = d.multas?.find((x) => x.id === id), k = x2 === "indicar" ? m?.indicacao : m?.defesa;
			return s("triagem", a.chave.endsWith(":-1") ? "ruim" : "atencao", !m ? {} : k ? feito(k === "dispensada" ? "Você decidiu não fazer" : x2 === "indicar" ? "Motorista indicado" : "Defesa enviada") : m.cancelada_em ? feito("Multa cancelada") : m.lancamento_id ? feito("Cobrança registrada") : faz(x2 === "indicar" ? "Indicar motorista" : "Ver a multa", `/multas?m=${id}`));
		}
		case "pagar": return s("conta", "atencao", id === hoje && !pagarHoje(d, hoje).itens.length ? feito("Tudo pago") : faz("Ver o que pagar", "/pagar?hoje=1"));
		case "receber": return s("dinheiro", "ruim", !d.fretes.find((x) => x.id === id) ? {} : aReceber(d, hoje).some((x) => x.f.id === id) ? faz("Registrar recebimento", `/dinheiro?f=${id}`) : feito("Recebido"));
		case "parcela": return s("conta", "atencao");
		case "revisao": {
			const c = d.caminhoes.find((x) => x.id === id), r = c && revisao(d, c);
			return s("mecanica", x3 === "0" ? "ruim" : "atencao", !r ? {} : r.proxima > Number(x2) ? feito("Revisão feita") : faz("Registrar revisão", `/frota?c=${id}`));
		}
		case "cnh":
		case "tox": {
			const m = d.motoristas.find((x) => x.id === id), agora = tipo === "cnh" ? m?.cnh_validade : m?.toxicologico_validade;
			return s("documento", etapa(x3), mot || !m ? {} : agora && agora > x2 ? feito("Validade atualizada") : adm ? faz("Atualizar validade", `/motoristas?m=${id}`) : m.telefone ? { acao: {
				rotulo: "Avisar motorista",
				link: "/motoristas",
				falar: id
			} } : {});
		}
		case "saida": return s("data", "neutro", x3 === "0" ? iniciar() : {});
		case "naosaiu": return s("relogio", "atencao", mot ? iniciar() : !v ? {} : v.status !== "planejada" ? feito(v.status === "cancelada" ? "Viagem cancelada" : "Viagem iniciada") : v.data_saida > x2 ? feito("Viagem remarcada") : faz("Remarcar viagem", `/viagens?v=${id}&editar=1`));
		case "prazo": return s("relogio", "ruim", !v ? {} : v.status === "concluida" ? feito("Viagem concluída") : mot ? faz("Concluir viagem", `/?km=${id}`) : d.motoristas.find((m) => m.id === v.motorista_id)?.telefone ? { acao: {
			rotulo: "Falar com motorista",
			link: `/viagens?v=${id}`,
			falar: v.motorista_id
		} } : {});
		case "lancar": return s("outros", "atencao", v?.status === "em_andamento" ? faz("Lançar gasto", "/?gasto=1") : {});
		case "tarde": return s("outros", "atencao", v?.status === "em_andamento" ? faz("Lançar gasto", "/?gasto=1") : {});
		case "confira": return s("outros", /Faltou/.test(a.titulo) ? "atencao" : "neutro", d.acertos.some((x) => x.viagem_id === id) ? feito("Acerto fechado") : v ? faz("Lançar gasto", "/?gasto=1") : {});
		case "dia": {
			const h = d.obraHoras.find((x) => x.id === id);
			return s("relogio", "atencao", !h ? {} : h.final != null ? feito("Dia encerrado") : faz("Encerrar o dia", d.motoristas.find((m) => m.id === h.motorista_id)?.dirige === false ? "/" : "/obra"));
		}
		case "semgasto": return s("outros", "atencao", !v || v.status !== "em_andamento" ? {} : d.motoristas.find((m) => m.id === v.motorista_id)?.telefone ? { acao: {
			rotulo: "Falar com motorista",
			link: `/viagens?v=${id}`,
			falar: v.motorista_id
		} } : {});
		case "retorno":
		case "parado": {
			const c = tipo === "parado" ? id : v?.caminhao_id;
			return s("viagem", "atencao", !c ? {} : d.viagens.some((x) => x.caminhao_id === c && (x.status === "planejada" || tipo === "parado" && x.status === "em_andamento")) ? feito("Já tem próxima viagem") : faz("Captar frete", "/captar"));
		}
		case "tanque": {
			const x = d.depositos.find((y) => y.id === id), n = x && saldoDe(d, x);
			return s("combustivel", /^Compre/.test(a.titulo) ? "ruim" : "atencao", !x || n == null ? {} : n > x.minimo_litros * 1.5 ? feito("Tanque reabastecido") : faz("Ver depósitos", "/depositos"));
		}
		case "entrada": return s("combustivel", "atencao", d.compras.some((c) => c.movimento_id === id) ? feito("Valor informado") : d.movimentos.some((m) => m.id === id) ? faz("Informar valor", `/depositos?m=${id}`) : {});
		case "bomba":
		case "excesso": return s("alerta", "ruim", d.movimentos.some((m) => m.id === id) ? faz("Conferir", `/depositos?m=${id}`) : {});
		case "oleo": {
			const c = d.caminhoes.find((x) => x.id === id), m = d.maquinas.find((x) => x.id === id), x = (c ? oleosDe(d, { c }) : m ? oleosDe(d, { m }) : []).find((y) => y.oleo === x2);
			return s("mecanica", a.chave.endsWith(":0") ? "ruim" : "atencao", !x ? {} : (x.proxima ?? 0) > Number(x3) ? feito("Troca registrada") : faz("Ver óleo da frota", "/oleo"));
		}
		case "acesso": return s("volante", "neutro", faz("Ver cadastro", `/motoristas`));
		case "copia": return s("alerta", "ruim");
		case "semana": return s("barras", "neutro");
	}
	const doc = d.documentos.find((x) => x.tipo === tipo && x.caminhao_id === id);
	return tipo && id && x2 && d.caminhoes.some((c) => c.id === id) ? s("documento", etapa(x3), !adm ? {} : doc && doc.validade > x2 ? feito("Validade atualizada") : faz("Atualizar validade", `/frota?c=${id}`)) : s("sino", "neutro");
	function iniciar() {
		return !v ? {} : v.status === "planejada" ? d.viagens.some((x) => x.motorista_id === v.motorista_id && x.status === "em_andamento") ? {} : faz("Iniciar viagem", `/?km=${id}`) : v.status === "cancelada" ? feito("Viagem cancelada") : feito("Viagem iniciada");
	}
}
// servidor/push.ts
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const de64 = (s) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const txt = (s) => new TextEncoder().encode(s);
const junta = (...xs) => {
	const r = new Uint8Array(xs.reduce((n, x) => n + x.length, 0));
	let i = 0;
	for (const x of xs) {
		r.set(x, i);
		i += x.length;
	}
	return r;
};
const jwk = (publica, d) => {
	const p = de64(publica);
	return {
		kty: "EC",
		crv: "P-256",
		x: b64(p.slice(1, 33)),
		y: b64(p.slice(33)),
		d,
		ext: true
	};
};
async function gerarChaves() {
	const k = await crypto.subtle.generateKey({
		name: "ECDSA",
		namedCurve: "P-256"
	}, true, ["sign", "verify"]);
	return {
		publica: b64(await crypto.subtle.exportKey("raw", k.publicKey)),
		privada: (await crypto.subtle.exportKey("jwk", k.privateKey)).d
	};
}
async function hkdf(sal, chave, info, n) {
	const k = await crypto.subtle.importKey("raw", chave, "HKDF", false, ["deriveBits"]);
	return new Uint8Array(await crypto.subtle.deriveBits({
		name: "HKDF",
		hash: "SHA-256",
		salt: sal,
		info
	}, k, n * 8));
}
/** fixo: só para conferir com o exemplo da RFC. */
async function cifrar(texto, ap, fixo) {
	const meu = fixo ?? await gerarChaves(), sal = fixo ? de64(fixo.sal) : crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)), dele = de64(ap.p256dh), eu = de64(meu.publica);
	const ec = {
		name: "ECDH",
		namedCurve: "P-256"
	};
	const segredo = new Uint8Array(await crypto.subtle.deriveBits({
		name: "ECDH",
		public: await crypto.subtle.importKey("raw", dele, ec, false, [])
	}, await crypto.subtle.importKey("jwk", jwk(meu.publica, meu.privada), ec, false, ["deriveBits"]), 256));
	const base = await hkdf(de64(ap.auth), segredo, junta(txt("WebPush: info\0"), dele, eu), 32);
	const [chave, iv] = await Promise.all([hkdf(sal, base, txt("Content-Encoding: aes128gcm\0"), 16), hkdf(sal, base, txt("Content-Encoding: nonce\0"), 12)]);
	const corpo = await crypto.subtle.encrypt({
		name: "AES-GCM",
		iv
	}, await crypto.subtle.importKey("raw", chave, "AES-GCM", false, ["encrypt"]), junta(txt(texto), new Uint8Array([2])));
	return junta(sal, new Uint8Array([
		0,
		0,
		16,
		0,
		eu.length
	]), eu, new Uint8Array(corpo));
}
async function vapid(endpoint, k, site, agora = Date.now()) {
	const p = (o) => b64(txt(JSON.stringify(o))), t = `${p({
		typ: "JWT",
		alg: "ES256"
	})}.${p({
		aud: new URL(endpoint).origin,
		exp: Math.floor(agora / 1e3) + 43200,
		sub: site
	})}`;
	const chave = await crypto.subtle.importKey("jwk", jwk(k.publica, k.privada), {
		name: "ECDSA",
		namedCurve: "P-256"
	}, false, ["sign"]);
	return `vapid t=${t}.${b64(await crypto.subtle.sign({
		name: "ECDSA",
		hash: "SHA-256"
	}, chave, txt(t)))}, k=${k.publica}`;
}
/** 'ok' | 'morto' (celular desligou as notificações ou desinstalou) | 'depois' (serviço fora) | 'recusado' */
async function enviar(ap, dados, k, site, o, buscar = fetch) {
	try {
		const r = await buscar(ap.endpoint, {
			method: "POST",
			redirect: "error",
			signal: AbortSignal.timeout(1e4),
			body: await cifrar(JSON.stringify(dados), ap),
			headers: {
				Authorization: await vapid(ap.endpoint, k, site),
				"Content-Encoding": "aes128gcm",
				"Content-Type": "application/octet-stream",
				TTL: String(o.horas * 3600),
				Urgency: o.urgente ? "high" : "normal"
			}
		});
		if (r.ok) return "ok";
		if (r.status === 404 || r.status === 410) return "morto";
		console.error("push", new URL(ap.endpoint).host, r.status, (await r.text()).slice(0, 200));
		return r.status === 429 || r.status >= 500 ? "depois" : "recusado";
	} catch (e) {
		console.error("push", String(e));
		return "depois";
	}
}
// servidor/avisos.ts
const hojeEm = (t) => new Date(t).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
/** Transforma o que aconteceu (e, às 8h, o que vence; às 18h, os lembretes; na hora marcada pelo administrador, o que pagar) em avisos e entrega nos celulares. Devolve null se a senha não confere. */
async function rodar(rpc, segredo, quando, site, agora = Date.now(), buscar = fetch) {
	const x = segredo ? await rpc("avisos_ler", { p_segredo: segredo }) : null;
	if (!x) return null;
	const chaves = x.chaves ?? await gerarChaves().then((k) => rpc("avisos_chaves", {
		p_publica: k.publica,
		p_privada: k.privada
	}));
	x.dados = comDeposito(x.dados);
	const novos = [];
	const para = (a, autor) => {
		for (const p of x.acessos) if (a.para === "autor" ? p.user_id === autor : (a.para === "admins" ? p.papel === "admin" : a.para === "atendimento" ? p.papel === "atendimento" : p.motorista_id === a.para && p.papel === "motorista") && (!autor || a.mesmoAutor || p.user_id !== autor)) {
			let acao;
			try {
				acao = sinalDe(a, x.dados, p.papel, hojeEm(agora)).acao;
			} catch (e) {
				console.error("botão do aviso", String(e));
			}
			novos.push({
				...a,
				email: p.email,
				...acao && !acao.falar && {
					link: acao.link,
					acao: acao.rotulo
				}
			});
		}
	};
	const tenta = (f) => {
		try {
			f();
		} catch (e) {
			console.error("aviso", String(e));
		}
	};
	for (const e of x.eventos) tenta(() => deEvento(e, x.dados, hojeEm(agora)).forEach((a) => para(a, e.autor)));
	if (quando === "tarde") tenta(() => daTarde(x.dados, hojeEm(agora)).forEach((a) => para(a, null)));
	if (quando === "dia") tenta(() => doDia(x.dados, hojeEm(agora)).forEach((a) => para(a, null)));
	let pagou = quando === "pagar";
	if (pagou) try {
		doPagamento(x.dados, hojeEm(agora)).forEach((a) => para(a, null));
	} catch (e) {
		pagou = false;
		console.error("alerta de pagamentos", String(e));
	}
	await rpc("avisos_gravar", {
		p_avisos: novos,
		p_eventos: x.eventos.map((e) => e.id)
	});
	if (pagou) await rpc("avisos_pagar_feito", { p_dia: hojeEm(agora) });
	const pegos = await rpc("avisos_pegar"), falhas = [], mortos = [];
	let entregues = 0;
	await Promise.all([...Map.groupBy(pegos, (p) => p.email).values()].map(async (xs) => {
		const j = juntar(xs), o = {
			horas: Math.max(...xs.map((p) => p.horas)),
			urgente: xs.some((p) => p.urgente)
		};
		const rs = await Promise.all(xs[0].aparelhos.map(async (ap) => {
			const r = await enviar(ap, {
				...j,
				tag: xs[0].id,
				n: xs[0].naolidos
			}, chaves, site, o, buscar);
			if (r === "morto") mortos.push(ap.endpoint);
			return r;
		}));
		entregues += rs.filter((r) => r === "ok").length;
		if (rs.includes("depois") && !rs.includes("ok")) falhas.push(...xs.map((p) => p.id));
	}));
	if (falhas.length || mortos.length) await rpc("avisos_falhou", {
		p_ids: falhas,
		p_mortos: mortos
	});
	return {
		eventos: x.eventos.length,
		avisos: novos.length,
		entregues,
		falhas: falhas.length
	};
}
// servidor/funcao.ts
const SITE = "https://frota.grupoeletrofer.com/";
const json = (b, status = 200) => new Response(JSON.stringify(b), {
	status,
	headers: { "Content-Type": "application/json" }
});
const chave = () => {
	try {
		return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "").default;
	} catch {
		return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
	}
};
Deno.serve(async (req) => {
	try {
		if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
		const sb = createClient(Deno.env.get("SUPABASE_URL"), chave(), { auth: { persistSession: false } });
		const rpc = async (nome, args) => {
			const { data, error } = await sb.rpc(nome, args);
			if (error) throw new Error(`${nome}: ${error.message}`);
			return data;
		};
		const { dia, tarde, pagar } = await req.json().catch(() => ({}));
		const r = await rodar(rpc, req.headers.get("x-segredo"), dia === true ? "dia" : tarde === true ? "tarde" : pagar === true ? "pagar" : null, SITE);
		return r ? json(r) : json({ erro: "Não autorizado." }, 401);
	} catch (e) {
		console.error(e);
		return json({ erro: "Falha ao processar os avisos." }, 500);
	}
});
