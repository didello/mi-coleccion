"""PRUEBA (no es la versión final): el rincón del escritorio con luz de atardecer y materiales de verdad.

    docker run --rm -e ESCALA=0.25 -e MUESTRAS=24 -v "${PWD}:/work" mi-coleccion-blender -P blender/prueba-rincon/modelo.py

Parte de la geometría de blender/habitacion/modelo.py (sin tocarla) y cambia lo del rincón. A diferencia de la
habitación actual, aquí el horneado guarda SOLO la luz, en tres direcciones (base de Half-Life 2), y la web la
combina con materiales con relieve y brillo. Las «Ancla_*» son las mismas: la colección se coloca sola.
Salida: prueba/datos/ (rincon.glb, luz-*.png, entorno.hdr).
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

YO = os.path.dirname(os.path.abspath(__file__))
RAIZ_P = os.path.abspath(os.path.join(YO, "..", ".."))
ESCALA = float(os.environ.get("ESCALA", "1"))
MU = int(os.environ.get("MUESTRAS", "64"))
SAL = os.path.join(RAIZ_P, "prueba", os.environ.get("SALIDA", "datos"))
TMP = "/tmp/horno"
os.makedirs(SAL, exist_ok=True)
os.makedirs(TMP, exist_ok=True)

_ruta = os.path.join(RAIZ_P, "blender", "habitacion", "modelo.py")
_src = open(_ruta, encoding="utf-8").read().split("# --- Luces ----")[0]
__file__ = _ruta
exec(compile(_src, _ruta, "exec"))  # noqa: S102  (geometría y ayudas de la habitación)

# --- Fuera lo que se rehace ---------------------------------------------------------------------------------
FUERA = ("Pared", "Zocalo", "Ventana", "Cielo", "Escritorio", "LedEscritorio", "Teclado", "Raton", "Vitrina", "Suelo", "PS5Luz",
         "ExpositorLado", "ExpositorTecho", "ExpositorZocalo", "Maceta", "Hojas")
for ob, g in list(OPACOS):
    if ob.name.startswith(FUERA):
        OPACOS.remove((ob, g))
        bpy.data.objects.remove(ob)
for ob in list(bpy.data.objects):
    if ob.name.startswith("VitrinaCristal"):
        bpy.data.objects.remove(ob)

M["MaderaOscura"].name = "Nogal"
M["Nogal"] = M["MaderaOscura"]
COLOR = {"Nogal": ((0.185, 0.092, 0.047), 0.45), "MaderaClara": ((0.185, 0.092, 0.047), 0.45), "Tela": ((0.20, 0.17, 0.135), 0.95),
         "Cojin": ((0.25, 0.215, 0.17), 0.95), "FondoPS": ((0.16, 0.16, 0.17), 0.6), "Negro": ((0.018, 0.018, 0.02), 0.38)}
for k, (c, r) in COLOR.items():
    b = M[k].node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = r
    b.inputs["Emission Strength"].default_value = 0
for k in ("Pantalla",):
    M[k].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0
mat("Roble", (0.30, 0.18, 0.095), rug=0.35)
mat("LadrilloN", (0.27, 0.11, 0.066), rug=0.85)
mat("YesoN", (0.70, 0.635, 0.55), rug=0.95)
mat("Techo", (0.80, 0.755, 0.69), rug=0.95)
mat("Lino", (0.42, 0.36, 0.29), rug=0.95)
mat("Acero", (0.02, 0.019, 0.018), rug=0.35)
mat("Laton", (0.62, 0.42, 0.18), rug=0.28)
M["Laton"].node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 1.0
mat("Ceramica", (0.55, 0.5, 0.43), rug=0.6)
mat("Tierra", (0.03, 0.02, 0.013), rug=1.0)
mat("Hoja", (0.035, 0.105, 0.032), rug=0.42)
mat("Tecla", (0.72, 0.70, 0.66), rug=0.55)
mat("Globo", (1, 0.9, 0.75), rug=0.3, emision=(1.0, 0.70, 0.40), fuerza=5.0)
mat("Tira", (1, 0.85, 0.6), rug=0.5, emision=(1.0, 0.66, 0.34), fuerza=6.0)


def quads(nombre, vs, fs, m):
    me = bpy.data.meshes.new(nombre)
    me.from_pydata(vs, [], fs)
    return _objeto(nombre, me, m)


def malla(nombre, bm, m, suave=True):
    me = bpy.data.meshes.new(nombre)
    if suave:
        for f in bm.faces:
            f.smooth = True
    bm.to_mesh(me)
    bm.free()
    return _objeto(nombre, me, m)


def torno(nombre, x, y, perfil, m, lados=40):
    """Sólido de revolución: perfil [(r, z)…] de abajo arriba."""
    bm = bmesh.new()
    an = [[bm.verts.new((x + r * math.cos(2 * math.pi * k / lados), y + r * math.sin(2 * math.pi * k / lados), z)) for k in range(lados)] for r, z in perfil]
    for a, b in zip(an, an[1:]):
        for k in range(lados):
            j = (k + 1) % lados
            bm.faces.new((a[k], a[j], b[j], b[k]))
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return malla(nombre, bm, m)


def esfera(nombre, x, y, z, r, m, sx=1, sy=1, sz=1):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=1)
    for v in bm.verts:
        v.co = Vector((x + v.co.x * r * sx, y + v.co.y * r * sy, z + v.co.z * r * sz))
    return malla(nombre, bm, m)


# --- Cáscara: cada paño es una sola malla (sin juntas) y solo se ve por dentro ---------------------------------
GRUPO = "casa"
caja("Suelo", -2 - G, 2, -2, 2 + G, -G, 0, "Roble")
caja("ParedLadrillo", -2, 2, 2, 2 + G, 0, H, "LadrilloN")
quads("ParedIzq", [(-2, y, z) for z in (0, VZ0, VZ1, H) for y in (-2, VY0, VY1, 2)],
      [(j * 4 + i, j * 4 + i + 1, j * 4 + i + 5, j * 4 + i + 4) for j in range(3) for i in range(3) if (i, j) != (1, 1)], "YesoN")
quads("ParedDer", [(2, 2, 0), (2, -2, 0), (2, -2, H), (2, 2, H)], [(0, 1, 2, 3)], "YesoN")
quads("ParedDelante", [(2, -2, 0), (-2, -2, 0), (-2, -2, H), (2, -2, H)], [(0, 1, 2, 3)], "YesoN")
XO = -2 - G
quads("VentanaHueco", [(a, y, z) for a in (XO, -2) for y, z in ((VY0, VZ0), (VY1, VZ0), (VY1, VZ1), (VY0, VZ1))],
      [(0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "Nogal")
# Techo con foso: faldón perimetral a 2,5 m y techo a 2,7 m, con la tira de luz escondida encima.
ZB, AF = 2.5, 0.34
o4 = [(-2, -2), (2, -2), (2, 2), (-2, 2)]
i4 = [(-2 + AF, -2 + AF), (2 - AF, -2 + AF), (2 - AF, 2 - AF), (-2 + AF, 2 - AF)]
v = [(*p, ZB) for p in o4] + [(*p, ZB) for p in i4] + [(*p, ZB + 0.05) for p in i4]
j4 = [(p[0] + 0.02 * (-1 if p[0] > 0 else 1) * -1, p[1] + 0.02 * (-1 if p[1] > 0 else 1) * -1) for p in i4]
v += [(*p, ZB + 0.05) for p in j4]
f = []
for k in range(4):
    n = (k + 1) % 4
    f += [(k, k + 4, n + 4, n), (k + 4, k + 8, n + 8, n + 4), (k + 8, k + 12, n + 12, n + 8)]
quads("TechoFaldon", v, f, "Techo")
quads("TechoAlto", [(-2, -2, H), (-2, 2, H), (2, 2, H), (2, -2, H)], [(0, 1, 2, 3)], "Techo")

# Panel de listones de nogal en la pared de la ventana.
SY0, SY1 = -0.66, 1.995
ys, zs = (SY0, VY0 - 0.03, VY1 + 0.03, SY1), (0.0, VZ0 - 0.03, VZ1 + 0.03, ZB)
quads("PanelFondo", [(-1.997, y, z) for z in zs for y in ys],
      [(j * 4 + i, j * 4 + i + 1, j * 4 + i + 5, j * 4 + i + 4) for j in range(3) for i in range(3) if (i, j) != (1, 1)], "NegroMate")
k, y = 0, SY0
while y + 0.03 < SY1:
    tramos = [(0.0, ZB)] if y + 0.03 < VY0 - 0.03 or y > VY1 + 0.03 else [(0.0, VZ0 - 0.03), (VZ1 + 0.03, ZB)]
    for z0, z1 in tramos:
        caja(f"Liston{k}", -1.996, -1.974, y, y + 0.03, z0, z1, "Nogal", bisel=0.0025)
        k += 1
    y += 0.0445
caja("ZocaloIzq", -2, -1.985, -2, SY0, 0, 0.08, "YesoN")

# --- El rincón ------------------------------------------------------------------------------------------------
GRUPO = "rincon"
# Ventana de aluminio negro, fina, sin piezas solapadas.
A = 0.035
for nombre, y0, y1, z0, z1 in (("Izq", VY0, VY0 + A, VZ0, VZ1), ("Der", VY1 - A, VY1, VZ0, VZ1), ("Abajo", VY0 + A, VY1 - A, VZ0, VZ0 + A),
                               ("Arriba", VY0 + A, VY1 - A, VZ1 - A, VZ1), ("Centro", 0.485, 0.515, VZ0 + A, VZ1 - A)):
    caja("Ventana" + nombre, -2.11, -2.05, y0, y1, z0, z1, "Acero", bisel=0.004)
caja("Alfeizar", -2.05, -1.93, VY0 - 0.03, VY1 + 0.03, VZ0 - 0.028, VZ0 + 0.002, "Nogal", bisel=0.004)


def cortina(nombre, y0, y1, x=-1.885, z0=0.015, z1=2.485, ondas=6):
    bm = bmesh.new()
    nu, nv = ondas * 14, 26
    g = {}
    for j in range(nv + 1):
        t = j / nv
        for i in range(nu + 1):
            s = i / nu
            ab = 1 + 0.10 * (1 - t) ** 2                       # abre un poco abajo
            amp = 0.030 + 0.012 * (1 - t) + 0.006 * math.sin(7 * s + 3 * t)
            y = (y0 + y1) / 2 + (s - 0.5) * (y1 - y0) * ab + 0.006 * math.sin(2 * math.pi * ondas * 2 * s)
            g[i, j] = bm.verts.new((x + amp * math.sin(2 * math.pi * ondas * s + 0.5 * math.sin(3 * t + 9 * s)), y, z0 + t * (z1 - z0)))
    capa = bm.loops.layers.uv.new("UVMap")
    for j in range(nv):
        for i in range(nu):
            fa = bm.faces.new((g[i, j], g[i, j + 1], g[i + 1, j + 1], g[i + 1, j]))
            for lp, (a, b) in zip(fa.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))):
                lp[capa].uv = (a / nu * (y1 - y0) * 1.9 / 0.35, b / nv * (z1 - z0) / 0.35)
    bm.normal_update()
    ob = malla(nombre, bm, "Lino")
    s = ob.modifiers.new("s", "SOLIDIFY")
    s.thickness = 0.004
    ob["uv"] = 1
    return ob


cortina("CortinaA", -0.665, -0.36)
cortina("CortinaB", 1.38, 1.70)
caja("Riel", -1.90, -1.87, -0.69, 1.74, 2.485, 2.499, "Acero")

# Escritorio de nogal con patas de acero y cajonera.
caja("EscritorioTablero", -1.968, EX1, EY0, EY1, 0.715, 0.75, "Nogal", bisel=0.004)
for i, yy in enumerate((EY0 + 0.06, EY1 - 0.10)):
    caja(f"PataA{i}", -1.90, -1.86, yy, yy + 0.04, 0, 0.715, "Acero", bisel=0.003)
    caja(f"PataB{i}", -1.34, -1.30, yy, yy + 0.04, 0, 0.715, "Acero", bisel=0.003)
    caja(f"PataC{i}", -1.86, -1.34, yy, yy + 0.04, 0.0, 0.035, "Acero", bisel=0.003)
caja("Cajonera", -1.93, -1.36, 0.80, 1.22, 0.34, 0.712, "Nogal", bisel=0.003)
for k in range(2):
    z = 0.348 + k * 0.182
    caja(f"Cajon{k}", -1.358, -1.342, 0.806, 1.214, z, z + 0.174, "Nogal", bisel=0.003)
    caja(f"Tirador{k}", -1.341, -1.325, 0.95, 1.07, z + 0.135, z + 0.145, "Laton", bisel=0.003)
caja("Teclado", -1.475, -1.325, 0.17, 0.63, 0.754, 0.766, "Acero", bisel=0.003)
bm = bmesh.new()
for fi in range(5):
    y = 0.178
    for an in ([1] * 13 + [1.9] if fi != 0 else [1.3, 1.3, 1.3, 6.2, 1.3, 1.3, 1.3]):
        w = an * 0.0291 if fi else an * 0.0319
        x0, x1, y0, y1 = -1.333 - fi * 0.0274 - 0.0245, -1.333 - fi * 0.0274, y, y + w - 0.0032
        c = bmesh.ops.create_cube(bm, size=1.0)["verts"]
        for q in c:
            t = 0.0028 if q.co.z > 0 else 0
            q.co = Vector(((x0 + t) if q.co.x < 0 else (x1 - t), (y0 + t) if q.co.y < 0 else (y1 - t), 0.774 if q.co.z > 0 else 0.7655))
        y += w
malla("Teclas", bm, "Tecla", suave=False)
esfera("Raton", -1.42, 0.79, 0.762, 0.03, "Tecla", 1.75, 1.05, 0.62)
# Lámpara de mesa de seta, con pie de latón.
LX, LY = -1.83, -0.265     # pegada a la ventana y a la izquierda del monitor: no lo tapa ni de frente ni desde la silla
torno("LamparaPie", LX, LY, [(0.0, 0.75), (0.065, 0.75), (0.067, 0.757), (0.060, 0.764), (0.012, 0.770), (0.009, 0.79), (0.009, 0.95), (0.0, 0.95)], "Laton")
torno("LamparaPantalla", LX, LY, [(0.089, 0.922)] + [(0.091 * math.cos(a), 0.930 + 0.085 * math.sin(a)) for a in np.linspace(0, math.pi / 2, 14)], "Globo", lados=64)
# Taza.
torno("Taza", -1.40, -0.12, [(0.0, 0.752), (0.032, 0.752), (0.037, 0.760), (0.040, 0.835), (0.037, 0.837), (0.034, 0.765), (0.0, 0.763)], "Ceramica")
# Globos colgantes en la esquina.
GLOBOS = [(-1.52, 1.76, 2.24, 0.085), (-1.36, 1.62, 2.03, 0.070)]     # por encima de la lámina de la pared, sin taparla
for k, (x, y, z, r) in enumerate(GLOBOS):
    esfera(f"Globo{k}", x, y, z, r, "Globo")
    cilindro(f"GloboCable{k}", x, y, z + r + 0.03, ZB, 0.003, "Acero", lados=8)
    cilindro(f"GloboCasquillo{k}", x, y, z + r - 0.008, z + r + 0.035, 0.018, "Laton", lados=24)
# Planta alta en la esquina.
PXM, PYM = -1.52, 1.66
torno("MacetaN", PXM, PYM, [(0.0, 0.0), (0.12, 0.0), (0.135, 0.02), (0.168, 0.32), (0.166, 0.335), (0.152, 0.335), (0.146, 0.29), (0.0, 0.29)], "Ceramica")
torno("MacetaTierra", PXM, PYM, [(0.147, 0.292), (0.0, 0.298)], "Tierra")
r_ = np.random.default_rng(5)
bm = bmesh.new()
for h in range(26):
    a = h * 2.39996 + r_.normal() * 0.15
    largo, inc, an = r_.uniform(0.55, 0.98), r_.uniform(0.10, 0.62), r_.uniform(0.034, 0.055)
    dx, dy = math.cos(a), math.sin(a)
    # No atraviesa las paredes ni la vitrina.
    lim = min([(-1.80 - PXM) / dx if dx < -1e-3 else 9, (-1.19 - PXM) / dx if dx > 1e-3 else 9, (1.97 - PYM) / dy if dy > 1e-3 else 9, (1.40 - PYM) / dy if dy < -1e-3 else 9, 0.42])
    prev = None
    for s in range(13):
        t = s / 12
        rad = min(0.03 + largo * (inc * t + 0.42 * inc * t ** 3), 0.03 + lim * 0.93 * (1 - math.exp(-1.6 * t * largo * inc / max(lim, 0.05) * 1.6)))
        z = 0.29 + largo * (t - 0.38 * inc * t ** 2.6)
        w = an * (math.sin(math.pi * min(1, 0.09 + 0.91 * t) ** 0.72)) + 0.002
        c = Vector((PXM + dx * rad, PYM + dy * rad, z))
        lat = Vector((-dy, dx, 0)) * w
        fila = [bm.verts.new(c - lat + Vector((0, 0, w * 0.32))), bm.verts.new(c), bm.verts.new(c + lat + Vector((0, 0, w * 0.32)))]
        if prev:
            bm.faces.new((prev[0], prev[1], fila[1], fila[0]))
            bm.faces.new((prev[1], prev[2], fila[2], fila[1]))
        prev = fila
hojas = malla("PlantaHojas", bm, "Hoja")
hojas.modifiers.new("s", "SOLIDIFY").thickness = 0.0015

# Vitrina de nogal, sin solapes, con una tira de luz bajo cada balda.
VT = VH - 0.03
for nombre, x0, x1 in (("Izq", VX0, VX0 + 0.03), ("Der", VX1 - 0.03, VX1)):
    caja("Vitrina" + nombre, x0, x1, VYF - VD, VYF - 0.001, 0, VH, "Nogal", bisel=0.003)
caja("VitrinaTecho", VX0 + 0.03, VX1 - 0.03, VYF - VD + 0.002, VYF - 0.001, VT, VH - 0.001, "Nogal")
caja("VitrinaZocalo", VX0 + 0.03, VX1 - 0.03, VYF - VD + 0.006, VYF - 0.001, 0, 0.1, "Nogal")
caja("VitrinaFondo", VX0 + 0.03, VX1 - 0.03, VYF - 0.02, VYF - 0.012, 0.1, VT, "Nogal")
for k, z in enumerate((0.52, 0.98, 1.44)):
    caja(f"VitrinaBalda{k}", VX0 + 0.03, VX1 - 0.03, VYF - VD + 0.012, VYF - 0.02, z, z + 0.012, "Nogal", bisel=0.0015)
for k, z in enumerate((0.52, 0.98, 1.44, VT)):
    caja(f"VitrinaTira{k}", VX0 + 0.05, VX1 - 0.05, VYF - VD + 0.022, VYF - VD + 0.032, z - 0.005, z - 0.0005, "Tira")

GRUPO = "resto"
OPACOS[:] = [(o, "resto" if g == "casa" and not o.name.startswith(("Suelo", "Pared", "Techo", "Panel", "Liston", "Zocalo", "VentanaHueco")) else g) for o, g in OPACOS]
OPACOS[:] = [(o, "rincon" if o.name.startswith(("Monitor", "Brazo", "PS5", "Mando", "Alfombrilla")) else g) for o, g in OPACOS]
caja("ExpositorLadoA", KX, KX + KD, KY0, KY0 + 0.03, 0, KH, "Nogal", bisel=0.003)
caja("ExpositorLadoB", KX, KX + KD, KY1 - 0.03, KY1, 0, KH, "Nogal", bisel=0.003)
caja("ExpositorTecho", KX, KX + KD - 0.002, KY0 + 0.03, KY1 - 0.03, KH - 0.03, KH - 0.001, "Nogal")
caja("ExpositorZocalo", KX, KX + KD - 0.005, KY0 + 0.03, KY1 - 0.03, 0, 0.08, "Nogal")

# --- UV en metros, con la veta a lo largo de cada pieza ----------------------------------------------------------
MOSAICO = {"Nogal": (1.0, 0.5), "MaderaClara": (1.0, 0.5), "Roble": (1.8, 1.8), "LadrilloN": (1.84, 1.5), "YesoN": (1, 1), "Techo": (1, 1),
           "Tela": (0.4, 0.4), "Cojin": (0.4, 0.4)}
rg = np.random.default_rng(3)
for ob, g in OPACOS:
    me = ob.data
    if ob.modifiers:
        bpy.context.view_layer.objects.active = ob
        for md in list(ob.modifiers):
            bpy.ops.object.modifier_apply(modifier=md.name)
        me = ob.data
    nm = me.materials[0].name.split(".")[0]
    if me.uv_layers:
        continue
    tu, tv = MOSAICO.get(nm, (0.35, 0.35))
    co = np.array([q.co[:] for q in me.vertices])
    dim = co.max(0) - co.min(0)
    veta = 1 if nm == "Roble" else 0 if nm == "LadrilloN" else int(dim.argmax())
    of = (0, 0) if nm in ("Roble", "LadrilloN") else rg.random(2)
    capa = me.uv_layers.new(name="UVMap").data
    for p in me.polygons:
        n = max(range(3), key=lambda i: abs(p.normal[i]))
        ejes = [i for i in range(3) if i != n]
        u = veta if veta in ejes else ejes[0]
        w = [i for i in ejes if i != u][0]
        for li, vi in zip(p.loop_indices, p.vertices):
            c = me.vertices[vi].co
            capa[li].uv = (c[u] / tu + of[0], c[w] / tv + of[1])

# --- Luces: hora dorada por la ventana y lámparas cálidas ----------------------------------------------------------
mundo = bpy.data.worlds.new("Mundo")
escena.world = mundo
mundo.use_nodes = True
mundo.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.30, 0.42, 1)
mundo.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8


def luz(nombre, tipo, energia, color, loc, hacia=(0, 0, -1), tam=(0.1, 0.1), radio=0.05):
    d = bpy.data.lights.new(nombre, tipo)
    d.energy, d.color = energia, color
    if tipo == "AREA":
        d.shape, d.size, d.size_y = "RECTANGLE", tam[0], tam[1]
    elif tipo == "POINT":
        d.shadow_soft_size = radio
    o = bpy.data.objects.new(nombre, d)
    o.location = loc
    o.rotation_euler = Vector(hacia).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = o.visible_glossy = False
    col.objects.link(o)
    return o


CAL = (1.0, 0.64, 0.33)
sol = luz("Sol", "SUN", float(os.environ.get("SOL", "9")), (1.0, 0.52, 0.24), (0, 0, 5), (1.0, 0.10, -0.74))
sol.data.angle = math.radians(1.2)
luz("Ventana", "AREA", 34, (0.95, 0.66, 0.72), (-2.16, 0.5, 1.575), (1, 0, 0), (1.5, 1.25))
R = 2 - AF + 0.09                                       # tiras del foso, mirando hacia el techo y el centro
for nx, ny in ((1, 0), (-1, 0), (0, 1), (0, -1)):
    o = luz(f"Foso{nx}{ny}", "AREA", 20, CAL, (-nx * R, -ny * R, ZB + 0.06), (nx * 0.45, ny * 0.45, 1), (0.03, 3.5) if nx else (3.5, 0.03))
    if nx:                                              # el lado largo, a lo largo de la pared
        o.rotation_euler = Vector((nx * 0.45, 0, 1)).to_track_quat("-Z", "X").to_euler()
        o.data.size, o.data.size_y = 0.03, 3.5
        q = Vector((nx * 0.45, 0, 1)).normalized()
        from mathutils import Matrix as _M
        zz = -q
        yy = Vector((0, 1, 0))
        o.rotation_euler = _M((yy.cross(zz), yy, zz)).transposed().to_euler()
    else:
        zz = -Vector((0, ny * 0.45, 1)).normalized()
        xx = Vector((1, 0, 0))
        from mathutils import Matrix as _M
        o.rotation_euler = _M((xx, zz.cross(xx), zz)).transposed().to_euler()
luz("Mesa", "POINT", 5.5, CAL, (LX, LY, 0.95), radio=0.05)
for k, (x, y, z, r) in enumerate(GLOBOS):
    luz(f"LuzGlobo{k}", "POINT", 9 - 2 * k, CAL, (x, y, z), radio=r * 0.9)
for k, z in enumerate((0.52, 0.98, 1.44, VT)):
    luz(f"LuzVitrina{k}", "AREA", 3.6, CAL, ((VX0 + VX1) / 2, VYF - VD + 0.028, z - 0.007), (0, 0.55, -1), (0.8, 0.01))
luz("LuzMonitores", "AREA", 2.4, (0.55, 0.68, 1.0), (-1.80, 0.45, 1.05), (1, 0, -0.1), (1.2, 0.34))
luz("LuzTrasMonitores", "AREA", 5, CAL, (-1.955, 0.5, 0.775), (-0.35, 0, 1), (0.012, 1.4))
luz("LuzPS", "AREA", 5, CAL, (KX + KD - 0.05, (KY0 + KY1) / 2, KH - 0.045), (-0.4, 0, -1), (0.02, 0.9))
luz("Aplique", "POINT", 14, CAL, (1.75, -0.5, 1.85), radio=0.1)          # lámparas del resto de la habitación
luz("ApliqueB", "POINT", 9, CAL, (0.3, -1.7, 1.75), radio=0.1)

# LED=1: solo la luz de las tiras de la vitrina, para poder cambiarla de color en la web (luz-led-*.png).
SOLO_LED = os.environ.get("LED") == "1"
if SOLO_LED:
    for o in [o for o in bpy.data.objects if o.type == "LIGHT" and not o.name.startswith("LuzVitrina")]:
        bpy.data.objects.remove(o)
    mundo.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
    for m in bpy.data.materials:
        if m.use_nodes and "Principled BSDF" in m.node_tree.nodes:
            m.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0

# --- Unir por grupos -----------------------------------------------------------------------------------------
def unir(grupo, nombre):
    obs = [o for o, g in OPACOS if g == grupo]
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = nombre
    if grupo in ("casa", "resto"):                      # lo que nunca se ve, fuera
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < (-G + 0.01 if grupo == "casa" else 0.002)
                                   or f.normal.y > 0.9 and f.calc_center_median().y > (2 + G - 0.01 if grupo == "casa" else 1.9985)
                                   or f.normal.x < -0.9 and f.calc_center_median().x < -1.995 and grupo == "casa"], context="FACES")
        bm.to_mesh(ob.data)
        bm.free()
    return ob


GRUPOS = [("casa", "Casa", 4096), ("rincon", "Rincon", 4096), ("resto", "Resto", 2048), ("silla", "Silla", 2048), ("alfombra", "Alfombra", 512)]
OBS = [(unir(g, n), n, max(64, int(t * ESCALA))) for g, n, t in GRUPOS]

# Las lámparas no se tapan a sí mismas: lo que brilla no hace sombra.
for nm in ("Globo", "Tira"):
    nt = M[nm].node_tree
    tr, mx, lp = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader"), nt.nodes.new("ShaderNodeLightPath")
    nt.links.new(lp.outputs["Is Shadow Ray"], mx.inputs[0])
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], mx.inputs[1])
    nt.links.new(tr.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], nt.nodes["Material Output"].inputs["Surface"])

# --- Horneado de la luz en tres direcciones ---------------------------------------------------------------------
# Solo en el primer rayo (el que hornea) la normal se inclina hacia cada dirección de la base; los rebotes, normales.
gr = bpy.data.node_groups.new("Inclina", "ShaderNodeTree")
gr.interface.new_socket("N", in_out="OUTPUT", socket_type="NodeSocketVector")
gn = gr.nodes
geo, lp, sal = gn.new("ShaderNodeNewGeometry"), gn.new("ShaderNodeLightPath"), gn.new("NodeGroupOutput")
base = gn.new("ShaderNodeCombineXYZ")


def vm(op, *ins):
    n = gn.new("ShaderNodeVectorMath")
    n.operation = op
    for i, s in enumerate(ins):
        if hasattr(s, "links"):
            gr.links.new(s, n.inputs[i])
        else:
            n.inputs[i].default_value = s
    return n


def esc(vec, comp):
    n = vm("SCALE", vec)
    gr.links.new(comp, n.inputs["Scale"])
    return n.outputs[0]


N = geo.outputs["Normal"]
sepn = gn.new("ShaderNodeSeparateXYZ")
gr.links.new(N, sepn.inputs[0])
ab = gn.new("ShaderNodeMath")
ab.operation = "ABSOLUTE"
gr.links.new(sepn.outputs[2], ab.inputs[0])
gt = gn.new("ShaderNodeMath")
gt.operation = "GREATER_THAN"
gr.links.new(ab.outputs[0], gt.inputs[0])
gt.inputs[1].default_value = 0.9
ref = gn.new("ShaderNodeMix")
ref.data_type = "VECTOR"
gr.links.new(gt.outputs[0], ref.inputs[0])
ref.inputs[4].default_value, ref.inputs[5].default_value = (0, 0, 1), (1, 0, 0)
T = vm("NORMALIZE", vm("CROSS_PRODUCT", ref.outputs[1], N).outputs[0]).outputs[0]
B = vm("CROSS_PRODUCT", N, T).outputs[0]
sb = gn.new("ShaderNodeSeparateXYZ")
gr.links.new(base.outputs[0], sb.inputs[0])
incl = vm("NORMALIZE", vm("ADD", vm("ADD", esc(T, sb.outputs[0]), esc(B, sb.outputs[1])).outputs[0], esc(N, sb.outputs[2])).outputs[0]).outputs[0]
mz = gn.new("ShaderNodeMix")
mz.data_type = "VECTOR"
gr.links.new(lp.outputs["Is Camera Ray"], mz.inputs[0])
gr.links.new(N, mz.inputs[4])
gr.links.new(incl, mz.inputs[5])
gr.links.new(mz.outputs[1], sal.inputs[0])
HL2 = [(-1 / math.sqrt(6), -1 / math.sqrt(2), 1 / math.sqrt(3)), (-1 / math.sqrt(6), 1 / math.sqrt(2), 1 / math.sqrt(3)), (math.sqrt(2 / 3), 0, 1 / math.sqrt(3))]

escena.render.engine = "CYCLES"
escena.cycles.device = "CPU"
escena.cycles.max_bounces = 7
escena.cycles.sample_clamp_indirect = 6
escena.render.bake.margin = max(3, int(10 * ESCALA))
escena.view_settings.view_transform = "Raw"
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
col.objects.link(cam)
escena.camera = cam


def limpiar(img, tam):
    escena.use_nodes = True
    tree = escena.node_tree
    tree.nodes.clear()
    ni, dn, co = tree.nodes.new("CompositorNodeImage"), tree.nodes.new("CompositorNodeDenoise"), tree.nodes.new("CompositorNodeComposite")
    ni.image = img
    tree.links.new(ni.outputs["Image"], dn.inputs["Image"])
    tree.links.new(dn.outputs["Image"], co.inputs["Image"])
    escena.render.engine = "BLENDER_WORKBENCH"
    escena.render.resolution_x = escena.render.resolution_y = tam
    s = escena.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "OPEN_EXR", "RGB", "32"
    escena.render.filepath = f"{TMP}/l.exr"
    bpy.ops.render.render(write_still=True)
    escena.render.engine = "CYCLES"
    escena.use_nodes = False
    r = bpy.data.images.load(f"{TMP}/l.exr")
    a = np.empty(tam * tam * 4, np.float32)
    r.pixels.foreach_get(a)
    bpy.data.images.remove(r)
    return a.reshape(tam, tam, 4)


TOPE = 4.0        # luz máxima que cabe en el mapa (codificado con raíz cuadrada)
SOLO = [s for s in os.environ.get("SOLO", "").split(",") if s]
azar = np.random.default_rng(1)
usados = set()
for ob, nombre, tam in OBS:
    capa = ob.data.uv_layers.new(name="Lightmap")
    ob.data.uv_layers.active = capa
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    mg = 0.0016 if tam > 1500 * ESCALA else 0.004
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=mg, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for i, m in enumerate(ob.data.materials):
        m = ob.data.materials[i] = m.copy() if m.name in usados else m
        usados.add(m.name)
        nt = m.node_tree
        g = nt.nodes.new("ShaderNodeGroup")
        g.node_tree, g.name = gr, "Inclina"
        nt.links.new(g.outputs[0], nt.nodes["Principled BSDF"].inputs["Normal"])

for ob, nombre, tam in OBS:
    if SOLO and nombre not in SOLO:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    img = bpy.data.images.new("H_" + nombre, tam, tam, alpha=False, float_buffer=True)
    for m in ob.data.materials:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image, n.name = img, "Horno"
        m.node_tree.nodes.active = n
    escena.cycles.samples = MU
    for k, d in enumerate(HL2):
        for i in range(3):
            base.inputs[i].default_value = d[i]
        gr.update_tag()
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True)
        a = limpiar(img, tam)
        print(f"{nombre} {k}: media {a[..., :3].mean():.3f} p99 {np.percentile(a[..., :3], 99):.2f}", flush=True)
        q = np.sqrt(np.clip(a[..., :3] / TOPE, 0, 1)) + (azar.random((tam, tam, 1)) - 0.5) / 255
        png = bpy.data.images.new("sal", tam, tam, alpha=False)
        png.colorspace_settings.name = "Non-Color"
        px = np.ones((tam, tam, 4), np.float32)
        px[..., :3] = np.clip(q, 0, 1)
        png.pixels.foreach_set(px.ravel())
        png.file_format, png.filepath_raw = "PNG", os.path.join(SAL, f"luz-{'led' if SOLO_LED else nombre.lower()}-{k}.png")
        png.save()
        bpy.data.images.remove(png)
    bpy.data.images.remove(img)

# --- Entorno para los reflejos: panorámica HDR desde el centro ---------------------------------------------------
for i in range(3):
    base.inputs[i].default_value = (0, 0, 1)[i]
if not SOLO or "Entorno" in SOLO:
    cam.data.type = "PANO"
    cam.data.panorama_type = "EQUIRECTANGULAR"
    cam.location = (0.1, 0.3, 1.25)
    cam.rotation_euler = (math.radians(90), 0, math.radians(-90))
    escena.render.resolution_x, escena.render.resolution_y = 512, 256
    s = escena.render.image_settings
    s.file_format = "HDR"
    escena.cycles.samples, escena.cycles.use_denoising = max(48, MU), True
    escena.render.filepath = os.path.join(SAL, "entorno.hdr")
    bpy.ops.render.render(write_still=True)

# --- Exportar ------------------------------------------------------------------------------------------------
for ob, nombre, _t in OBS:
    for m in ob.data.materials:
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.name.startswith(("Inclina", "Horno", "Mix Shader"))]:
            if n.type == "MIX_SHADER":
                nt.links.new(nt.nodes["Principled BSDF"].outputs[0], nt.nodes["Material Output"].inputs["Surface"])
            nt.nodes.remove(n)
        m.use_backface_culling = True
for z in ZONAS + ANCLAS:
    z.select_set(True)
bpy.ops.object.select_all(action="DESELECT")
for ob in [o for o, _n, _t in OBS] + ZONAS + ANCLAS:
    ob.select_set(True)
glb = os.path.join(SAL, "rincon.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_yup=True, export_image_format="JPEG",
                          export_image_quality=90, export_materials="EXPORT")
print("GLB", os.path.getsize(glb), "tri", sum(len(o.data.loop_triangles) or len(o.data.polygons) for o, _n, _t in OBS), flush=True)
