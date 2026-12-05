// Acceso propio de la habitación: entrar, crear cuenta, recuperar la contraseña y poner una nueva (al volver del
// enlace del correo), con la misma cuenta de Supabase que la app. La habitación sigue girando detrás.
import { supabase } from "../src/supabase.js";

const $ = (id) => document.getElementById(id);
const MSG = {
  "Invalid login credentials": "Correo o contraseña incorrectos.",
  "Email not confirmed": "Tienes que confirmar tu correo: revisa tu bandeja de entrada (y el spam).",
  "User already registered": "Ya hay una cuenta con ese correo. Entra con tu contraseña.",
};
const traducir = (e) => MSG[e?.message] || (/password/i.test(e?.message || "") ? "La contraseña debe tener al menos 8 caracteres." : e?.message || "Algo ha fallado. Inténtalo otra vez.");

// alEntrar(): hay sesión (al cargar o al acabar de entrar). alSalir(): se ha cerrado la sesión.
export function iniciarAcceso({ alEntrar, alSalir, demo }) {
  const caja = $("acceso"), form = caja.querySelector("form"), msg = caja.querySelector(".msg");
  const email = form.elements.email, clave = form.elements.password, ir = $("acIr");
  let modo = "in", dentro, mostrado = false;   // dentro: undefined = aún sin saber; null = sin sesión

  function ponerModo(m) {
    modo = m;
    $("acTitulo").textContent = m === "up" ? "Crear cuenta" : m === "reset" ? "Recuperar la contraseña" : "Entra en tu colección";
    $("acClave").hidden = m === "reset";
    clave.autocomplete = m === "up" ? "new-password" : "current-password";
    ir.textContent = m === "up" ? "Crear cuenta" : m === "reset" ? "Enviar enlace" : "Entrar";
    caja.querySelector('[data-m="up"]').hidden = m !== "in";
    caja.querySelector('[data-m="reset"]').hidden = m !== "in";
    caja.querySelector('[data-m="in"]').hidden = m === "in";
    msg.textContent = ""; msg.classList.remove("ok");
  }
  caja.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => ponerModo(b.dataset.m)));
  const btnDemo = caja.querySelector("[data-demo]");
  if (demo) { btnDemo.hidden = false; btnDemo.addEventListener("click", () => { ocultar(); demo(); }); }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!email.value.trim() || (modo !== "reset" && clave.value.length < 8)) {
      msg.classList.remove("ok");
      msg.textContent = !email.value.trim() ? "Escribe tu correo." : "La contraseña debe tener al menos 8 caracteres.";
      return;
    }
    ir.disabled = true; msg.classList.remove("ok"); msg.textContent = "Un momento…";
    const volver = location.origin + location.pathname;
    try {
      if (modo === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.value.trim(), password: clave.value });
        if (error) throw error;
        msg.textContent = "";
      } else if (modo === "up") {
        const { data, error } = await supabase.auth.signUp({ email: email.value.trim(), password: clave.value, options: { emailRedirectTo: volver } });
        if (error) throw error;
        if (!data.session) { msg.classList.add("ok"); msg.textContent = "Te he enviado un correo para confirmar la cuenta. Ábrelo y vuelve aquí para entrar."; }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: volver });
        if (error) throw error;
        msg.classList.add("ok");
        msg.textContent = "Si existe una cuenta con ese correo, te llegará un enlace para poner una contraseña nueva.";
      }
    } catch (err) {
      msg.textContent = traducir(err);
    } finally {
      ir.disabled = false;
    }
  });

  // Contraseña nueva (al abrir el enlace de «He olvidado la contraseña»).
  const nueva = $("nuevaClave"), formNueva = nueva.querySelector("form"), msgNueva = nueva.querySelector(".msg");
  formNueva.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = formNueva.elements.password.value;
    if (v.length < 8) { msgNueva.textContent = "La contraseña debe tener al menos 8 caracteres."; return; }
    const { error } = await supabase.auth.updateUser({ password: v });
    msgNueva.classList.toggle("ok", !error);
    msgNueva.textContent = error ? traducir(error) : "Contraseña cambiada.";
    if (!error) setTimeout(() => nueva.classList.add("oculto"), 1200);
  });

  function mostrar() { ponerModo("in"); caja.classList.remove("oculto"); caja.setAttribute("aria-hidden", "false"); setTimeout(() => email.focus({ preventScroll: true }), 300); }
  function ocultar() { caja.classList.add("oculto"); caja.setAttribute("aria-hidden", "true"); clave.value = ""; }

  function aplicar(sesion) {
    const uid = sesion?.user?.id || null;
    if (uid === dentro) return;
    const habia = dentro;
    dentro = uid;
    if (uid) { ocultar(); alEntrar(); }
    else if (habia) alSalir();
    else if (!mostrado) { mostrado = true; mostrar(); }
  }
  supabase.auth.onAuthStateChange((evento, sesion) => {
    if (evento === "PASSWORD_RECOVERY") nueva.classList.remove("oculto");
    setTimeout(() => aplicar(sesion), 0);   // fuera del aviso de Supabase
  });
  supabase.auth.getSession().then(({ data }) => aplicar(data.session));

  return { salir: () => supabase.auth.signOut(), mostrar };
}
