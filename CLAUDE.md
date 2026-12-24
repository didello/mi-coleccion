# Notas para Claude

## Precios de ventas de eBay (mensual)

Algunas piezas no tienen datos en PriceCharting: sobre todo cartas de Dragon Ball gradeadas y algunos productos sellados nuevos (por ejemplo, la caja B32 Chromatic Ascension). Esas piezas se valoran con ventas reales de eBay en vez de con la guía.

- **Quién y cuándo:** Claude Duet lo hace a mano el día 1 de cada mes, con el sí de Diego. Entra en eBay, calcula la mediana de las últimas 10 ventas cerradas de cada pieza (en las gradeadas, solo ventas de la misma empresa y nota) y la escribe en la ficha de la pieza, en «Valor manual», con la casilla «Usar ventas de eBay» marcada.
- **En los datos:** esas piezas quedan con `source: "ebay"` en su documento de `items`.
- **La revisión diaria no las pisa nunca:** `scripts/update-prices.mjs` deja su valor como está y solo les añade el punto del día al historial. Aunque tengan enlace de PriceCharting y la guía dé un precio parecido, siguen con eBay (antes pasaban solas a «Guía» si la guía estaba a ±20 %; Diego lo quitó el 24 dic 2026 porque estas cartas tienen poco mercado y la guía se aleja mucho de las ventas reales).
- **Cuando PriceCharting tenga datos:** no se pasan a la guía. Siguen con la revisión manual de Claude Duet. Solo se les quita la marca «Usar ventas de eBay» si Diego lo pide.
- **No cambiar sin hablarlo con Diego:** cualquier cambio en `update-prices.mjs` tiene que seguir respetando las piezas con `source: "ebay"`.

## Ventas de eBay en la ficha (piezas con «Usar ventas de eBay»)

PriceCharting no tiene ventas de estas piezas, así que su ficha usaba un hueco vacío. Desde el 21 dic 2026:

- **Dónde están:** en el documento de la pieza (`items`), campo `ebaySales`: `[{ d, p, t, n, o }]` = fecha, precio USD sin envío, título corto, número de artículo de eBay y `o: true` si se aceptó una oferta (el precio es el publicado; el real fue más bajo). Código en `src/ventas-ebay.js`.
- **Qué se ve:** en la ficha de la pieza (`src/ficha.js`), «Últimas ventas (eBay)» enseña las 5 últimas con enlace a cada venta, y la gráfica dibuja como puntos verdes las ventas de eBay del último año y, como línea amarilla (el papel que hace el precio mensual de PriceCharting en las demás piezas), la mediana de las últimas 10 ventas de eBay en cada fecha con ventas (`medianaMovil` en `src/ficha.js`). Con una sola venta no hay línea, solo el punto. Aunque la pieza tenga gráfica de PriceCharting guardada, con «Usar ventas de eBay» se usa siempre la de eBay. Los sellados con eBay explican que su precio sale de ventas de eBay.
- **Cómo se añaden ventas nuevas:** en la vista sin 3D (`src/sinwebgl.js`, la que abre el navegador en la nube en GitHub Pages), en la fila de la pieza, «Ventas de eBay apuntadas» → pegar líneas con el mismo formato del registro de ventas de Claude Duet: `AAAA-MM-DD | precio | sí/no | título | número de artículo` (una por línea) → «Añadir ventas». No repite números de artículo, así que se puede pegar el registro entero otra vez. Necesita la sesión de Diego (él escribe la contraseña en el formulario seguro).
- **Comprobar:** pulsando el nombre de la pieza en esa vista se abre la parte de arriba de su ficha (la misma que en la habitación), con la gráfica y las últimas ventas.
- **La revisión diaria no lo toca:** `scripts/update-prices.mjs` guarda la pieza entera y conserva `ebaySales`. Si la pieza pasa a «Guía», la ficha vuelve a usar las ventas de PriceCharting.

Este repositorio es público: aquí no van precios, listas de piezas ni claves.

## Vista sin 3D (navegadores sin WebGL)

- La página arranca en `src/inicio.js`. Si el navegador tiene WebGL carga `src/habitacion.js` (la habitación 3D, sin cambios).
- Si no hay WebGL (por ejemplo, el navegador en la nube que usa Claude), carga `src/sinwebgl.js`: el mismo acceso a la cuenta (`acceso.js`) y, al entrar, una lista sencilla de las piezas (nombre, set, nota, código, valor y fuente) con buscador.
- Desde cada fila se puede poner el «Valor manual» y marcar «Usar ventas de eBay». Guarda el mismo cambio que la ficha de la habitación (`doc_merge` con `value`, `source`, `sourceName`, `valueDate` e `history`).
- Así Claude puede entrar en la app y poner los precios mensuales de eBay sin WebGL. Nada se guarda si no se pulsa «Guardar», y Claude solo lo hace con el sí de Diego.

## La habitación (diseño y navegación)

- `src/habitacion.js` es la navegación y las tarjetas (se pasea por dentro: arrastrar mira, W A S D anda, tocar un mueble o una pieza lleva hasta ella, y la barra de abajo salta entre sitios). `src/cuarto.js` monta el cuarto: materiales, luz precalculada, reflejos y color de las tiras LED.
- Los archivos del cuarto están en `public/habitacion/cuarto/` (los `-m` son los ligeros del móvil). Salen de `blender/prueba-rincon/`: `texturas.py` (materiales) y `modelo.py` (modelo y luz; con `LED=1`, solo la luz de las tiras), los dos con la imagen de Docker `mi-coleccion-blender`, y después `web.mjs`, que los convierte. Lo intermedio (`prueba/` y las texturas) pesa mucho y no se sube.
- Para probar sin tocar los datos reales, en desarrollo: `window.__labSinGuardar = true` en la consola antes de nada.
