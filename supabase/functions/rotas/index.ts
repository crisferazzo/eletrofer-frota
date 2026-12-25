// Gerado por "npm run funcao" a partir de servidor/ e src/dominio/. Não edite aqui.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
// src/dominio/rota.ts
/** Polilinha codificada com 5 casas, o formato que a openrouteservice e a TomTom usam. */
function codifica(ps) {
	let a = 0, b = 0, s = "";
	const um = (n) => {
		let v = n < 0 ? ~(n << 1) : n << 1;
		while (v >= 32) {
			s += String.fromCharCode((32 | v & 31) + 63);
			v >>= 5;
		}
		s += String.fromCharCode(v + 63);
	};
	for (const [la, lo] of ps) {
		const x = Math.round(la * 1e5), y = Math.round(lo * 1e5);
		um(x - a);
		um(y - b);
		a = x;
		b = y;
	}
	return s;
}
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
/** Menos pontos, mesma forma (Douglas-Peucker). */
function simplifica(ps, tolKm) {
	if (ps.length < 3) return ps;
	const fica = new Uint8Array(ps.length), pilha = [[0, ps.length - 1]];
	fica[0] = fica[ps.length - 1] = 1;
	while (pilha.length) {
		const [i, f] = pilha.pop();
		let pior = tolKm, m = -1;
		for (let k = i + 1; k < f; k++) {
			const { km } = noTrecho(ps[k], ps[i], ps[f]);
			if (km > pior) {
				pior = km;
				m = k;
			}
		}
		if (m > 0) {
			fica[m] = 1;
			pilha.push([i, m], [m, f]);
		}
	}
	return ps.filter((_, i) => fica[i]);
}
/** Cabe no aparelho e no banco: afrouxa a tolerância até ficar com no máximo este tanto de pontos. */
function enxuga(ps, max = 1500) {
	for (let t = .01;; t *= 1.7) {
		const r = simplifica(ps, t);
		if (r.length <= max) return r;
	}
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
/** O pedaço que falta, começando na posição atual sobre a rota. */
function restante(ps, p) {
	const { indice: i } = onde(ps, p), { t } = noTrecho(p, ps[i], ps[i + 1]), a = ps[i], b = ps[i + 1];
	return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ...ps.slice(i + 1)];
}
// servidor/rotas.ts
/** Erro com texto pronto para a tela. */
var Aviso = class extends Error {
	status;
	constructor(m, status = 400) {
		super(m);
		this.status = status;
	}
};
const HEIGIT = "https://api.heigit.org";
const UF = {
	AC: "Acre",
	AL: "Alagoas",
	AP: "Amapá",
	AM: "Amazonas",
	BA: "Bahia",
	CE: "Ceará",
	DF: "Distrito Federal",
	ES: "Espírito Santo",
	GO: "Goiás",
	MA: "Maranhão",
	MT: "Mato Grosso",
	MS: "Mato Grosso do Sul",
	MG: "Minas Gerais",
	PA: "Pará",
	PB: "Paraíba",
	PR: "Paraná",
	PE: "Pernambuco",
	PI: "Piauí",
	RJ: "Rio de Janeiro",
	RN: "Rio Grande do Norte",
	RS: "Rio Grande do Sul",
	RO: "Rondônia",
	RR: "Roraima",
	SC: "Santa Catarina",
	SP: "São Paulo",
	SE: "Sergipe",
	TO: "Tocantins"
};
const plano = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const siglaDe = (estado) => Object.entries(UF).find(([, n]) => plano(n) === plano(estado))?.[0];
async function photon(q, soCidade, chave, buscar) {
	const r = await buscar(`${HEIGIT}/photon/v1/api?` + new URLSearchParams({
		q,
		limit: "6",
		countrycode: "BR",
		...soCidade ? { layer: "city" } : {}
	}), {
		headers: { Authorization: chave },
		signal: AbortSignal.timeout(12e3)
	}).catch(() => null);
	if (!r?.ok) {
		console.error("photon", r?.status);
		throw recusa(r?.status);
	}
	return (await r.json()).features ?? [];
}
const recusa = (s) => s === 401 || s === 403 ? new Aviso("A chave da openrouteservice não foi aceita. Avise o administrador.", 502) : s === 429 ? new Aviso("O limite de consultas de rota foi atingido. Tente de novo mais tarde.", 429) : new Aviso("O serviço de rotas não respondeu. Tente de novo em instantes.", 502);
/** "Registro, SP" procura só cidades daquele estado; o resto procura também ruas e bairros. */
async function localizar(texto, chave, buscar = fetch) {
	const m = /^(.+?)[\s,/-]+([a-z]{2})$/i.exec(texto.trim()), estado = m && UF[m[2].toUpperCase()], pedaco = estado ? m[1].trim() : texto.trim(), q = estado ? `${pedaco}, ${estado}` : pedaco;
	const cidade = !/[,\d]/.test(pedaco);
	const certos = (fs) => fs.filter((f) => !estado || plano(f.properties.state) === plano(estado));
	let fs = [];
	if (cidade) fs = certos(await photon(q, true, chave, buscar)).filter((f) => plano(f.properties.name) === plano(pedaco));
	if (!fs.length) fs = certos(await photon(q, false, chave, buscar));
	if (!fs.length) throw new Aviso(`Não encontrei "${texto.trim()}". Escreva a cidade e o estado, como "Londrina, PR".`, 404);
	const f = cidade && fs.find((x) => x.properties.osm_value !== "municipality") || fs[0], p = f.properties, [lon, lat] = f.geometry.coordinates;
	return {
		nome: [p.type === "city" || !p.city ? p.name : [p.name ?? p.street, p.city].filter(Boolean).join(", "), siglaDe(p.state) ?? p.state].filter(Boolean).join(", "),
		ponto: [lat, lon]
	};
}
const TERRA = /* @__PURE__ */ new Set([
	2,
	8,
	10,
	11,
	12,
	15,
	17
]);
/** As rodovias em que a rota mais anda. */
function vias(r) {
	const km = /* @__PURE__ */ new Map();
	for (const s of r.segments ?? []) for (const x of s.steps ?? []) for (const [, a, n] of String(x.name ?? "").matchAll(/\b([A-Z]{2,3})[- ]?(\d{3})\b/g)) km.set(`${a}-${n}`, (km.get(`${a}-${n}`) ?? 0) + x.distance);
	return [...km].filter(([, m]) => m > r.summary.distance * .08).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n).join(", ");
}
const soma = (e, vale) => (e?.summary ?? []).filter((x) => vale(x.value)).reduce((s, x) => s + x.distance, 0) / 1e3;
async function calcularRotas(origem, destino, c, chave, buscar = fetch) {
	const [a, b] = await Promise.all([localizar(origem, chave, buscar), localizar(destino, chave, buscar)]);
	if (distKm(a.ponto, b.ponto) < .5) throw new Aviso("A saída e o destino são o mesmo lugar.");
	const restricoes = {
		...c.altura_m && { height: +c.altura_m },
		...c.largura_m && { width: +c.largura_m },
		...c.comprimento_m && { length: +c.comprimento_m },
		...c.peso_kg && { weight: c.peso_kg / 1e3 }
	};
	const status = [];
	const pedir = async (nome, preference, evitar) => {
		const r = await buscar(`${HEIGIT}/openrouteservice/v2/directions/driving-hgv/json`, {
			method: "POST",
			signal: AbortSignal.timeout(2e4),
			headers: {
				Authorization: chave,
				"Content-Type": "application/json"
			},
			body: JSON.stringify({
				coordinates: [a, b].map((x) => [x.ponto[1], x.ponto[0]]),
				radiuses: [5e3, 5e3],
				preference,
				language: "pt",
				units: "m",
				extra_info: ["tollways", "surface"],
				options: {
					vehicle_type: "hgv",
					avoid_features: ["ferries", ...evitar],
					...Object.keys(restricoes).length && { profile_params: { restrictions: restricoes } }
				}
			})
		}).catch(() => null);
		if (!r?.ok) {
			status.push(r?.status ?? 0);
			console.error("directions", nome, r?.status, (await r?.text().catch(() => ""))?.slice(0, 300));
			return null;
		}
		const x = (await r.json()).routes?.[0];
		if (!x?.geometry) {
			status.push(404);
			return null;
		}
		const kmPedagio = Math.round(soma(x.extras?.tollways, (v) => v > 0) * 10) / 10;
		return {
			nome,
			vias: vias(x),
			km: Math.max(1, Math.round(x.summary.distance / 1e3)),
			minutos: Math.max(1, Math.round(x.summary.duration / 60)),
			temPedagio: kmPedagio > 0,
			kmPedagio,
			kmTerra: Math.round(soma(x.extras?.surface, (v) => TERRA.has(v))),
			pedagio: null,
			linha: codifica(enxuga(decodifica(x.geometry)))
		};
	};
	const [principal, livre, curta] = await Promise.all([
		pedir("Principal", "recommended", []),
		pedir("Sem pedágio", "recommended", ["tollways"]),
		pedir("Mais curta", "shortest", [])
	]);
	const igual = (x, y) => Math.abs(x.km - y.km) <= Math.max(2, y.km * .01) && Math.abs(x.minutos - y.minutos) <= Math.max(3, y.minutos * .02);
	const rotas = principal ? [principal] : [];
	if (livre && !livre.temPedagio && !rotas.some((x) => igual(livre, x))) rotas.push(livre);
	if (curta && !rotas.some((x) => igual(curta, x)) && curta.kmTerra <= 2 && (!rotas[0] || curta.minutos <= rotas[0].minutos * 1.25)) rotas.push(curta);
	if (!rotas.length) {
		const ruim = status.find((s) => s === 401 || s === 403 || s === 429);
		throw ruim || !status.some((s) => s === 404 || s === 400) ? recusa(ruim) : new Aviso("Não achei caminho para este caminhão entre esses lugares. Confira as medidas dele no cadastro.", 404);
	}
	return {
		de: a.nome,
		para: b.nome,
		rotas,
		semMedidas: !(c.altura_m && c.largura_m && c.comprimento_m && c.peso_kg)
	};
}
async function postosDoMapa(linha, chave, buscar = fetch) {
	const ps = simplifica(decodifica(linha), .06), partes = [[]];
	let km = 0;
	ps.forEach((p, i) => {
		const passo = i ? distKm(ps[i - 1], p) : 0;
		if (km + passo > 440) {
			partes.push([ps[i - 1]]);
			km = 0;
		}
		km += passo;
		partes.at(-1).push(p);
	});
	const achados = (await Promise.all(partes.filter((x) => x.length > 1).slice(0, 10).map(async (x) => {
		const r = await buscar(`${HEIGIT}/openpoiservice/v0/pois`, {
			method: "POST",
			signal: AbortSignal.timeout(2e4),
			headers: {
				Authorization: chave,
				"Content-Type": "application/json"
			},
			body: JSON.stringify({
				request: "pois",
				geometry: {
					geojson: {
						type: "LineString",
						coordinates: x.map(([la, lo]) => [lo, la])
					},
					buffer: 300
				},
				filters: { category_ids: [596] },
				limit: 400
			})
		}).catch(() => null);
		if (!r?.ok) {
			console.error("pois", r?.status, (await r?.text().catch(() => ""))?.slice(0, 300));
			return [];
		}
		return (await r.json()).features ?? [];
	}))).flat().map((f) => {
		const t = f.properties?.osm_tags ?? {}, [lo, la] = f.geometry.coordinates;
		return [
			String(t.name ?? t.brand ?? t.operator ?? "Posto").slice(0, 60),
			Math.round(la * 1e5) / 1e5,
			Math.round(lo * 1e5) / 1e5
		];
	});
	const r = [];
	for (const p of achados.sort((a, b) => +(a[0] === "Posto") - +(b[0] === "Posto"))) if (!r.some((x) => distKm([x[1], x[2]], [p[1], p[2]]) < 1.5)) r.push(p);
	return r.slice(0, 300);
}
const CAUSA = {
	2: ["acidente", "Acidente"],
	3: ["obra", "Obra na pista"],
	4: ["obra", "Pista estreita"],
	5: ["bloqueio", "Pista bloqueada"],
	6: ["risco", "Pista escorregadia"],
	8: ["risco", "Fogo na pista"],
	9: ["risco", "Trecho perigoso"],
	10: ["risco", "Objeto na pista"],
	11: ["risco", "Animal na pista"],
	12: ["risco", "Pessoas na pista"],
	13: ["risco", "Veículo quebrado"],
	17: ["risco", "Tempo ruim"],
	18: ["risco", "Pouca visibilidade"],
	19: ["risco", "Chuva forte"]
};
const TIPO = {
	ROAD_CLOSURE: ["bloqueio", "Pista bloqueada"],
	ROAD_WORK: ["obra", "Obra na pista"],
	JAM: ["lento", "Trânsito lento"]
};
/** Consulta de momento. Os termos da TomTom não deixam guardar a resposta: ela só passa por aqui até a tela. */
async function verTransito(linha, pos, c, chave, buscar = fetch) {
	let ps = decodifica(linha);
	if (pos) ps = restante(ps, pos);
	if (ps.length < 2 || ps.some(([la, lo]) => !(Math.abs(la) <= 90 && Math.abs(lo) <= 180))) throw new Aviso("Rota inválida.");
	ps = enxuga(ps, 1e3);
	const [a, b] = [ps[0], ps.at(-1)].map((p) => p.map((n) => n.toFixed(5)).join(","));
	const r = await buscar(`https://api.tomtom.com/routing/1/calculateRoute/${a}:${b}/json?${new URLSearchParams({
		key: chave,
		traffic: "true",
		travelMode: "truck",
		vehicleCommercial: "true",
		sectionType: "traffic",
		reconstructionMode: "track",
		...c.altura_m && { vehicleHeight: String(c.altura_m) },
		...c.largura_m && { vehicleWidth: String(c.largura_m) },
		...c.comprimento_m && { vehicleLength: String(c.comprimento_m) },
		...c.peso_kg && { vehicleWeight: String(Math.round(c.peso_kg)) }
	})}`, {
		method: "POST",
		signal: AbortSignal.timeout(2e4),
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			encodedPolyline: codifica(ps),
			encodedPolylinePrecision: 5
		})
	}).catch(() => null);
	if (!r?.ok) {
		console.error("tomtom", r?.status, (await r?.text().catch(() => ""))?.slice(0, 300));
		throw new Aviso(r?.status === 429 || r?.status === 403 ? "O limite de alertas do mês acabou ou a chave não foi aceita." : "Não consegui ver os alertas agora.", 502);
	}
	const rota = (await r.json()).routes?.[0], pontos = (rota?.legs ?? []).flatMap((l) => (l.points ?? []).map((p) => [p.latitude, p.longitude])), ac = [0];
	for (let i = 1; i < pontos.length; i++) ac.push(ac[i - 1] + distKm(pontos[i - 1], pontos[i]));
	const alertas = (rota?.sections ?? []).filter((s) => s.sectionType === "TRAFFIC" && pontos[s.startPointIndex]).map((s) => {
		const causas = (s.tec?.causes ?? []).map((x) => CAUSA[x.mainCauseCode]).filter(Boolean);
		const [tipo, titulo] = causas.find((x) => x[0] === "acidente") ?? (s.simpleCategory === "ROAD_CLOSURE" ? TIPO.ROAD_CLOSURE : void 0) ?? causas[0] ?? TIPO[s.simpleCategory] ?? ["risco", "Atenção no trecho"];
		return {
			tipo,
			titulo,
			km: Math.round(ac[s.startPointIndex]),
			atraso: Math.round((s.delayInSeconds ?? 0) / 60),
			ponto: pontos[s.startPointIndex]
		};
	}).filter((x) => x.tipo !== "lento" || x.atraso >= 3).sort((x, y) => x.km - y.km).slice(0, 30);
	return {
		atraso: Math.round((rota?.summary?.trafficDelayInSeconds ?? 0) / 60),
		alertas
	};
}
// servidor/funcao-rotas.ts
const cors = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};
const json = (b, status = 200) => new Response(JSON.stringify(b), {
	status,
	headers: {
		...cors,
		"Content-Type": "application/json",
		"Cache-Control": "no-store"
	}
});
const texto = (x) => typeof x === "string" && x.trim().length > 2 && x.length < 160;
/** Cota por pessoa e por dia, contada no banco: uma conta sozinha não gasta o plano gratuito da frota inteira. */
const podeUsar = async (sb, acao) => {
	const { data, error } = await sb.rpc("usar_rotas", { p_acao: acao });
	if (error) throw new Error("usar_rotas: " + error.message);
	if (data !== true) throw new Aviso("Você chegou ao limite de consultas de hoje. Tente de novo amanhã.", 429);
};
const linhaBoa = (x) => typeof x === "string" && x.length >= 4 && x.length <= 24e3;
Deno.serve(async (req) => {
	if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
	try {
		if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
		const x = await req.json().catch(() => ({}));
		const sb = createClient(Deno.env.get("SUPABASE_URL"), req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY"), {
			auth: { persistSession: false },
			global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }
		});
		if (x.acao === "postos") {
			const { data: papel } = await sb.rpc("meu_acesso"), chave = Deno.env.get("ORS_API_KEY")?.trim();
			if (!papel?.length) return json({ erro: "Sem acesso." }, 403);
			if (!linhaBoa(x.linha)) return json({ erro: "Rota inválida." }, 400);
			if (!chave) return json({ postos: [] });
			await podeUsar(sb, "postos");
			return json({ postos: await postosDoMapa(x.linha, chave) });
		}
		const { data: c } = await sb.from("caminhoes").select("altura_m,largura_m,comprimento_m,peso_kg").eq("id", String(x.caminhao_id ?? "")).maybeSingle();
		if (!c) return json({ erro: "Caminhão não encontrado para o seu acesso." }, 403);
		if (x.acao === "alertas") {
			const chave = Deno.env.get("TOMTOM_API_KEY")?.trim();
			if (!chave) return json({ ligado: false });
			const pos = Array.isArray(x.pos) && x.pos.length === 2 && x.pos.every(Number.isFinite) ? x.pos : null;
			if (!linhaBoa(x.linha)) return json({ erro: "Rota inválida." }, 400);
			await podeUsar(sb, "alertas");
			return json({
				ligado: true,
				...await verTransito(x.linha, pos, c, chave)
			});
		}
		const chave = Deno.env.get("ORS_API_KEY")?.trim();
		if (!chave) return json({ erro: "As rotas ainda não foram ligadas. Falta a chave da openrouteservice." }, 503);
		if (!texto(x.origem) || !texto(x.destino)) return json({ erro: "Informe a saída e o destino." }, 400);
		await podeUsar(sb, "rotas");
		return json(await calcularRotas(x.origem, x.destino, c, chave));
	} catch (e) {
		if (e instanceof Aviso) return json({ erro: e.message }, e.status);
		console.error(e);
		return json({ erro: "Não foi possível calcular as rotas." }, 500);
	}
});
