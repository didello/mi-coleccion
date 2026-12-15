// Arranque: si el navegador puede dibujar en 3D (WebGL) se abre la habitación como siempre. Si no puede
// (algunos navegadores en la nube o equipos sin aceleración), se abre una vista sencilla sin 3D con el mismo
// acceso a la cuenta y la lista de piezas, para no quedarse en «Cargando la habitación…».
function hayWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch { return false; }
}

if (hayWebGL()) import("./habitacion.js");
else import("./sinwebgl.js");
