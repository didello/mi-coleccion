# Mi Colección

Una habitación 3D con tu colección de cartas (Pokémon, Dragon Ball, fútbol), productos sellados, videojuegos, VHS y láminas, cada pieza en su mueble. Se instala en el móvil como una app y revisa los precios cada día.

- **Muebles:** marcos de cartas (en slab si están gradeadas), vitrina de sellados y varios, expositor de PlayStation. Cada pieza tiene su precio debajo; al tocarla, su ficha: visor 3D, valor, tendencia, precios de mercado (raw, PSA 9 y PSA 10), últimas ventas, editar, vender y borrar.
- **Monitor izquierdo:** Resumen, Colección (lista con buscador), Evolución y Ventas (con «Deshacer venta»).
- **Monitor derecho:** Objetivos, con precio objetivo, búsqueda en eBay y «Ya lo tengo».
- **Topps:** el catálogo de las cartas Topps × Pokémon (1999–2004) sigue guardado en Supabase, aunque de momento no tiene sitio en la habitación.

## Cómo está montado

| Pieza | Herramienta |
|---|---|
| Web (HTML, CSS y JavaScript, sin framework) | [Vite](https://vite.dev) + PWA (instalable, funciona sin conexión) |
| Datos, fotos y cuentas | [Supabase](https://supabase.com) (Postgres con RLS, Storage y Auth) |
| Publicación | GitHub Pages, con cada `push` a `main` |
| Revisión diaria de precios | GitHub Actions, todos los días a las 12:00 UTC |

```
index.html                  la página (estilos y ventanas)
src/habitacion.js           la habitación: cámara, muebles, avisos y formularios
src/coleccion.js            lee y guarda en Supabase y monta las piezas en 3D
src/ficha.js                ficha completa de una pieza
src/pantallas.js            los dos monitores del escritorio
src/pantallas-movil.js      los monitores a pantalla completa en el móvil
src/acceso.js               entrar, crear cuenta y recuperar contraseña
src/slab3d.js, caja3d.js    dibujos del slab de gradeo y de las cajas de PS1
public/habitacion/          modelo de la habitación y fondo
public/modelos/             modelos 3D de las piezas
blender/                    de dónde salen los modelos
scripts/update-prices.mjs   revisión diaria de precios
scripts/lib/pricecharting.mjs  lectura de PriceCharting / SportsCardsPro
scripts/foto-oficial.mjs    imagen oficial de una pieza (714×1000), desde Actions
supabase/schema.sql         tablas, permisos y almacenamiento
```

### Datos

Todo se guarda en la tabla `documents` como documentos JSON agrupados por colección:

- `items`: cada pieza (nombre, tipo, nota, cantidad, pagado, valor, fuente, historial…).
- `media`: imagen oficial, precios de mercado y población PSA de cada pieza.
- `wishlist`: objetivos.
- `topps`: cartas Topps marcadas con ★.
- `meta`: resumen diario (`summary`), ajustes (`settings`) y catálogo Topps (`topps`).

Cada fila tiene `user_id`, y las políticas RLS hacen que cada cuenta solo vea lo suyo.

### Precios

La revisión diaria (`.github/workflows/precios.yml`):

1. Actualiza las piezas con fuente **Guía** que tienen enlace de PriceCharting o SportsCardsPro, usando la columna que corresponde a su nota (raw, PSA 9, PSA 10 o sellado).
   - **Sellados:** en vez del precio de la guía, la **mediana de sus últimas 10 ventas cerradas** de los últimos 30 días (las de la ficha de PriceCharting: eBay y TCGplayer), sin lotes, «Day & Night» ni cajas abiertas. Si hay menos de 3, las 5 últimas de 90 días; sin ventas suficientes, la guía. La ficha lo indica con un aviso.
2. Deja igual las de **sin comparables** o con **valor puesto a mano**. Las de **eBay** con enlace se vigilan: si la guía da un precio parecido (±20 %) al puesto a mano, pasan a **Guía** solas.
3. Busca en PriceCharting la ficha de las piezas nuevas sin enlace (Pokémon, Dragon Ball y videojuegos), una sola vez por pieza. Si la encuentra, guarda el enlace: sin valor, pasa a **Guía**; con valor a mano, pasa a **Guía** solo si el precio se parece (±20 %), y si no, avisa en la ficha por si es otra versión. Para acertar, conviene rellenar el set y poner el código de la carta en el nombre (por ejemplo `BT9-115` o `#244`).
4. Añade el punto del día al historial de todas. Si faltan días, los rellena con el último valor.
5. Guarda el total del día en el resumen.

Las piezas marcadas como **Vendida** (campo `sold: { d, price }`) pasan a la pestaña **Ventas**: dejan de contar en totales, gráficos, álbumes y avisos, y la revisión diaria ya no las toca. «Deshacer venta» las devuelve a la colección.

En las piezas con precio de la guía, la revisión diaria guarda también sus **3 últimas ventas cerradas** de la ficha de PriceCharting (campo `lastSales: [{ d, p, t, u }]`: fecha, precio, título y enlace a eBay), de la columna de su nota. La ficha las muestra en «Precios de mercado»; si la pieza no tiene precio de la guía, avisa de que no se pueden confirmar ventas.

Se puede lanzar a mano desde **Actions → Revisión diaria de precios → Run workflow**, con la opción de simulación para ver qué cambiaría sin guardar nada.

> Una pieza nueva con enlace de PriceCharting o SportsCardsPro y sin valor pasa a **Guía** en la siguiente revisión. Si escribes un valor a mano en su ficha, la revisión deja de tocarla.
>
> El enlace es el de la carta, no el de una nota concreta: la revisión elige la columna (raw, PSA 9, PSA 10…) según la nota de la pieza. Si esa columna está vacía, guarda los precios que sí haya y avisa en la ficha para usar **ventas de eBay**: se marca la casilla, se abren las ventas cerradas con «Ver ventas en eBay» y se escribe el precio en «Valor manual».

## Puesta en marcha

1. **Supabase:** abre el SQL Editor del proyecto, pega `supabase/schema.sql` y ejecútalo.
2. **Supabase → Authentication → URL Configuration:** en *Site URL* pon la dirección de la web (`https://<usuario>.github.io/mi-coleccion/`) y añádela también en *Redirect URLs*.
3. **GitHub → Settings → Pages:** en *Source* elige **GitHub Actions**.
4. **GitHub → Settings → Secrets and variables → Actions:** crea el secreto `SUPABASE_SECRET_KEY` con la clave **secret** de Supabase (Project Settings → API Keys). Esta clave no va nunca en el código.
5. Entra en la web y crea tu cuenta.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173 (sin sesión: «Ver la copia de prueba», con migracion/importar.json)
npm run build      # genera dist/
npm run icons      # regenera los iconos desde public/favicon.svg
```

Para probar la revisión de precios en local sin guardar nada:

```bash
SUPABASE_URL=https://krxebauuphwraepjmvyt.supabase.co SUPABASE_SECRET_KEY=... DRY_RUN=1 npm run precios
```

La clave pública (`sb_publishable_…`) está en `src/supabase.js` porque está pensada para ir en la web: lo que protege los datos son las políticas RLS.

Los precios de mercado no incluyen sales tax, envío ni comisiones.
