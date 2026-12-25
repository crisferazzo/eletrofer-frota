# Recria em 3D os ícones escolhidos. Grade de 24, como no app: x para a direita, y para baixo, z na direção de quem olha.
import bpy, sys, math, os
from mathutils import Vector, Matrix
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union
saida, tam, am = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); so = sys.argv[4].split(',') if len(sys.argv) > 4 and sys.argv[4] else None; TEMA = sys.argv[5] if len(sys.argv) > 5 else ''
S = bpy.context.scene

def limpa():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def cor(h):
    c = [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1,)
CORES = { # de cima para baixo, com a virada de tom do estilo
 'laranja': ('#ffa23a', '#ff6a2b', '#f0386b'), 'amarelo': ('#ffd94a', '#ffbd2e', '#ff8f3d'), 'azul': ('#35b6ff', '#1f86f0', '#4a52e0'), 'roxo': ('#a98bff', '#7d5cf0', '#5a35c8'),
 'branco': ('#fbf9ff', '#ebe6f8', '#c9bbec'), 'cinza': ('#d9d6e6', '#b9b3cc', '#9187b0'), 'escuro': ('#55496e', '#3a2f54', '#2a1c48'), 'verde': ('#6fe07a', '#2fbf62', '#119a72'), 'rosa': ('#ff6f9c', '#f5316f', '#c81c78'), 'vidro': ('#9be8ff', '#4cc4ff', '#2f8df5'), 'aco': ('#eceaf4', '#c4c0d6', '#9a92b8'), 'traco': ('#a79fc4', '#8f86b3', '#7a6fa6')}
CORES.update(cifra=CORES['laranja'], glifo=CORES['branco'], faixa=CORES['branco'])
# Variações contidas. O: laranja da marca, T: laranja claro, W: branco, X: laranja fundo, K: neutro principal, S: neutro claro, G: neutro médio
TONS = {
 'laranja': dict(O=('#f7763c', '#e4551b', '#c43e10'), T=('#ffd9c4', '#ffc3a4', '#f5a57e'), W=('#ffffff', '#faf6f3', '#e6dcd5'), X=('#a3370f', '#842a0a', '#662007')),
 'claro': dict(O=('#f7763c', '#e4551b', '#c43e10'), K=('#5b5b64', '#43434b', '#303037'), S=('#f4f4f6', '#e0e0e5', '#c3c3cb'), G=('#a9a9b3', '#8f8f9a', '#767681')),
 'escuro': dict(O=('#ff8a50', '#f56a2c', '#dd4f16'), K=('#f3f3f5', '#dadade', '#b4b4bd'), S=('#77777f', '#5e5e67', '#4a4a52'), G=('#a5a5ae', '#8b8b95', '#73737d')),
 'sel': dict(O=('#ffffff', '#fbf5f1', '#ecdcd2'), T=('#ffdccb', '#ffc8ae', '#f8b190'), W=('#d9531f', '#c0420f', '#a33409'), X=('#ffcdb5', '#fbb798', '#ef9f7b'))}
TONS['mono-claro'] = {**TONS['claro'], 'O': ('#8f8f99', '#75757f', '#5f5f69')}; TONS['mono-escuro'] = {**TONS['escuro'], 'O': ('#a5a5ae', '#8b8b95', '#73737d')}
_l = dict(laranja='O', amarelo='O', azul='O', roxo='O', branco='W', cinza='T', escuro='X', verde='O', rosa='T', vidro='W', aco='T', traco='T', cifra='W', glifo='O', faixa='W')
_n = dict(laranja='O', amarelo='O', azul='K', roxo='K', branco='S', cinza='G', escuro='K', verde='O', rosa='O', vidro='S', aco='S', traco='G', cifra='S', glifo='K', faixa='S')
PAPEL = {'l': dict(painel=dict(azul='T', roxo='T'), rota=dict(azul='T', branco='O'), simular=dict(escuro='O', azul='W', laranja='W', rosa='W', verde='W'), dinheiro=dict(verde='T'), outros=dict(branco='T', traco='O'), acerto=dict(traco='T'),
   data=dict(escuro='O'), clientes=dict(amarelo='W', laranja='W'), viagem=dict(aco='T', amarelo='T', vidro='X'), volante=dict(escuro='O', laranja='W'), mecanica=dict(laranja='T', amarelo='W', aco='T'), combustivel=dict(rosa='O'), ajustes=dict(cinza='O', azul='W'), pneus=dict(escuro='O', aco='W', laranja='O')),
 'n': dict(painel=dict(amarelo='K'), rota=dict(laranja='K', azul='O'), simular=dict(azul='S', rosa='S', verde='S'), dinheiro=dict(amarelo='K', laranja='G'), outros=dict(cifra='S', branco='K', azul='G'), data=dict(aco='K'), clientes=dict(aco='G', laranja='S'), viagem=dict(laranja='K', faixa='O', vidro='G', escuro='G', aco='S'), mecanica=dict(amarelo='S', escuro='S'), combustivel=dict(laranja='K', escuro='G'), ajustes=dict(cinza='K', azul='O'), pedagio=dict(amarelo='K', escuro='K'))}
SEL = dict(data=dict(branco='T', aco='W', escuro='W'), viagem=dict(branco='T', vidro='W', escuro='O', aco='W', amarelo='O'), recolhe=dict(branco='T', laranja='W'), abre=dict(branco='T', laranja='W'))
# Materiais de verdade, em cores naturais. (cor, metal, aspereza, verniz, textura, escala, força)
REAL = dict(aco=('#c9cbd0', 1, .3, 0, 'escova', 1, .1), latao=('#d2ab66', 1, .3, 0, 'escova', 1, .08), ferro=('#a3a8af', 1, .42, 0, 'escova', 1, .12), borracha=('#54565c', 0, .72, 0, 'grao', 9, .12), couro=('#8a5a3c', 0, .5, .12, 'couro', 2.6, .5), courinho=('#454046', 0, .52, .1, 'couro', 3, .45),
 papel=('#f3ead9', 0, .85, 0, 'fibra', 5, .12), madeira=('#b98a5b', 0, .5, .15, 'madeira', 1, .12), petroleo=('#3f6f86', 0, .34, .7, '', 1, 0), terracota=('#bd6246', 0, .36, .6, '', 1, 0), creme=('#efe6d8', 0, .36, .6, '', 1, 0), mostarda=('#d3a24a', 0, .36, .6, '', 1, 0), salvia=('#7c9674', 0, .36, .6, '', 1, 0),
 vidro=('#7fa6b8', .1, .08, 1, '', 1, 0), tinta=('#3b4550', 0, .5, .1, '', 1, 0), asfalto=('#8d9096', 0, .85, 0, 'grao', 5, .5), farol=('#f2d694', 0, .2, 1, '', 1, 0))
USA = dict(painel=dict(laranja='terracota', azul='petroleo', roxo='salvia', amarelo='mostarda'), rota=dict(laranja='asfalto', azul='terracota', branco='creme'), simular=dict(escuro='ferro', azul='creme', laranja='terracota', rosa='creme', verde='creme', glifo='tinta'),
 dinheiro=dict(amarelo='latao', laranja='latao', cifra='latao', verde='salvia'), outros=dict(branco='papel', azul='petroleo', traco='tinta', laranja='terracota', cifra='creme'), acerto=dict(azul='madeira', branco='papel', verde='salvia', traco='tinta'),
 data=dict(branco='papel', laranja='terracota', aco='aco', escuro='tinta'), clientes=dict(branco='papel', azul='couro', aco='latao', amarelo='creme', laranja='creme'), viagem=dict(laranja='petroleo', branco='creme', vidro='vidro', escuro='borracha', aco='aco', amarelo='farol', faixa='creme'),
 volante=dict(escuro='couro', aco='aco', laranja='latao'), mecanica=dict(aco='aco', laranja='madeira', amarelo='couro', azul='ferro', escuro='borracha'), combustivel=dict(escuro='borracha', laranja='terracota', vidro='vidro', faixa='creme', rosa='aco'),
 ajustes=dict(cinza='aco', azul='latao'), recolhe=dict(branco='aco', roxo='petroleo', laranja='terracota'), pedagio=dict(cinza='aco', escuro='borracha', amarelo='farol', branco='creme', laranja='terracota'), pneus=dict(escuro='borracha', aco='aco', traco='ferro', laranja='latao')); USA['abre'] = USA['recolhe']
def real(q):
    if q in MAT: return MAT[q]
    c, me, ru, co_, tx, es, fo = REAL[q]; m = bpy.data.materials.new(q); m.use_nodes = True; t = m.node_tree; N = t.nodes; L = t.links.new; b = N['Principled BSDF']
    b.inputs['Metallic'].default_value = me; b.inputs['Roughness'].default_value = ru; b.inputs['Coat Weight'].default_value = co_ * .5; b.inputs['Coat Roughness'].default_value = .12; b.inputs['Base Color'].default_value = cor(c)
    if tx:
        o = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); L(o.outputs['Object'], mp.inputs[0]); mp.inputs['Scale'].default_value = dict(escova=(.35, 9, 3), madeira=(2.4, .35, 1)).get(tx, (es, es, es))
        if tx == 'couro': x = N.new('ShaderNodeTexVoronoi'); x.feature = 'SMOOTH_F1'; x.inputs['Scale'].default_value = 1; x.inputs['Smoothness'].default_value = .35; s = x.outputs['Distance']
        else: x = N.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = 1; x.inputs['Detail'].default_value = 5; x.inputs['Distortion'].default_value = 1.2 if tx == 'madeira' else 0; s = x.outputs[0]
        L(mp.outputs[0], x.inputs['Vector']); r = N.new('ShaderNodeValToRGB'); h = cor(c); k = dict(escova=.72, madeira=.5, couro=.8, fibra=.93, grao=.68)[tx]
        r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .65; r.color_ramp.elements[0 if tx != 'couro' else 1].color = tuple(v * k for v in h[:3]) + (1,); r.color_ramp.elements[1 if tx != 'couro' else 0].color = tuple(min(1, v * 1.08) for v in h[:3]) + (1,)
        L(s, r.inputs[0]); L(r.outputs[0], b.inputs['Base Color']); u = N.new('ShaderNodeBump'); u.inputs['Strength'].default_value = fo; u.inputs['Distance'].default_value = .25; u.invert = tx == 'couro'; L(s, u.inputs['Height']); L(u.outputs[0], b.inputs['Normal'])
    MAT[q] = m; return m
MAT = {}
def mat(n):
    if TEMA == 'real': return real(USA[nome][n])
    if n in MAT: return MAT[n]
    m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']
    g = t.nodes.new('ShaderNodeTexCoord'); sx = t.nodes.new('ShaderNodeSeparateXYZ'); r = t.nodes.new('ShaderNodeValToRGB'); mp = t.nodes.new('ShaderNodeMapRange')
    t.links.new(g.outputs['Generated'], sx.inputs[0]); t.links.new(sx.outputs['Y'], r.inputs[0])
    k = 'l' if TEMA in ('laranja', 'sel') else 'n'; a, c, d = TONS[TEMA][(TEMA == 'sel' and SEL.get(nome, {}).get(n)) or PAPEL[k].get(nome, {}).get(n) or (_l if k == 'l' else _n)[n]] if TEMA else CORES[n]; e = r.color_ramp.elements; e[0].position = .02; e[0].color = cor(d); e[1].position = .95; e[1].color = cor(a); x = e.new(.5); x.color = cor(c)
    # Borda levemente lilás, que dá o ar macio
    lw = t.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = .25; mx = t.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'SOFT_LIGHT'
    ml = t.nodes.new('ShaderNodeMath'); ml.operation = 'MULTIPLY'; ml.inputs[1].default_value = .5; t.links.new(lw.outputs['Facing'], ml.inputs[0]); t.links.new(ml.outputs[0], mx.inputs['Factor'])
    t.links.new(r.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = cor('#ffffff' if TEMA else '#e6c8ff'); t.links.new(mx.outputs[2], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .28 if n in ('vidro', 'aco') else .42; b.inputs['Subsurface Weight'].default_value = .12; b.inputs['Subsurface Radius'].default_value = (.8, .4, .5); b.inputs['Coat Weight'].default_value = .08 if TEMA else .18; b.inputs['Coat Roughness'].default_value = .3
    MAT[n] = m; return m
raiz = None
def poe(o, m, z=0):
    o.data.materials.append(mat(m)); o.parent = raiz; o.location.z += z; return o
P = lambda x, y, z=0: Vector((x - 12, 12 - y, z))
def arred(ps, r):
    """Cantos arredondados de um polígono na grade de 24. r pode ser lista."""
    n = len(ps); out = []
    for i, p in enumerate(ps):
        a, p, c = Vector(ps[i - 1]), Vector(p), Vector(ps[(i + 1) % n]); q = r[i] if isinstance(r, (list, tuple)) else r
        u, v = a - p, c - p; k = min(q, u.length * .5, v.length * .5)
        if k < .01: out.append(p); continue
        ang = u.angle(v); t = min(k / math.tan(ang / 2) if ang < math.pi - .01 else k, u.length * .5, v.length * .5)
        p0, p1 = p + u.normalized() * t, p + v.normalized() * t; h = 4 / 3 * math.tan((math.pi - ang) / 4) * t * math.tan(ang / 2)
        c0, c1 = p0 + (p - p0).normalized() * h * 1, p1 + (p - p1).normalized() * h * 1
        for s in range(13): s /= 12; out.append(p0 * (1 - s) ** 3 + c0 * 3 * s * (1 - s) ** 2 + c1 * 3 * s * s * (1 - s) + p1 * s ** 3)
    return out
def poli(contornos):
    a = Polygon([(p[0], p[1]) for p in contornos[0]]).buffer(0)
    for h in contornos[1:]: a = a.difference(Polygon([(p[0], p[1]) for p in h]).buffer(0))
    return a
def chapa(contornos, m, esp=2, bis=.6, z=0, corta=None):
    """Placa macia: o contorno encolhe o tamanho da borda e a borda redonda o devolve, sem dobras."""
    a = contornos if hasattr(contornos, 'area') else poli(contornos)
    if corta is not None: a = a.intersection(corta)
    a = a.buffer(.35, 24).buffer(-.35 - bis - .12, 24).buffer(.12, 24)
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; c.extrude = max(0, esp / 2 - bis); c.bevel_depth = bis; c.bevel_resolution = 10
    for g in (a.geoms if isinstance(a, MultiPolygon) else [a]):
        for r in [g.exterior, *g.interiors]:
            r = r.simplify(.004); n = max(24, int(r.length / .12)); ps = [r.interpolate(k / n, normalized=True) for k in range(n)]
            s = c.splines.new('POLY'); s.points.add(n - 1); s.use_cyclic_u = True
            for k, p in enumerate(ps): s.points[k].co = (p.x - 12, 12 - p.y, 0, 1)
    o = bpy.data.objects.new('c', c); S.collection.objects.link(o)
    bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    import bmesh; b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=.002); b.to_mesh(me); b.free()
    q = bpy.data.objects.new('m', me); S.collection.objects.link(q); suave(q); return poe(q, m, z)
def suave(o, ang=40):
    me = o.data; me.materials.clear(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(ang)) if hasattr(me, 'set_sharp_from_angle') else None
def ret(x, y, w, h, r): return arred([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], r)
def circ(x, y, r, n=72): return [Vector((x + r * math.cos(i * math.tau / n), y + r * math.sin(i * math.tau / n))) for i in range(n)]
def tubo(ps, r, m, z=0, fecha=False):
    c = bpy.data.curves.new('t', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 10; c.use_fill_caps = True; s = c.splines.new('POLY'); s.points.add(len(ps) - 1); s.use_cyclic_u = fecha
    for i, p in enumerate(ps): s.points[i].co = (p[0] - 12, 12 - p[1], p[2] if len(p) > 2 else 0, 1)
    s.use_smooth = True; o = bpy.data.objects.new('t', c); S.collection.objects.link(o); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    import bmesh; b = bmesh.new(); b.from_mesh(me)
    if not fecha:
        for p in (ps[0], ps[-1]): bmesh.ops.create_uvsphere(b, u_segments=32, v_segments=20, radius=r, matrix=Matrix.Translation(P(*p)))
    b.to_mesh(me); q = bpy.data.objects.new('t', me); S.collection.objects.link(q); suave(q, 80); return poe(q, m, z)
def arco(x, y, r, a, b, n=24): return [(x + r * math.cos(math.radians(a + (b - a) * i / n)), y + r * math.sin(math.radians(a + (b - a) * i / n))) for i in range(n + 1)]
def bola(x, y, r, m, z=0, ez=1):
    import bmesh; b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=48, v_segments=32, radius=r); me = bpy.data.meshes.new('b'); b.to_mesh(me); o = bpy.data.objects.new('b', me); S.collection.objects.link(o); suave(o, 180); o.location = P(x, y); o.scale.z = ez; return poe(o, m, z)
def cifrao(x, y, h, r, m, z):
    k = h / 4; tubo(arco(x, y - k * .82, k * .95, -25, -270)[:] + arco(x, y + k * 1.08, k * .95, -90, 155), r, m, z); tubo([(x, y - 2.05 * k), (x, y - 2.45 * k)], r, m, z); tubo([(x, y + 2.3 * k), (x, y + 2.7 * k)], r, m, z)
def une(f, *a):
    """Funde as peças feitas por f em um objeto só: emendas somem e o gradiente atravessa o conjunto inteiro."""
    import bmesh; antes = set(o.name for o in raiz.children); f(*a); novos = [o for o in raiz.children if o.name not in antes]; m = novos[0].data.materials[0]; b = bmesh.new()
    for o in novos: o.data.transform(o.matrix_basis); b.from_mesh(o.data); bpy.data.objects.remove(o)
    me = bpy.data.meshes.new('u'); b.to_mesh(me); b.free(); o = bpy.data.objects.new('u', me); S.collection.objects.link(o)
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .05; s = o.modifiers.new('s', 'SMOOTH'); s.factor = .5; s.iterations = 8
    bpy.context.view_layer.update(); n = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    q = bpy.data.objects.new('u', n); S.collection.objects.link(q); suave(q, 180); n.materials.append(m); q.parent = raiz; return q
def dobra(ps, r, m, z=0):
    """Traço com cantos: um trecho por vez, com a mesma grossura até a dobra."""
    for a, b in zip(ps, ps[1:]): tubo([a, b], r, m, z)
def roda(x, y, r, z, esp=2.4):
    chapa([circ(x, y, r)], 'escuro', esp, .7, z); chapa([circ(x, y, r * .5)], 'aco', esp + .5, .3, z)
def seta(ps, r, m, z): tubo(ps, r, m, z)

def painel():
    for x, y, c in ((2.6, 2.6, 'laranja'), (12.7, 2.6, 'azul'), (2.6, 12.7, 'roxo'), (12.7, 12.7, 'amarelo')): chapa([ret(x, y, 8.7, 8.7, 2.3)], c, 4, 1.3)
def viagens():
    cam = [(6, 5)] + [(16.5, 5)] + arco(16.5, 8.5, 3.5, -90, 90) + [(7.5, 12)] + arco(7.5, 15.5, 3.5, -90, -270) + [(18.6, 19)]
    une(lambda: (tubo(cam, 1.35, 'laranja'), dobra([(16.8, 15.9), (20, 19), (16.8, 22.1)], 1.35, 'laranja')))
    bola(5.2, 5, 3.1, 'azul', .4, .75); bola(5.2, 5, 1.35, 'branco', 2.2, .7)
def simular():
    chapa([ret(1.8, 1.8, 20.4, 20.4, 4.4)], 'escuro', 3.6, 1.2)
    for x, y, c in ((3.9, 3.9, 'azul'), (12.5, 3.9, 'laranja'), (3.9, 12.5, 'rosa'), (12.5, 12.5, 'verde')): chapa([ret(x, y, 7.6, 7.6, 2)], c, 2.6, .8, 1.5)
    r, z = .62, 3; T = lambda *p: tubo(list(p), r, 'glifo', z)
    for par in (((5.9, 7.7), (9.5, 7.7)), ((7.7, 5.9), (7.7, 9.5))), (((14.5, 7.7), (18.1, 7.7)),), (((6.4, 15), (9, 17.6)), ((9, 15), (6.4, 17.6))), (((14.5, 15.2), (18.1, 15.2)), ((14.5, 17.5), (18.1, 17.5))): une(lambda: [T(*p) for p in par])
def receber():
    chapa([circ(10.7, 13.3, 9.2)], 'amarelo', 3.6, 1.1); chapa([circ(10.7, 13.3, 9.2), circ(10.7, 13.3, 7.3)[::-1]], 'laranja', 1.8, .55, 1.7); une(cifrao, 10.7, 13.2, 7.4, .85, 'cifra', 2.1)
    une(lambda: (tubo([(21.6, 2.4), (16.2, 7.8)], 1.35, 'verde', 3.4), dobra([(15.9, 3.4), (15.9, 8.1), (20.6, 8.1)], 1.35, 'verde', 3.4)))
def pagar():
    rolo = arred([(16.5, 2), (22.3, 2), (22.3, 8.6), (16.5, 8.6)], [.5, 2.6, 1.2, .5]); chapa([rolo], 'azul', 2.6, .9, -.9)
    base = [Vector((x, 20.6 + 1.25 * math.cos((x - 2.2) / 15.6 * math.tau * 3 + math.pi))) for x in [2.2 + 15.6 * i / 60 for i in range(60, -1, -1)]]
    topo = arred([(2.2, 20), (2.2, 1.8), (19.6, 1.8), (17.8, 6.5), (17.8, 20)], [0, 3, 1.4, 2, 0]); chapa([[p for p in topo] + base[1:-1]], 'branco', 2.6, .8)
    T = lambda c, *p: tubo(list(p), .62, c, 1.4); T('traco', (5.8, 6.1), (13.6, 6.1)); T('traco', (5.8, 10), (7.8, 10)); T('traco', (5.8, 13.9), (7.4, 13.9))
    chapa([circ(12.9, 13.6, 4)], 'laranja', 1.8, .6, 1.4); une(cifrao, 12.9, 13.55, 4, .48, 'cifra', 2.4)
def acertos():
    chapa([ret(1.8, 1.8, 20.4, 20.4, 4.6)], 'azul', 3.6, 1.2); chapa([ret(3.7, 3.7, 16.6, 16.6, 3)], 'branco', 1.8, .6, 1.5)
    for y in (8.6, 15.6): une(dobra, [(5.9, y), (7.4, y + 1.6), (10.3, y - 1.9)], .8, 'verde', 2.8); tubo([(13.2, y), (17.6, y)], .7, 'traco', 2.6)
def previsao():
    corpo = poli([ret(2, 3.4, 20, 18.8, 4.2)]); chapa(corpo, 'branco', 3.8, 1)
    chapa(corpo.buffer(.18), 'laranja', 4.5, .9, .05, poli([[(0, 0), (24, 0), (24, 9.8), (0, 9.8)]]))
    for x in (8, 16): tubo([(x, 1.7), (x, 5.9)], .95, 'aco', 2.5)
    une(lambda: (dobra([(8, 13.4), (9.6, 12.4), (9.6, 18.8)], .85, 'escuro', 2.2), dobra([(12.8, 12.5), (16.6, 12.5), (14.3, 18.8)], .85, 'escuro', 2.2)))
def clientes():
    chapa([ret(5.6, 2, 15.6, 20.4, 2.6)], 'branco', 3, .6, -1); chapa([ret(4.4, 1.8, 16.8, 20.4, 2.6)], 'azul', 2.6, .9, 1.1)
    for y in (6.4, 12, 17.6): tubo([(2.6, y), (6, y)], .85, 'aco', 2.1)
    bola(13.4, 9, 2.75, 'amarelo', 2.6, .8); chapa([arred([(8.4, 17.6), (8.6, 14.6), (13.4, 12.2), (18.2, 14.6), (18.4, 17.6)], [.9, 2.4, 4, 2.4, .9])], 'laranja', 2.6, .9, 2.6)
def caminhoes():
    chapa([ret(1.2, 4.2, 13, 13, 2)], 'laranja', 7.5, 1.1, 0); chapa([arred([(13.6, 7.4), (18.3, 7.4), (22.8, 12), (22.8, 17.2), (13.6, 17.2)], [.8, 1.9, 1.7, 1.5, .4])], 'branco', 6.8, 1.1, 0)
    chapa([arred([(15.4, 9), (17.8, 9), (20.7, 12.1), (15.4, 12.1)], [.6, 1, .6, .6])], 'vidro', 7.4, .3, 0); chapa([ret(1.4, 15.8, 21.4, 2.1, .9)], 'escuro', 7.2, .5, 0)
    chapa([ret(21.4, 14, 1.7, 1.5, .5)], 'amarelo', 5, .3, 1.2); tubo([(3.8, 8), (11.6, 8)], .55, 'faixa', 3.75)
    for x in (6.6, 17.6): roda(x, 18, 2.9, 2.8)
def motoristas():
    tubo(circ(12, 12, 8.6, 96), 1.85, 'escuro', 0, True); dentro = poli([circ(12, 12, 8.4)])
    raio = unary_union([poli([ret(2, 9.5, 20, 4.4, 1)]), poli([arred([(8.6, 12), (15.4, 12), (14.2, 22), (9.8, 22)], .4)]), poli([circ(12, 12, 4.6)])]).buffer(1.1, 24).buffer(-1.1, 24)
    chapa(raio, 'aco', 2.2, .8, .1, dentro); chapa([circ(12, 12, 3.4)], 'laranja', 2.6, 1.1, 1.1)
def oficinas():
    from shapely.affinity import rotate
    g = lambda p, a: rotate(p, a, origin=(12, 12)); R = lambda *k: poli([ret(*k)])
    a = 45 # chave de fenda atrás, cabo embaixo à esquerda
    chapa(g(unary_union([R(11.05, -1.4, 1.9, 14, .5), poli([arred([(10.5, -2.6), (13.5, -2.6), (13.1, 1.2), (10.9, 1.2)], .4)])]), a), 'aco', 1.7, .5, -1.5)
    cabo = unary_union([R(9.4, 12.6, 5.2, 12.8, 2.3), R(10.2, 11, 3.6, 3, .8)]); chapa(g(cabo, a), 'laranja', 4.6, 1.8, -1.5)
    for x in (10.3, 12.4): chapa(g(R(x, 16, 1.3, 7, .6), a), 'amarelo', 1.2, .25, .75)
    boca = poli([circ(12, 2.6, 5.3)]).difference(poli([arred([(10, -5), (14, -5), (14, 2.4), (12, 3.7), (10, 2.4)], .3)])); pe = poli([circ(12, 21.6, 3.1)])
    chapa(g(unary_union([boca, R(9.9, 6, 4.2, 14.8, .2), pe]).buffer(.9, 24).buffer(-.9, 24), -a), 'azul', 3, 1, 1.9); chapa(g(poli([circ(12, 21.7, 1.55)]), -a), 'escuro', .8, .25, 3.2)
def postos():
    tubo([(16, 17), (17.6, 17)] + arco(17.6, 18.4, 1.4, -90, 0, 8) + [(19, 18.6)] + arco(20.3, 18.6, 1.3, 180, 0, 14)[::1] + [(21.6, 8.2)] + arco(20.2, 7.6, 1.4, 0, -40, 6) + [(18.7, 4.6)], .8, 'escuro', 0)
    chapa([ret(2.6, 1.8, 13.4, 20, 3)], 'laranja', 5, 1.2); chapa([ret(1.4, 20.2, 15.8, 2.4, 1)], 'escuro', 6, .7); chapa([ret(5, 4.6, 8.6, 5.6, 1.3)], 'vidro', 2, .5, 1.9)
    tubo([(6.4, 15), (12.2, 15)], .7, 'faixa', 2.6); chapa([arred([(19.6, 7.6), (22.8, 8.4), (22.8, 13), (19.6, 13)], .7)], 'rosa', 2.2, .6)
def ajustes():
    ps = []; n = 8
    for i in range(n):
        for da, r in ((-16.5, 7.6), (-10, 10.6), (10, 10.6), (16.5, 7.6)): t = math.radians(i * 360 / n + da - 90); ps.append((12 + r * math.cos(t), 12 + r * math.sin(t)))
    chapa(poli([arred(ps, .4), circ(12, 12, 3.7)]).buffer(-1, 32).buffer(2, 32).buffer(-1, 32), 'cinza', 4, .75); chapa([circ(12, 12, 6), circ(12, 12, 3.4)[::-1]], 'azul', 2.6, .8, 1.5)
def recolher(abre=False):
    corpo = poli([ret(1.8, 3, 20.4, 18, 4.4)]); chapa(corpo, 'branco', 3.4, 1); chapa(corpo, 'roxo', 4, .8, .05, poli([[(0, 0), (9.2, 0), (9.2, 24), (0, 24)]]))
    x = [(14.2, 8.6), (17.4, 12), (14.2, 15.4)] if abre else [(17.2, 8.6), (14, 12), (17.2, 15.4)]; une(dobra, x, 1.05, 'laranja', 2.2)
def pedagio():
    for x in (6.2, 17.8): tubo([(x, 4), (x, 21)], 1.05, 'cinza', -1); chapa([ret(x - 2.8, 19.8, 5.6, 2.6, 1.1)], 'escuro', 5, .8, -1); bola(x, 3.4, 1.8, 'amarelo', -1)
    corpo = poli([ret(1, 6, 22, 9, 2.4)]); chapa(corpo, 'branco', 3, .9, .6)
    for x in (.2, 7.4, 14.6): chapa(corpo, 'laranja', 3.5, .7, .6, poli([[(x + 3.6, 4), (x + 7.4, 4), (x + 3.4, 17), (x - .4, 17)]]))
def pneus():
    tubo(circ(12, 12, 7.9, 96), 2.6, 'escuro', 0, True); chapa([circ(12, 12, 6.6)], 'aco', 2.2, .8, .3)
    une(lambda: [tubo(arco(12, 12, 4.3, a + 8, a + 62, 14), .55, 'traco', 1.5) for a in (180, 0)])
    chapa([circ(12, 12, 2.1)], 'laranja', 2, .7, 1.2)
D = dict(painel=painel, rota=viagens, simular=simular, dinheiro=receber, outros=pagar, acerto=acertos, data=previsao, clientes=clientes, viagem=caminhoes, volante=motoristas, mecanica=oficinas, combustivel=postos, ajustes=ajustes, recolhe=recolher, abre=lambda: recolher(True), pedagio=pedagio, pneus=pneus)
GIRO = dict(viagem=-24, combustivel=-20, pedagio=-14, mecanica=-6, rota=-10)

for nome, f in D.items():
    if so and nome not in so: continue
    limpa(); S = bpy.context.scene; MAT.clear(); raiz = bpy.data.objects.new('raiz', None); S.collection.objects.link(raiz); f()
    raiz.rotation_euler = (math.radians(8 if TEMA else 12), math.radians(GIRO.get(nome, -16) * (.6 if TEMA else 1)), 0); bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in raiz.children for c in o.bound_box]; mi = [min(p[i] for p in pts) for i in range(3)]; ma = [max(p[i] for p in pts) for i in range(3)]
    ca = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', ca); S.collection.objects.link(co); S.camera = co; ca.type = 'PERSP'; ca.lens = 110; ca.sensor_width = 36
    lado = max(ma[0] - mi[0], ma[1] - mi[1]) * 1.13; co.location = ((mi[0] + ma[0]) / 2, (mi[1] + ma[1]) / 2, lado * 110 / 36 + 2)
    def luz(l, tam_, w, c, alvo=(0, 0, 0)):
        d = bpy.data.lights.new('l', 'AREA'); d.size = tam_; d.energy = w; d.color = cor(c)[:3]; o = bpy.data.objects.new('l', d); S.collection.objects.link(o); o.location = l; o.rotation_euler = (Vector(alvo) - Vector(l)).to_track_quat('-Z', 'Y').to_euler()
    if TEMA: luz((-22, 26, 34), 24, 12500, '#ffffff'); luz((30, 4, 22), 26, 4200, '#ffffff'); luz((4, -30, 16), 24, 2200, '#ffffff')
    else: luz((-22, 26, 34), 22, 12500, '#fff6e8'); luz((30, 4, 22), 26, 5200, '#e2d4ff'); luz((4, -30, 16), 24, 3600, '#ffc4e6'); luz((0, 22, -20), 20, 1500, '#ffffff')
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = cor('#ffffff' if TEMA else '#f1ecff'); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    if TEMA == 'real': # céu em degradê, para o metal ter o que refletir
        T = w.node_tree; g = T.nodes.new('ShaderNodeTexCoord'); sx = T.nodes.new('ShaderNodeSeparateXYZ'); q = T.nodes.new('ShaderNodeValToRGB'); T.links.new(g.outputs['Generated'], sx.inputs[0]); ad = T.nodes.new('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; ad.inputs[1].default_value = .5; ad.inputs[2].default_value = .5
        T.links.new(sx.outputs['Y'], ad.inputs[0]); T.links.new(ad.outputs[0], q.inputs[0]); e = q.color_ramp.elements; e[0].position = .3; e[0].color = cor('#938b83'); e[1].position = .72; e[1].color = cor('#fffaf2'); x = e.new(.5); x.color = cor('#dedcd9'); T.links.new(q.outputs[0], T.nodes['Background'].inputs[0]); T.nodes['Background'].inputs[1].default_value = .75
    r = S.render; r.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = am; S.cycles.use_denoising = True; S.cycles.max_bounces = 6; r.film_transparent = True; r.resolution_x = r.resolution_y = tam; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'
    r.filepath = os.path.join(saida, nome + '.png'); bpy.ops.render.render(write_still=True); print('OK', nome, flush=True)
