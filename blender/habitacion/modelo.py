"""Habitación de la portada (EXPERIMENTAL, rama habitacion-3d): diorama de 4 × 4 m con la luz horneada.

    docker run --rm -v "${PWD}:/work" mi-coleccion-blender -P blender/habitacion/modelo.py

Distribución «C» acordada: ventana y escritorio (dos monitores en un brazo y PS5) en la pared izquierda,
silla Secretlab Gengar,
vitrina y pared de marcos en la de ladrillo, con el sofá debajo de los marcos; alfombra de Charizard
delante del sofá; expositor de PlayStation en la pared izquierda, delante, y mueble de TV.

Coordenadas (Blender, metros): suelo x∈[-2, 2], y∈[-2, 2]; pared de ladrillo en y = +2 (fondo), pared
de la ventana en x = -2 (izquierda); Z arriba. La cámara mira desde (+x, -y).

Todo lo opaco se une en una sola malla («Habitacion») con un único mapa de luz horneado (Cycles) y
material sin iluminación: en el móvil es una textura y una llamada de dibujo. El cristal de la vitrina
va aparte (transparente). Los «Zona_*» son vacíos con el tamaño de cada mueble: la página los usa
para saber qué se ha tocado y dónde acercar la cámara.
"""
import math
import os
import shutil
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
TAM = int(os.environ.get("TAM", "2048"))         # lado del mapa de luz
MUESTRAS = int(os.environ.get("MUESTRAS", "256"))

bpy.ops.wm.read_factory_settings(use_empty=True)
escena = bpy.context.scene
col = escena.collection

# --- Materiales ------------------------------------------------------------------------------------
M = {}


def mat(nombre, color, rug=0.6, emision=None, fuerza=0.0):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rug
    b.inputs["Metallic"].default_value = 0.0
    if emision:
        b.inputs["Emission Color"].default_value = (*emision, 1)
        b.inputs["Emission Strength"].default_value = fuerza
    M[nombre] = m
    return m


def coord_obj(nt):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    return sep


def mat_ladrillo():
    m = mat("Ladrillo", (0.5, 0.2, 0.12), rug=0.9)
    nt = m.node_tree
    sep = coord_obj(nt)
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep.outputs["X"], comb.inputs["X"])
    nt.links.new(sep.outputs["Z"], comb.inputs["Y"])
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset = 0.5
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 0.23
    br.inputs["Row Height"].default_value = 0.075
    br.inputs["Mortar Size"].default_value = 0.010
    br.inputs["Mortar Smooth"].default_value = 0.2
    br.inputs["Bias"].default_value = 0.0
    br.inputs["Color1"].default_value = (0.42, 0.14, 0.08, 1)
    br.inputs["Color2"].default_value = (0.58, 0.24, 0.13, 1)
    br.inputs["Mortar"].default_value = (0.55, 0.5, 0.44, 1)
    nt.links.new(comb.outputs[0], br.inputs["Vector"])
    nt.links.new(br.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])


def mat_tarima():
    m = mat("Tarima", (0.45, 0.3, 0.18), rug=0.7)
    nt = m.node_tree
    sep = coord_obj(nt)
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep.outputs["Y"], comb.inputs["X"])
    nt.links.new(sep.outputs["X"], comb.inputs["Y"])
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset = 0.37
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 1.2
    br.inputs["Row Height"].default_value = 0.16
    br.inputs["Mortar Size"].default_value = 0.003
    br.inputs["Color1"].default_value = (0.42, 0.27, 0.15, 1)
    br.inputs["Color2"].default_value = (0.52, 0.34, 0.2, 1)
    br.inputs["Mortar"].default_value = (0.2, 0.12, 0.07, 1)
    nt.links.new(comb.outputs[0], br.inputs["Vector"])
    # Veta: ruido estirado a lo largo de la tabla.
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.0, 18.0, 1.0)
    nt.links.new(comb.outputs[0], mp.inputs["Vector"])
    ru = nt.nodes.new("ShaderNodeTexNoise")
    ru.inputs["Scale"].default_value = 3.0
    ru.inputs["Detail"].default_value = 6.0
    nt.links.new(mp.outputs[0], ru.inputs["Vector"])
    mx = nt.nodes.new("ShaderNodeMix")
    mx.data_type = "RGBA"
    mx.blend_type = "MULTIPLY"
    mx.inputs["Factor"].default_value = 0.35
    nt.links.new(br.outputs["Color"], mx.inputs["A"])
    nt.links.new(ru.outputs["Color"], mx.inputs["B"])
    nt.links.new(mx.outputs["Result"], nt.nodes["Principled BSDF"].inputs["Base Color"])


def mat_imagen(nombre, archivo, rug=0.9):
    """Material con una foto (texturas/, sale de texturas.mjs) sobre la UV «UVMap»."""
    m = mat(nombre, (1, 1, 1), rug=rug)
    img = bpy.data.images.load(os.path.join(AQUI, "texturas", archivo))
    img.pack()
    nt = m.node_tree
    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "UVMap"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(uv.outputs[0], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])


mat_ladrillo()
mat_tarima()
mat_imagen("Alfombra", "alfombra.png", rug=1.0)
_nt = M["Alfombra"].node_tree
_ru = _nt.nodes.new("ShaderNodeTexNoise")
_ru.inputs["Scale"].default_value = 900.0
_ru.inputs["Detail"].default_value = 2.0
_bu = _nt.nodes.new("ShaderNodeBump")
_bu.inputs["Strength"].default_value = 0.35
_nt.links.new(_ru.outputs["Fac"], _bu.inputs["Height"])
_nt.links.new(_bu.outputs["Normal"], _nt.nodes["Principled BSDF"].inputs["Normal"])
mat_imagen("SillaTrasera", "silla-trasera.png", rug=0.85)
mat_imagen("SillaFrente", "silla-frente.png", rug=0.85)
mat_imagen("SillaLado", "silla-lado.png", rug=0.85)
mat_imagen("Magenta", "silla-magenta.png", rug=0.85)
mat("Yeso", (0.82, 0.76, 0.66), rug=0.95)
mat("Zocalo", (0.9, 0.88, 0.84), rug=0.6)
mat("MarcoVentana", (0.92, 0.92, 0.9), rug=0.5)
mat("Cielo", (1, 1, 1), emision=(1.0, 0.85, 0.6), fuerza=6.0)
mat("Exterior", (0.1, 0.16, 0.28), rug=0.9)
mat("MaderaOscura", (0.13, 0.08, 0.05), rug=0.55)
mat("MaderaClara", (0.5, 0.33, 0.2), rug=0.6)
mat("Negro", (0.025, 0.025, 0.028), rug=0.45)
mat("NegroMate", (0.04, 0.04, 0.045), rug=0.8)
mat("Blanco", (0.85, 0.86, 0.88), rug=0.35)
mat("Gris", (0.25, 0.25, 0.27), rug=0.5)
mat("Pantalla", (0.02, 0.02, 0.03), emision=(0.35, 0.55, 1.0), fuerza=2.5)
mat("PantallaTV", (0.02, 0.02, 0.03), rug=0.2)
mat("Tela", (0.3, 0.24, 0.18), rug=1.0)
mat("Cojin", (0.36, 0.29, 0.22), rug=1.0)
mat("Cuero", (0.03, 0.03, 0.035), rug=0.45)
mat("Morado", (0.16, 0.05, 0.26), rug=0.5)
mat("Tejido", (0.035, 0.033, 0.04), rug=0.95)
mat("FondoVitrina", (0.07, 0.07, 0.08), rug=0.7)   # fondo oscuro y mate: la luz la ponen las tiras LED
# Tiras LED de la vitrina: blancas y apagadas al hornear la base; se hornean aparte (solo ellas) para poder
# teñirlas del color que elijas en la habitación (lab/habitacion.js: base + led × color).
mat("LedVitrina", (0.18, 0.18, 0.18), emision=(1.0, 1.0, 1.0), fuerza=0.0)
LED_FUERZA = float(os.environ.get("LED_FUERZA", "40"))
mat("FondoPS", (1, 1, 1), emision=(0.85, 0.9, 1.0), fuerza=0.9)
mat("Paspartu", (0.012, 0.012, 0.014), rug=0.85)   # fondo negro de los marcos de cartas
mat("Led", (1, 1, 1), emision=(1.0, 0.85, 0.6), fuerza=8.0)
mat("Maceta", (0.6, 0.32, 0.2), rug=0.8)
mat("Hojas", (0.12, 0.3, 0.1), rug=0.7)

cristal = bpy.data.materials.new("Cristal")
cristal.use_nodes = True
_b = cristal.node_tree.nodes["Principled BSDF"]
_b.inputs["Base Color"].default_value = (0.85, 0.93, 0.97, 1)
_b.inputs["Roughness"].default_value = 0.05
_b.inputs["Alpha"].default_value = 0.12
if hasattr(cristal, "surface_render_method"):
    cristal.surface_render_method = "BLENDED"
try:
    cristal.blend_method = "BLEND"
except (TypeError, AttributeError):
    pass

# --- Geometría -------------------------------------------------------------------------------------
OPACOS = []          # (objeto, grupo de horneado)
GRUPO = "casa"      # cada grupo se une en una malla con su propio mapa de luz


def _objeto(nombre, me, m, opaco=True):
    me.materials.append(M[m] if isinstance(m, str) else m)
    ob = bpy.data.objects.new(nombre, me)
    col.objects.link(ob)
    if opaco:
        OPACOS.append((ob, GRUPO))
    return ob


def caja(nombre, x0, x1, y0, y1, z0, z1, m, bisel=0.0, rot=0.0, pivote=None, opaco=True, uv=False):
    """Caja alineada con los ejes; rot gira (grados) alrededor de Z por el pivote (o su centro)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = x0 + (v.co.x + 0.5) * (x1 - x0)
        v.co.y = y0 + (v.co.y + 0.5) * (y1 - y0)
        v.co.z = z0 + (v.co.z + 0.5) * (z1 - z0)
    if bisel:
        b = min(bisel, 0.45 * min(x1 - x0, y1 - y0, z1 - z0))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=2, affect="EDGES", profile=0.5)
    if uv:
        capa = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            for lp in f.loops:
                lp[capa].uv = ((lp.vert.co.x - x0) / (x1 - x0), (lp.vert.co.y - y0) / (y1 - y0))
    me = bpy.data.meshes.new(nombre)
    bm.to_mesh(me)
    bm.free()
    if rot:
        p = Vector(pivote) if pivote else Vector(((x0 + x1) / 2, (y0 + y1) / 2, 0))
        me.transform(Matrix.Translation(p) @ Matrix.Rotation(math.radians(rot), 4, "Z") @ Matrix.Translation(-p))
    return _objeto(nombre, me, m, opaco)


def cilindro(nombre, x, y, z0, z1, r, m, lados=16, rot_x=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=lados, radius1=r, radius2=r, depth=z1 - z0)
    me = bpy.data.meshes.new(nombre)
    bm.to_mesh(me)
    bm.free()
    me.transform(Matrix.Translation((x, y, (z0 + z1) / 2)) @ Matrix.Rotation(math.radians(rot_x), 4, "X"))
    return _objeto(nombre, me, m)


def plano(nombre, vs, m, inclinar=None):
    """Cuadrilátero con la imagen entera (UV de esquina a esquina); inclinar = (x, z, grados) en Y."""
    me = bpy.data.meshes.new(nombre)
    me.from_pydata(vs, [], [(0, 1, 2, 3)])
    capa = me.uv_layers.new(name="UVMap")
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        capa.data[i].uv = c
    if inclinar:
        x, z, g = inclinar
        me.transform(Matrix.Translation((x, 0, z)) @ Matrix.Rotation(math.radians(g), 4, "Y") @ Matrix.Translation((-x, 0, -z)))
    return _objeto(nombre, me, m)


def alfombra(x0, x1, y0, y1, grosor, relieve, muesca_u, muesca_v, nu=110, nv=120):
    """Alfombra de tufting con forma de cartucho de Game Boy: rejilla con la muesca arriba a la derecha
    (+x, +y), alturas del pelo sacadas de texturas/alfombra-relieve.png y canto hasta el suelo."""
    alt = bpy.data.images.load(os.path.join(AQUI, "texturas", "alfombra-relieve.png"))
    aw, ah = alt.size
    px = list(alt.pixels)

    def h(u, v):
        i = min(aw - 1, max(0, int(u * (aw - 1) + 0.5)))
        j = min(ah - 1, max(0, int(v * (ah - 1) + 0.5)))   # las filas de Blender van de abajo arriba
        return px[(j * aw + i) * 4]

    bm = bmesh.new()
    vs = {}
    for j in range(nv + 1):
        for i in range(nu + 1):
            u, v = i / nu, j / nv
            vs[i, j] = bm.verts.new((x0 + u * (x1 - x0), y0 + v * (y1 - y0), grosor + relieve * h(u, v)))
    for j in range(nv):
        for i in range(nu):
            if (i + 0.5) / nu > muesca_u and (j + 0.5) / nv > muesca_v:
                continue
            bm.faces.new((vs[i, j], vs[i + 1, j], vs[i + 1, j + 1], vs[i, j + 1]))
    borde = [e for e in bm.edges if e.is_boundary]
    ext = bmesh.ops.extrude_edge_only(bm, edges=borde)
    for v in ext["geom"]:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z = 0.0
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    capa = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops:
            lp[capa].uv = ((lp.vert.co.x - x0) / (x1 - x0), (lp.vert.co.y - y0) / (y1 - y0))
    me = bpy.data.meshes.new("Alfombra")
    bm.to_mesh(me)
    bm.free()
    return _objeto("Alfombra", me, "Alfombra")


ZONAS = []


def zona(nombre, x0, x1, y0, y1, z0, z1):
    e = bpy.data.objects.new("Zona_" + nombre, None)
    e.empty_display_type = "CUBE"
    e.location = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    e.scale = ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
    col.objects.link(e)
    ZONAS.append(e)


# Anclas para colocar la colección desde la web: un vacío por hueco con sus límites (escala = media caja).
# En three llegan como Ancla_<nombre> y con la caja en su posición y escala.
ANCLAS = []


def ancla(nombre, x0, x1, y0, y1, z0, z1):
    e = bpy.data.objects.new("Ancla_" + nombre, None)
    e.empty_display_type = "CUBE"
    e.location = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    e.scale = (max(1e-4, (x1 - x0) / 2), max(1e-4, (y1 - y0) / 2), max(1e-4, (z1 - z0) / 2))
    col.objects.link(e)
    ANCLAS.append(e)


H = 2.7      # alto de las paredes
G = 0.15     # grosor de paredes y suelo

# Suelo (losa con canto, para que de lejos se lea como un bloque).
caja("Suelo", -2 - G, 2, -2, 2 + G, -G, 0, "Tarima")
caja("SueloCanto", -2 - G, 2, -2 - 0.001, -2, -G, 0, "Exterior")

# Pared de ladrillo (fondo, y = +2) con su canto superior de yeso.
caja("ParedLadrillo", -2, 2, 2, 2 + G, 0, H, "Ladrillo")
caja("ParedLadrilloTapa", -2 - G, 2, 2, 2 + G, H, H + 0.02, "Yeso")

# Pared izquierda (x = -2) con el hueco de la ventana.
VY0, VY1, VZ0, VZ1 = -0.25, 1.25, 0.95, 2.2
caja("ParedIzq_Abajo", -2 - G, -2, -2, 2 + G, 0, VZ0, "Yeso")
caja("ParedIzq_Arriba", -2 - G, -2, -2, 2 + G, VZ1, H, "Yeso")
caja("ParedIzq_Delante", -2 - G, -2, -2, VY0, VZ0, VZ1, "Yeso")
caja("ParedIzq_Detras", -2 - G, -2, VY1, 2 + G, VZ0, VZ1, "Yeso")
caja("ParedIzqTapa", -2 - G, -2, -2, 2 + G, H, H + 0.02, "Yeso")
caja("Zocalo", -2, -1.985, -2, 2, 0, 0.08, "Zocalo")
# Ventana: marco, travesaño, alféizar y un «cielo» luminoso fuera que no hace sombra.
caja("VentanaMarcoAbajo", -2 - G, -1.97, VY0, VY1, VZ0, VZ0 + 0.05, "MarcoVentana")
caja("VentanaMarcoArriba", -2 - G, -2, VY0, VY1, VZ1 - 0.05, VZ1, "MarcoVentana")
caja("VentanaMarcoDelante", -2 - G, -2, VY0, VY0 + 0.05, VZ0, VZ1, "MarcoVentana")
caja("VentanaMarcoDetras", -2 - G, -2, VY1 - 0.05, VY1, VZ0, VZ1, "MarcoVentana")
caja("VentanaParteluz", -2 - G + 0.05, -2 - 0.04, (VY0 + VY1) / 2 - 0.02, (VY0 + VY1) / 2 + 0.02, VZ0, VZ1, "MarcoVentana")
caja("VentanaTravesano", -2 - G + 0.05, -2 - 0.04, VY0, VY1, 1.75, 1.78, "MarcoVentana")
cielo = caja("Cielo", -2 - G + 0.01, -2 - G + 0.02, VY0, VY1, VZ0, VZ1, "Cielo")
cielo.visible_shadow = False

# Escritorio bajo la ventana: tablero, patas, alfombrilla, teclado, ratón, dos monitores, PS5 y tira LED.
EX0, EX1, EY0, EY1 = -2.0, -1.25, -0.35, 1.35
caja("EscritorioTablero", EX0, EX1, EY0, EY1, 0.72, 0.75, "MaderaOscura", bisel=0.01)
for i, yy in enumerate((EY0 + 0.05, EY1 - 0.1)):
    caja(f"EscritorioPata{i}", EX0 + 0.05, EX1 - 0.05, yy, yy + 0.05, 0, 0.72, "Negro")
caja("Alfombrilla", EX0 + 0.25, EX1 - 0.03, EY0 + 0.25, EY1 - 0.35, 0.75, 0.753, "NegroMate")
caja("Teclado", -1.47, -1.33, 0.18, 0.62, 0.753, 0.77, "Gris", bisel=0.004)
caja("Raton", -1.45, -1.39, 0.78, 0.84, 0.753, 0.78, "Gris", bisel=0.01)
# Dos monitores planos de 27" en un mismo brazo: poste con pinza al fondo de la mesa y barra con los dos.
BX, BY = -1.95, 0.45
caja("BrazoPinza", BX - 0.04, BX + 0.04, BY - 0.04, BY + 0.04, 0.68, 0.79, "Negro")
cilindro("BrazoPoste", BX, BY, 0.75, 1.2, 0.018, "Negro")
caja("BrazoBarra", BX - 0.015, -1.88, BY - 0.5, BY + 0.5, 1.03, 1.06, "Negro", bisel=0.008)
XM = -1.86   # trasera de los monitores
for nombre, y0, y1, giro in (("MonitorIzq", BY - 0.625, BY - 0.005, 6), ("MonitorDer", BY + 0.005, BY + 0.625, -6)):
    piv = (XM, BY, 0)
    caja(nombre + "Marco", XM, XM + 0.025, y0, y1, 0.86, 1.23, "Negro", rot=giro, pivote=piv, bisel=0.004)
    caja(nombre + "Pantalla", XM + 0.025, XM + 0.027, y0 + 0.008, y1 - 0.008, 0.875, 1.222, "Pantalla", rot=giro, pivote=piv)
    caja(nombre + "Soporte", XM - 0.03, XM, (y0 + y1) / 2 - 0.05, (y0 + y1) / 2 + 0.05, 1.0, 1.09, "Negro", rot=giro, pivote=piv)
# PS5 (la normal) de pie en la esquina del fondo de la mesa, de frente a la habitación (+x): núcleo negro
# entre las dos carcasas blancas, que sobresalen arriba y abajo. 104 × 260 × 390 mm.
PX0, PX1, PY = -1.9, -1.64, 1.22
caja("PS5Nucleo", PX0 + 0.01, PX1 - 0.01, PY - 0.03, PY + 0.03, 0.77, 1.13, "Negro", bisel=0.008)
caja("PS5CarcasaA", PX0, PX1, PY - 0.052, PY - 0.03, 0.765, 1.155, "Blanco", bisel=0.01)
caja("PS5CarcasaB", PX0, PX1, PY + 0.03, PY + 0.052, 0.765, 1.155, "Blanco", bisel=0.01)
caja("PS5Luz", PX1 - 0.009, PX1 - 0.006, PY - 0.031, PY - 0.028, 0.8, 1.1, "Pantalla")
cilindro("PS5Peana", (PX0 + PX1) / 2, PY, 0.75, 0.765, 0.075, "Negro", lados=20)
caja("Mando", -1.5, -1.38, 0.85, 1.0, 0.753, 0.79, "Blanco", bisel=0.015)
caja("LedEscritorio", -1.99, -1.98, EY0 + 0.05, EY1 - 0.05, 0.76, 0.775, "Led")
zona("Escritorio", EX0, EX1, EY0, EY1, 0, 1.25)

# Silla Secretlab Titan (edición Gengar), sacada de las fotos de producto (fotos/silla-*.png).
# Se modela en local (adelante +x, lado y, arriba z, centro del asiento en el origen) y al final se gira
# 180° y se lleva a (SX, SY), así mira al escritorio. Respaldo: contorno de la vista de frente extruido,
# con las alas delanteras; trasera con el Gengar grande, frente con el pequeño y laterales con el dibujo.
SX, SY = -0.8, 0.5
GRUPO = "silla"
n0 = len(OPACOS)
PERFIL = [(0.0, 0.25), (0.12, 0.245), (0.25, 0.24), (0.42, 0.268), (0.54, 0.28), (0.6, 0.262), (0.65, 0.2),
          (0.7, 0.172), (0.78, 0.165), (0.83, 0.15), (0.85, 0.12)]
HR, WR, TR = 0.85, 0.28, 0.11      # alto, media anchura máxima y grosor del respaldo


def extruir(nombre, contorno, x0, x1, mats, uv_de):
    """Polígono en el plano (y, z) extruido de x0 a x1. mats(normal) da el índice de material y
    uv_de(co, normal) la UV de cada esquina."""
    bm = bmesh.new()
    cara = bm.faces.new([bm.verts.new((x0, y, z)) for y, z in contorno])
    ext = bmesh.ops.extrude_face_region(bm, geom=[cara])
    for v in ext["geom"]:
        if isinstance(v, bmesh.types.BMVert):
            v.co.x = x1
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.012, segments=2, affect="EDGES", profile=0.5, clamp_overlap=True)
    capa = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        f.material_index = mats(f.normal)
        for lp in f.loops:
            lp[capa].uv = uv_de(lp.vert.co, f.normal)
        f.smooth = True
    me = bpy.data.meshes.new(nombre)
    bm.to_mesh(me)
    bm.free()
    ob = _objeto(nombre, me, "SillaFrente")
    for m in ("SillaTrasera", "SillaLado"):
        me.materials.append(M[m])
    return ob


contorno = [(w, h) for h, w in PERFIL] + [(-w, h) for h, w in reversed(PERFIL)]
extruir("SillaRespaldo", contorno, 0.0, -TR,
        lambda n: 0 if n.x > 0.5 else (1 if n.x < -0.5 else 2),
        lambda co, n: (((co.y + WR) / (2 * WR), co.z / HR) if n.x > 0.5 else
                       (((WR - co.y) / (2 * WR), co.z / HR) if n.x < -0.5 else ((co.x + TR) / TR * 0.25, co.z / HR))))
for lado in (1, -1):   # alas delanteras del respaldo, con la tela del dibujo
    filas = [(h, w) for h, w in PERFIL if h <= 0.6]
    ala = [(lado * (w - 0.004), h) for h, w in filas] + [(lado * 0.175, h) for h, w in reversed(filas)]
    extruir(f"SillaAla{lado}", ala, 0.0, 0.075, lambda n: 2,
            lambda co, n: ((abs(co.y) - 0.17) / 0.11, co.z / 0.6))
# Inclinado hacia atrás y apoyado en la parte de atrás del asiento.
for ob, _g in OPACOS[n0:]:
    ob.data.transform(Matrix.Translation((-0.19, 0, 0.45)) @ Matrix.Rotation(math.radians(-10), 4, "Y"))
caja("SillaAsiento", -0.26, 0.26, -0.2, 0.2, 0.38, 0.5, "Tejido", bisel=0.035)
for lado in (1, -1):
    y0, y1 = sorted((lado * 0.19, lado * 0.275))
    caja(f"SillaAsientoAla{lado}", -0.25, 0.27, y0, y1, 0.37, 0.56, "Magenta", bisel=0.04, uv=True)
    cilindro(f"SillaReclinador{lado}", -0.2, lado * 0.29, 0.39, 0.43, 0.07, "Negro", lados=24, rot_x=90)
    caja(f"SillaBrazoSoporte{lado}", -0.08, 0.02, *sorted((lado * 0.2, lado * 0.32)), 0.33, 0.37, "Negro")
    caja(f"SillaBrazoPoste{lado}", -0.07, -0.01, *sorted((lado * 0.285, lado * 0.325)), 0.33, 0.63, "Negro", bisel=0.008)
    caja(f"SillaBrazo{lado}", -0.18, 0.13, *sorted((lado * 0.26, lado * 0.35)), 0.63, 0.67, "NegroMate", bisel=0.018)
caja("SillaBase", -0.22, 0.22, -0.2, 0.2, 0.33, 0.38, "Negro")
caja("SillaMecanismo", -0.12, 0.12, -0.1, 0.1, 0.27, 0.33, "Negro", bisel=0.01)
cilindro("SillaPiston", 0, 0, 0.17, 0.3, 0.026, "Gris")
cilindro("SillaFunda", 0, 0, 0.09, 0.19, 0.04, "Negro", lados=20)
cilindro("SillaCubo", 0, 0, 0.08, 0.13, 0.065, "Negro", lados=20)
for k in range(5):
    a = 90 + k * 72
    caja(f"SillaPata{k}", 0.04, 0.35, -0.028, 0.028, 0.07, 0.12, "Negro", rot=a, pivote=(0, 0, 0), bisel=0.01)
    r = math.radians(a)
    caja(f"SillaHorquilla{k}", 0.31, 0.35, -0.02, 0.02, 0.04, 0.08, "Negro", rot=a, pivote=(0, 0, 0))
    cilindro(f"SillaRueda{k}", 0.33 * math.cos(r), 0.33 * math.sin(r) - 0.025, 0.0, 0.05, 0.03, "Negro", lados=14, rot_x=90)
# A su sitio: girada 180° (mira a -x) en (SX, SY).
for ob, _g in OPACOS[n0:]:
    ob.data.transform(Matrix.Translation((SX, SY, 0)) @ Matrix.Rotation(math.pi, 4, "Z"))
zona("Silla", SX - 0.35, SX + 0.35, SY - 0.35, SY + 0.35, 0, 1.35)
GRUPO = "casa"

# Vitrina de Varios contra el ladrillo, a la derecha del escritorio: 4 baldas, fondo oscuro y tiras LED.
# Va en su propio grupo (mapa de luz propio y un segundo mapa solo con la luz de las LED).
GRUPO = "vitrina"
VX0, VX1, VYF = -1.15, -0.25, 2.0
VD, VH = 0.42, 1.95
caja("VitrinaLadoIzq", VX0, VX0 + 0.03, VYF - VD, VYF, 0, VH, "MaderaOscura")
caja("VitrinaLadoDer", VX1 - 0.03, VX1, VYF - VD, VYF, 0, VH, "MaderaOscura")
caja("VitrinaTecho", VX0, VX1, VYF - VD, VYF, VH - 0.04, VH, "MaderaOscura")
caja("VitrinaZocalo", VX0, VX1, VYF - VD, VYF, 0, 0.1, "MaderaOscura")
caja("VitrinaFondo", VX0 + 0.03, VX1 - 0.03, VYF - 0.02, VYF - 0.01, 0.1, VH - 0.04, "FondoVitrina")
for k, z in enumerate((0.52, 0.98, 1.44)):
    caja(f"VitrinaBalda{k}", VX0 + 0.03, VX1 - 0.03, VYF - VD + 0.02, VYF - 0.02, z, z + 0.012, "Blanco")
# Tiras LED por el borde interior delantero: una en cada lateral (de arriba abajo) y otra bajo el techo.
LY0, LY1 = VYF - VD + 0.012, VYF - VD + 0.026
caja("VitrinaLedIzq", VX0 + 0.03, VX0 + 0.036, LY0, LY1, 0.1, VH - 0.04, "LedVitrina")
caja("VitrinaLedDer", VX1 - 0.036, VX1 - 0.03, LY0, LY1, 0.1, VH - 0.04, "LedVitrina")
caja("VitrinaLedTecho", VX0 + 0.036, VX1 - 0.036, LY0, LY1, VH - 0.046, VH - 0.04, "LedVitrina")
caja("VitrinaCristal", VX0 + 0.03, VX1 - 0.03, VYF - VD, VYF - VD + 0.006, 0.1, VH - 0.04, cristal, opaco=False)
for k, (z0, z1) in enumerate(((0.1, 0.52), (0.532, 0.98), (0.992, 1.44), (1.452, VH - 0.04))):
    ancla(f"Vitrina_{k}", VX0 + 0.03, VX1 - 0.03, VYF - VD + 0.02, VYF - 0.02, z0, z1)
zona("Vitrina", VX0, VX1, VYF - VD, VYF, 0, VH)
GRUPO = "casa"

# Pared de marcos sobre el sofá: 3 marcos grandes. Los dos de arriba ocupan cada uno lo que ocupaban 3 marcos
# pequeños de la antigua fila de arriba (3 × 2 en una rejilla de 6 × 2); el de abajo, igual de grande, va centrado.
# Pokémon arriba a la izquierda, Dragon Ball arriba a la derecha y Fútbol abajo en el centro.
MX0, MX1, MZ0, MZ1 = 0.0, 1.9, 1.15, 2.25
mw, mh = (MX1 - MX0) / 2, (MZ1 - MZ0) / 2
for nombre, x0, z0 in (("pokemon", MX0, MZ0 + mh), ("dragonball", MX0 + mw, MZ0 + mh), ("futbol", MX0 + mw / 2, MZ0)):
    x0, x1, z0, z1 = x0 + 0.03, x0 + mw - 0.03, z0 + 0.03, z0 + mh - 0.03
    caja(f"Marco_{nombre}", x0, x1, 2 - 0.035, 2, z0, z1, "MaderaOscura", bisel=0.004)
    caja(f"Paspartu_{nombre}", x0 + 0.03, x1 - 0.03, 2 - 0.037, 2 - 0.035, z0 + 0.03, z1 - 0.03, "Paspartu")
    ancla(f"Marco_{nombre}", x0 + 0.03, x1 - 0.03, 2 - 0.037, 2 - 0.037, z0 + 0.03, z1 - 0.03)
zona("Marcos", MX0, MX1, 2 - 0.1, 2, MZ0, MZ1)

# Sofá debajo de los marcos, mirando hacia delante (-y).
FX0, FX1, FY0, FY1 = 0.0, 1.95, 1.08, 1.98
caja("SofaBase", FX0, FX1, FY0, FY1, 0.08, 0.38, "Tela", bisel=0.03)
for k in range(5):
    caja(f"SofaPata{k}", FX0 + 0.05 + k * (FX1 - FX0 - 0.1) / 4 - 0.02, FX0 + 0.05 + k * (FX1 - FX0 - 0.1) / 4 + 0.02,
         FY0 + 0.05, FY0 + 0.09, 0, 0.08, "MaderaOscura")
caja("SofaRespaldo", FX0, FX1, FY1 - 0.22, FY1, 0.38, 0.85, "Tela", bisel=0.05)
caja("SofaBrazoIzq", FX0, FX0 + 0.18, FY0, FY1, 0.38, 0.62, "Tela", bisel=0.05)
caja("SofaBrazoDer", FX1 - 0.18, FX1, FY0, FY1, 0.38, 0.62, "Tela", bisel=0.05)
for k in range(2):
    a = FX0 + 0.19 + k * (FX1 - FX0 - 0.38) / 2
    caja(f"SofaCojinAsiento{k}", a + 0.01, a + (FX1 - FX0 - 0.38) / 2 - 0.01, FY0 + 0.02, FY1 - 0.22, 0.38, 0.5, "Cojin", bisel=0.04)
    caja(f"SofaCojinRespaldo{k}", a + 0.02, a + (FX1 - FX0 - 0.38) / 2 - 0.02, FY1 - 0.36, FY1 - 0.2, 0.5, 0.8, "Cojin", bisel=0.05)
zona("Sofa", FX0, FX1, FY0, FY1, 0, 0.85)

# Alfombra de cartucho de Pokémon Rojo (Charizard) delante del sofá, con la etiqueta hacia el sofá.
GRUPO = "alfombra"
alfombra(0.42, 1.52, -0.3, 0.9, 0.012, 0.014, 0.935, 0.965)   # 110 × 120 cm, como las de Lolefica
GRUPO = "casa"

# Expositor de PlayStation en la pared izquierda, delante: mira hacia +x. 5 baldas.
KY0, KY1, KX = -1.75, -0.7, -2.0
KD, KH = 0.32, 1.75
caja("ExpositorLadoA", KX, KX + KD, KY0, KY0 + 0.03, 0, KH, "Negro")
caja("ExpositorLadoB", KX, KX + KD, KY1 - 0.03, KY1, 0, KH, "Negro")
caja("ExpositorTecho", KX, KX + KD, KY0, KY1, KH - 0.03, KH, "Negro")
caja("ExpositorZocalo", KX, KX + KD, KY0, KY1, 0, 0.08, "Negro")
caja("ExpositorFondo", KX + 0.01, KX + 0.02, KY0 + 0.03, KY1 - 0.03, 0.08, KH - 0.03, "FondoPS")
for k, z in enumerate((0.4, 0.72, 1.04, 1.36)):
    caja(f"ExpositorBalda{k}", KX + 0.02, KX + KD - 0.01, KY0 + 0.03, KY1 - 0.03, z, z + 0.012, "Cristal" if False else "Blanco")
caja("ExpositorLed", KX + KD - 0.05, KX + KD - 0.03, KY0 + 0.04, KY1 - 0.04, KH - 0.04, KH - 0.03, "Led")
for k, (z0, z1) in enumerate(((0.08, 0.4), (0.412, 0.72), (0.732, 1.04), (1.052, 1.36), (1.372, KH - 0.03))):
    ancla(f"PlayStation_{k}", KX + 0.02, KX + KD - 0.01, KY0 + 0.03, KY1 - 0.03, z0, z1)
zona("PlayStation", KX, KX + KD, KY0, KY1, 0, KH)

# Mueble de TV delante, con la tele mirando al sofá (+y).
TX0, TX1, TY0, TY1 = -0.45, 1.15, -1.95, -1.55
caja("MuebleTV", TX0, TX1, TY0, TY1, 0.05, 0.45, "MaderaClara", bisel=0.01)
for k, xx in enumerate((TX0 + 0.05, TX1 - 0.09)):
    caja(f"MuebleTVPata{k}", xx, xx + 0.04, TY0 + 0.05, TY1 - 0.05, 0, 0.05, "Negro")
caja("TVPie", 0.3, 0.4, -1.78, -1.7, 0.45, 0.55, "Negro")
caja("TV", -0.25, 0.95, -1.76, -1.72, 0.55, 1.23, "Negro", bisel=0.005)
caja("TVPantalla", -0.24, 0.94, -1.7205, -1.719, 0.56, 1.22, "PantallaTV")
zona("TV", TX0, TX1, TY0, TY1, 0, 1.23)

# Planta en la esquina libre, junto al sofá.
caja("Maceta", 1.65, 1.92, 0.62, 0.89, 0, 0.32, "Maceta", bisel=0.02)
for k, (dx, dy, dz, r) in enumerate(((0, 0, 0.55, 0.2), (0.07, -0.05, 0.75, 0.15), (-0.06, 0.06, 0.7, 0.14))):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    me = bpy.data.meshes.new(f"Hojas{k}")
    bm.to_mesh(me)
    bm.free()
    me.transform(Matrix.Translation((1.785 + dx, 0.755 + dy, dz)))
    _objeto(f"Hojas{k}", me, "Hojas")

# --- Luces -------------------------------------------------------------------------------------------
mundo = bpy.data.worlds.new("Mundo")
escena.world = mundo
mundo.use_nodes = True
mundo.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.08, 0.16, 1)
mundo.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6


def luz(nombre, tipo, energia, color, loc, rot=(0, 0, 0), tam=None):
    d = bpy.data.lights.new(nombre, tipo)
    d.energy = energia
    d.color = color
    if tam is not None:
        if tipo == "AREA":
            d.size = tam
        else:
            d.shadow_soft_size = tam
    o = bpy.data.objects.new(nombre, d)
    o.location = loc
    o.rotation_euler = [math.radians(a) for a in rot]
    col.objects.link(o)
    return o


# Sol de tarde entrando por la ventana (desde -x, bajo).
sol = luz("Sol", "SUN", 4.5, (1.0, 0.78, 0.52), (0, 0, 5), rot=(0, 0, 0), tam=None)
sol.data.angle = math.radians(2.5)
direc = Vector((1.0, -0.25, -0.62)).normalized()
sol.rotation_euler = direc.to_track_quat("-Z", "Y").to_euler()
# Relleno cálido de techo y un poco de luz de la vitrina y del expositor.
luz("Techo", "AREA", 220, (1.0, 0.86, 0.7), (0.2, 0.2, 2.65), tam=2.6)
luz("LuzPS", "AREA", 18, (0.85, 0.9, 1.0), (KX + KD + 0.15, (KY0 + KY1) / 2, 1.0), rot=(0, 90, 0), tam=0.6)
luz("LuzPantallas", "AREA", 10, (0.5, 0.65, 1.0), (-1.75, 0.42, 1.05), rot=(0, -90, 0), tam=0.5)

# --- Unir cada grupo, desplegar su mapa de luz y hornear ----------------------------------------------
# Tres grupos con su propio mapa: la habitación (TAM) y la silla y la alfombra (TAM_PIEZA), para que las
# fotos de la silla y de la alfombra no pierdan detalle. Se hornean todos con los materiales originales
# y solo al final se cambian por el material sin iluminación.
TAM_PIEZA = int(os.environ.get("TAM_PIEZA", "1024"))


def unir(grupo, nombre):
    obs = [o for o, g in OPACOS if g == grupo]
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = nombre
    return ob


casa = unir("casa", "Habitacion")
silla = unir("silla", "Silla")
alfombra_ob = unir("alfombra", "Alfombra")
vitrina = unir("vitrina", "Vitrina")

# El cielo no debe tapar el sol: lo separamos otra vez por su material.
bpy.ops.object.select_all(action="DESELECT")
casa.select_set(True)
bpy.context.view_layer.objects.active = casa
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="DESELECT")
casa.active_material_index = [i for i, m in enumerate(casa.data.materials) if m.name == "Cielo"][0]
bpy.ops.object.material_slot_select()
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
cielo = [o for o in bpy.context.selected_objects if o != casa][0]
cielo.name = "Cielo"
cielo.visible_shadow = False

# Fuera las caras que nunca se ven (trasera de las paredes y bajo del suelo): más resolución para el resto.
bm = bmesh.new()
bm.from_mesh(casa.data)
fuera = [f for f in bm.faces if (f.normal.x < -0.9 and f.calc_center_median().x < -2 - G + 0.001)
         or (f.normal.y > 0.9 and f.calc_center_median().y > 2 + G - 0.001)
         or (f.normal.z < -0.9 and f.calc_center_median().z < -G + 0.001)]
bmesh.ops.delete(bm, geom=fuera, context="FACES")
bm.to_mesh(casa.data)
bm.free()

escena.render.engine = "CYCLES"
escena.cycles.device = "CPU"
escena.cycles.max_bounces = 6
escena.render.bake.margin = 6
escena.view_settings.view_transform = "AgX"
escena.view_settings.look = "AgX - Medium High Contrast"
escena.view_settings.exposure = 0.3
cam = bpy.data.objects.new("CamTmp", bpy.data.cameras.new("CamTmp"))
col.objects.link(cam)
escena.camera = cam


def hornear(ob, tam, muestras, margen):
    """Mapa de luz propio para ob: UV «Lightmap», materiales propios (no compartidos con otros grupos,
    cada uno apunta a su imagen), horneado COMBINED, sin ruido (OIDN) y guardado con el tono de la app."""
    for i, m in enumerate(ob.data.materials):
        ob.data.materials[i] = m.copy()
    capa = ob.data.uv_layers.new(name="Lightmap")
    ob.data.uv_layers.active = capa
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margen, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=margen, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    png = os.path.join(AQUI, f"horneado-{ob.name.lower()}.png")
    # REUSAR=habitacion (lista separada por comas) aprovecha el mapa ya horneado de ese grupo si su malla
    # no ha cambiado: el despliegue de UV es determinista, así que el mapa sigue encajando.
    if ob.name.lower() in os.environ.get("REUSAR", "").lower().split(",") and os.path.exists(png):
        print(f"Reutilizando el horneado de {ob.name}", flush=True)
        return png
    img = bpy.data.images.new("Horneado_" + ob.name, tam, tam, alpha=False, float_buffer=True)
    for m in ob.data.materials:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
    escena.render.engine = "CYCLES"
    escena.cycles.samples = muestras
    print(f"Horneando {ob.name}: {tam}px a {muestras} muestras...", flush=True)
    bpy.ops.object.bake(type="COMBINED", pass_filter={"DIRECT", "INDIRECT", "DIFFUSE", "EMIT"}, use_clear=True)
    guardar(img, png, tam)
    return png


def guardar(img, png, tam):
    """Quita el ruido (OIDN) y guarda con la vista de la app (AgX)."""
    try:
        escena.use_nodes = True
        tree = escena.node_tree
        tree.nodes.clear()
        ni = tree.nodes.new("CompositorNodeImage")
        ni.image = img
        dn = tree.nodes.new("CompositorNodeDenoise")
        dn.use_hdr = True
        co = tree.nodes.new("CompositorNodeComposite")
        tree.links.new(ni.outputs["Image"], dn.inputs["Image"])
        tree.links.new(dn.outputs["Image"], co.inputs["Image"])
        escena.render.engine = "BLENDER_WORKBENCH"
        escena.render.resolution_x = escena.render.resolution_y = tam
        escena.render.resolution_percentage = 100
        escena.render.image_settings.file_format = "PNG"
        escena.render.image_settings.color_mode = "RGB"
        escena.render.filepath = png
        bpy.ops.render.render(write_still=True)
    except Exception as e:  # noqa: BLE001
        print("Sin denoise:", e, flush=True)
        img.save_render(png, scene=escena)
    escena.render.engine = "CYCLES"


def hornear_led(ob, tam, muestras):
    """Segundo mapa de la vitrina, con la misma UV «Lightmap»: solo la luz de sus tiras LED (blancas), con
    todo lo demás apagado (luces, cielo, mundo y demás emisivos). Es lo último que se hornea."""
    png = os.path.join(AQUI, f"horneado-{ob.name.lower()}-led.png")
    if f"{ob.name.lower()}-led" in os.environ.get("REUSAR", "").lower().split(",") and os.path.exists(png):
        print(f"Reutilizando el horneado LED de {ob.name}", flush=True)
        return png
    for o in bpy.data.objects:
        if o.type == "LIGHT":
            o.hide_render = True
    escena.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    for m in bpy.data.materials:
        b = m.node_tree.nodes.get("Principled BSDF") if m.use_nodes else None
        if b is not None:
            b.inputs["Emission Strength"].default_value = LED_FUERZA if m.name.startswith("LedVitrina") else 0.0
    img = bpy.data.images.new("HorneadoLed_" + ob.name, tam, tam, alpha=False, float_buffer=True)
    for m in ob.data.materials:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
    ob.data.uv_layers.active = ob.data.uv_layers["Lightmap"]
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    escena.cycles.samples = muestras
    print(f"Horneando las LED de {ob.name}: {tam}px a {muestras} muestras...", flush=True)
    bpy.ops.object.bake(type="COMBINED", pass_filter={"DIRECT", "INDIRECT", "DIFFUSE", "EMIT"}, use_clear=True)
    guardar(img, png, tam)
    return png


horneados = [(casa, hornear(casa, TAM, MUESTRAS, 0.002)),
             (silla, hornear(silla, TAM_PIEZA, MUESTRAS, 0.004)),
             (alfombra_ob, hornear(alfombra_ob, TAM_PIEZA, MUESTRAS, 0.004)),
             (vitrina, hornear(vitrina, TAM_PIEZA, MUESTRAS, 0.004))]
png_led = hornear_led(vitrina, TAM_PIEZA, MUESTRAS)

# --- Material final sin iluminación con su mapa de luz; fuera la UV original -------------------------
for ob, png in horneados:
    luzmap = bpy.data.images.load(png)
    luzmap.pack()
    final = bpy.data.materials.new("Horneado_" + ob.name)
    final.use_nodes = True
    nt = final.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    fondo = nt.nodes.new("ShaderNodeBackground")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = luzmap
    nt.links.new(tex.outputs["Color"], fondo.inputs["Color"])
    nt.links.new(fondo.outputs["Background"], nt.nodes["Material Output"].inputs["Surface"])
    ob.data.materials.clear()
    ob.data.materials.append(final)
    ob.data.uv_layers.remove(ob.data.uv_layers["UVMap"])

# El cielo: un plano luminoso sin iluminación (color fijo).
cmat = bpy.data.materials.new("CieloFinal")
cmat.use_nodes = True
cn = cmat.node_tree
cn.nodes.remove(cn.nodes["Principled BSDF"])
bg = cn.nodes.new("ShaderNodeBackground")
bg.inputs["Color"].default_value = (1.0, 0.86, 0.62, 1)
cn.links.new(bg.outputs["Background"], cn.nodes["Material Output"].inputs["Surface"])
cielo.data.materials.clear()
cielo.data.materials.append(cmat)

# Las dos paredes van aparte (con el mismo mapa de luz): de lejos, la que queda entre la cámara y la
# habitación se vuelve de cristal. Todo lo que está en el plano de la pared o detrás va con ella.
def separar(ob, nombre, dentro):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in ob.data.polygons:
        p.select = all(dentro(ob.data.vertices[i].co) for i in p.vertices)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    nuevo = [o for o in bpy.context.selected_objects if o != ob][0]
    nuevo.name = nuevo.data.name = nombre
    return nuevo


pared_ladrillo = separar(casa, "ParedLadrillo", lambda co: co.y >= 2 - 1e-4)
pared_ventana = separar(casa, "ParedVentana", lambda co: co.x <= -2 + 1e-4)
PAREDES = [pared_ladrillo, pared_ventana]

# --- Exportar --------------------------------------------------------------------------------------
destino = os.path.join(RAIZ, "public", "lab")
os.makedirs(destino, exist_ok=True)
glb = os.path.join(destino, "habitacion.glb")
bpy.ops.object.select_all(action="DESELECT")
vitrina_cristal = bpy.data.objects["VitrinaCristal"]
for ob in [casa, silla, alfombra_ob, vitrina, cielo, vitrina_cristal] + PAREDES + ZONAS + ANCLAS:
    ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_yup=True,
                          export_apply=True, export_image_format="JPEG", export_image_quality=88,
                          export_materials="EXPORT")
print("GLB:", glb, os.path.getsize(glb), "bytes", flush=True)
# El mapa de las LED va aparte (la habitación lo tiñe con el color elegido): se copia tal cual junto al GLB.
shutil.copyfile(png_led, os.path.join(destino, "habitacion-vitrina-led.png"))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(AQUI, "habitacion.blend"))
print("BLEND ok", flush=True)
