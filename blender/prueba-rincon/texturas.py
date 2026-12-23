"""Materiales de la PRUEBA del rincón: color, normales y rugosidad en mosaico (sin costuras), hechos con ruido
periódico (FFT), sin descargar nada.

    docker run --rm -v "${PWD}:/work" mi-coleccion-blender -P blender/prueba-rincon/texturas.py
"""
import os

import bpy
import numpy as np

SAL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "texturas")
os.makedirs(SAL, exist_ok=True)
rng = np.random.default_rng(7)


def ruido(n, fx, fy, caida=1.0, semilla=0):
    """Ruido periódico n×n, 0..1; fx, fy = ciclos dominantes por mosaico (anisótropo si son distintos)."""
    r = np.random.default_rng(semilla)
    f = np.fft.fft2(r.standard_normal((n, n)))
    kx, ky = np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n
    k = np.sqrt((kx[None, :] / fx) ** 2 + (ky[:, None] / fy) ** 2)
    f *= 1.0 / (1.0 + k ** 2) ** caida
    f[0, 0] = 0
    a = np.real(np.fft.ifft2(f))
    a = (a - a.mean()) / a.std()
    return np.clip(a * 0.18 + 0.5, 0, 1)


def normales(h, fuerza):
    """h en metros-equivalentes × resolución: normal en espacio tangente (OpenGL, +Y arriba)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * fuerza
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * fuerza
    v = np.stack([-dx, -dy, np.ones_like(h)], -1)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def guardar(nombre, a):
    """a: filas de abajo arriba (como las UV), ya codificado."""
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, -1)
    n, m = a.shape[:2]
    img = bpy.data.images.new(nombre, m, n, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    px = np.ones((n, m, 4), np.float32)
    px[..., :3] = np.clip(a, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.file_format = "PNG"
    img.filepath_raw = os.path.join(SAL, nombre + ".png")
    img.save()
    print(nombre, flush=True)


def mezcla(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def veta(n, semilla):
    """Madera con la veta a lo largo de u: (tono 0..1, poro 0..1)."""
    deforma = ruido(n, 1, 5, 1.8, semilla) - 0.5
    v = np.arange(n)[:, None] / n
    anillos = 0.5 + 0.5 * np.sin(2 * np.pi * (v * 11 + deforma * 4))
    fino = ruido(n, 3, 160, 1.0, semilla + 1)
    medio = ruido(n, 2, 34, 1.3, semilla + 2)
    poro = np.clip((ruido(n, 14, 420, 0.9, semilla + 3) - 0.62) * 5, 0, 1)
    return np.clip(0.15 * anillos ** 1.5 + 0.48 * medio + 0.5 * fino - 0.06, 0, 1), poro


def madera(nombre, osc, cla, semilla, n=1024):
    t, p = veta(n, semilla)
    c = mezcla(np.array(osc), np.array(cla), t) * (1 - 0.35 * p[..., None])
    guardar(nombre + "-color", srgb(c))
    guardar(nombre + "-normal", normales(t * 0.25 - p * 0.8, 0.9))
    guardar(nombre + "-rug", np.clip(0.40 + 0.16 * (1 - t) + 0.25 * p, 0, 1))


# Nogal (muebles y listones) y roble (suelo, por tablas).
madera("nogal", (0.075, 0.033, 0.016), (0.30, 0.155, 0.08), 11)


def tarima(n=2048, filas=10, largo=2):
    """Mosaico de 1,8 × 1,8 m: 10 tablas de 18 cm, dos piezas por fila con la junta al azar, bisel en las juntas."""
    t0, p0 = veta(n, 31)
    alto = n / filas
    yy, xx = np.mgrid[0:n, 0:n]
    fila = (yy / alto).astype(int)
    corr = rng.random(filas)
    xs = (xx / n + corr[fila]) % 1.0
    pieza = (xs * largo).astype(int)
    ident = fila * largo + pieza
    # Cada tabla coge la veta de otro sitio y su propio tono.
    dy, dx = rng.integers(0, n, filas * largo), rng.integers(0, n, filas * largo)
    t = t0[(yy + dy[ident]) % n, (xx + dx[ident]) % n]
    p = p0[(yy + dy[ident]) % n, (xx + dx[ident]) % n]
    tono = 0.80 + 0.38 * rng.random(filas * largo)
    calido = rng.random(filas * largo)
    c = mezcla(np.array((0.17, 0.085, 0.04)), np.array((0.47, 0.285, 0.15)), t) * tono[ident][..., None]
    c = c * (1 + (calido[ident][..., None] - 0.5) * np.array((0.10, 0.0, -0.14))) * (1 - 0.3 * p[..., None])
    fy = (yy % alto) / alto * 0.18                       # metros dentro de la tabla
    fx = (xs * largo % 1.0) * 1.8 / largo
    d = np.minimum(np.minimum(fy, 0.18 - fy), np.minimum(fx, 1.8 / largo - fx))
    junta = np.clip(d / 0.0028, 0, 1)
    bis = junta ** 0.6
    c *= (0.25 + 0.75 * bis)[..., None]
    guardar("roble-color", srgb(c))
    guardar("roble-normal", normales(t * 0.35 - p * 0.9 + bis * 2.2, 0.8))
    guardar("roble-rug", np.clip(0.30 + 0.13 * (1 - t) + 0.25 * p + 0.5 * (1 - bis) + 0.10 * (ruido(n, 6, 6, 1.4, 44) - 0.5), 0, 1))


tarima()


def ladrillo(n=2048, cols=8, filas=20):
    """Mosaico de 1,84 × 1,5 m: ladrillo a soga de 23 × 7,5 cm con cantos rotos, poros y junta hundida."""
    yy, xx = np.mgrid[0:n, 0:n]
    lx, ly = 1.84, 1.5
    wx, wy = ruido(n, 40, 34, 1.2, 51) - 0.5, ruido(n, 40, 34, 1.2, 52) - 0.5
    gx, gy = ruido(n, 9, 8, 1.6, 53) - 0.5, ruido(n, 9, 8, 1.6, 54) - 0.5
    X = xx / n * lx + wx * 0.006 + gx * 0.007
    Y = yy / n * ly + wy * 0.005 + gy * 0.006
    bh, bw = ly / filas, lx / cols
    f = np.floor(Y / bh).astype(int) % filas
    Xs = X + (f % 2) * bw / 2
    k = np.floor(Xs / bw).astype(int) % cols
    ident = f * cols + k
    fx, fy = Xs % bw, Y % bh
    m = cols * filas
    j = 0.0052
    d = np.minimum(np.minimum(fx, bw - fx) - j, np.minimum(fy, bh - fy) - j)
    cuerpo = np.clip(d / 0.004, 0, 1)
    cuerpo = cuerpo * cuerpo * (3 - 2 * cuerpo)
    grano, poros = ruido(n, 190, 160, 0.9, 55), np.clip((ruido(n, 90, 75, 1.1, 56) - 0.66) * 6, 0, 1)
    mancha = ruido(n, 14, 12, 1.3, 57)
    tono, mez = 0.72 + 0.5 * rng.random(m), rng.random(m)
    base = np.array((0.235, 0.075, 0.042)) * (1 - mez[:, None]) + np.array((0.40, 0.165, 0.092)) * mez[:, None]
    quemado = rng.random(m) < 0.12
    base[quemado] *= 0.55
    c = base[ident] * tono[ident][..., None] * (0.72 + 0.56 * mancha)[..., None] * (0.85 + 0.3 * grano)[..., None]
    c *= (1 - 0.45 * poros)[..., None]
    mort = np.array((0.36, 0.315, 0.26)) * (0.78 + 0.44 * ruido(n, 70, 60, 1.0, 58))[..., None]
    sucio = np.clip((ruido(n, 7, 6, 1.4, 59) - 0.56) * 2.2, 0, 0.35)
    c = mezcla(mort, c, cuerpo)
    c = mezcla(c, mort * 0.9, sucio * cuerpo)            # restos de mortero sobre alguna cara
    c *= (1 - 0.38 * np.exp(-(d / 0.0035) ** 2))[..., None]   # sombra en el canto
    sal = (rng.random(m) - 0.5)[ident]
    alt = cuerpo * (7.0 + 2.2 * sal) + grano * 1.1 - poros * 2.4 * cuerpo + mancha * 1.4
    guardar("ladrillo-color", srgb(c))
    guardar("ladrillo-normal", normales(alt, 0.34))
    guardar("ladrillo-rug", np.clip(0.88 - 0.12 * cuerpo * grano, 0, 1))


ladrillo()


def tela(nombre, col, n=1024, hilos=128, fuerza=0.55):
    yy, xx = np.mgrid[0:n, 0:n]
    u, v = xx / n * hilos, yy / n * hilos
    irr = (ruido(n, 5, 90, 1.0, 61) - 0.5), (ruido(n, 90, 5, 1.0, 62) - 0.5)
    par = (np.floor(u) + np.floor(v)) % 2
    a, b = np.abs(np.sin(np.pi * u)) * (1 + irr[1]), np.abs(np.sin(np.pi * v)) * (1 + irr[0])
    h = np.where(par > 0, a * (0.6 + 0.4 * b), b * (0.6 + 0.4 * a))
    c = np.array(col) * (0.62 + 0.5 * h + 0.35 * (irr[0] + irr[1]))[..., None]
    guardar(nombre + "-color", srgb(c))
    guardar(nombre + "-normal", normales(h, fuerza))


tela("lino", (0.60, 0.52, 0.42))
g = ruido(1024, 60, 60, 1.0, 71) * 0.6 + ruido(1024, 9, 9, 1.5, 72) * 0.8
guardar("yeso-normal", normales(g, 1.0))
