# Notas para Claude

## Precios de ventas de eBay (mensual)

Algunas piezas no tienen datos en PriceCharting: sobre todo cartas de Dragon Ball gradeadas y algunos productos sellados nuevos (por ejemplo, la caja B32 Chromatic Ascension). Esas piezas se valoran con ventas reales de eBay en vez de con la guía.

- **Quién y cuándo:** Claude Duet lo hace a mano el día 1 de cada mes, con el sí de Diego. Entra en eBay, calcula la mediana de las últimas 10 ventas cerradas de cada pieza (en las gradeadas, solo ventas de la misma empresa y nota) y la escribe en la ficha de la pieza, en «Valor manual», con la casilla «Usar ventas de eBay» marcada.
- **En los datos:** esas piezas quedan con `source: "ebay"` en su documento de `items`.
- **La revisión diaria no las pisa:** `scripts/update-prices.mjs` deja su valor como está y solo les añade el punto del día al historial. La única excepción, ya prevista en el código, es una pieza con enlace de PriceCharting cuya guía da un precio parecido (±20 %): esa pasa sola a «Guía».
- **Cuando PriceCharting tenga datos:** el día 1, antes de calcular, Claude Duet comprueba si alguna de estas piezas ya tiene ventas en PriceCharting. Si las tiene, le quita la marca «Usar ventas de eBay» para que la revisión diaria la vuelva a valorar sola.
- **No cambiar sin hablarlo con Diego:** cualquier cambio en `update-prices.mjs` tiene que seguir respetando las piezas con `source: "ebay"`.

Este repositorio es público: aquí no van precios, listas de piezas ni claves.
