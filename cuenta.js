/*
 * Cuenta y copia en el servidor: validaciones, llamadas a la API y formato de los datos.
 * Sin DOM ni almacenamiento. Nunca escribe claves ni tokens en consola.
 */
(() => {
  "use strict";

  const API_URL = "https://rasverypy.tail5b39c3.ts.net/mis-api";
  const TIMEOUT_MS = 15000;
  // La API guarda un único objeto por cuenta; Flowmodoro solo toca esta clave y respeta las demás.
  const DATA_KEY = "flowmodoro";
  const SYNCED_PREFS = ["breakRatioDivisor", "dailyGoalMinutes", "customTags", "dismissedTags", "savedLocations", "dismissedLocations"];
  const LIST_PREFS = SYNCED_PREFS.slice(2);

  class ApiError extends Error {
    constructor(status, message, extra = {}) {
      super(message);
      this.name = "ApiError";
      this.status = status; // 0 = sin conexión
      Object.assign(this, extra);
    }
  }

  function formatWait(seconds) {
    if (seconds < 60) return `${seconds} ${seconds === 1 ? "segundo" : "segundos"}`;
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  }

  /* ---------- Validaciones: devuelven el mensaje de error o "" ---------- */
  function validateUser(value) {
    if (value.length < 3 || value.length > 30) return "El usuario debe tener entre 3 y 30 caracteres.";
    if (!/^[A-Za-z0-9._-]+$/.test(value)) return "Usa solo letras sin tilde, números, punto, guion o guion bajo.";
    return "";
  }

  function validatePassword(value) {
    const length = [...value].length;
    return length < 8 || length > 128 ? "La contraseña debe tener entre 8 y 128 caracteres." : "";
  }

  function validateName(value) {
    return [...value].length > 40 ? "El nombre puede tener hasta 40 caracteres." : "";
  }

  /* ---------- API ---------- */
  function errorMessage(status, route, retryAfter) {
    if (status === 401) return route === "/auth/login" ? "Usuario o contraseña incorrectos." : "Tu sesión caducó. Vuelve a iniciar sesión.";
    if (status === 403) return "El registro está cerrado por ahora.";
    if (status === 409) return route === "/auth/registro" ? "Ese usuario ya existe. Elige otro o inicia sesión." : "Otro dispositivo guardó cambios antes.";
    if (status === 413) return "Tu historial supera el límite de 100 KB de la cuenta.";
    if (status === 422) return "Hay datos no válidos. Revísalos e inténtalo de nuevo.";
    if (status === 429) {
      return retryAfter
        ? `Demasiados intentos. Espera ${formatWait(retryAfter)} y vuelve a probar.`
        : "Demasiados intentos. Espera un momento y vuelve a probar.";
    }
    return "El servidor no está disponible. Inténtalo más tarde.";
  }

  async function request(method, route, { token, body } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    let data = null;
    try {
      response = await globalThis.fetch(API_URL + route, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await response.text();
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    } catch {
      throw new ApiError(0, "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.");
    }
    if (response.ok) return data;
    const retryAfter = Math.max(0, Math.ceil(Number(response.headers.get("Retry-After")) || 0));
    throw new ApiError(response.status, errorMessage(response.status, route, retryAfter), {
      retryAfter,
      current: data?.actual ?? data?.detail?.actual ?? null,
    });
  }

  function readSession(data) {
    if (!data?.token || !data?.usuario?.usuario) throw new ApiError(502, errorMessage(502));
    return {
      token: String(data.token),
      expira: data.expira ?? null,
      usuario: String(data.usuario.usuario),
      nombre: data.usuario.nombre ? String(data.usuario.nombre) : "",
    };
  }

  const api = {
    register: async (usuario, clave, nombre) =>
      readSession(await request("POST", "/auth/registro", { body: nombre ? { usuario, clave, nombre } : { usuario, clave } })),
    login: async (usuario, clave) => readSession(await request("POST", "/auth/login", { body: { usuario, clave } })),
    me: (token) => request("GET", "/yo", { token }),
    logout: (token) => request("POST", "/auth/logout", { token }),
    getProgress: (token) => request("GET", "/piano/progreso", { token }),
    putProgress: (token, datos, version) => request("PUT", "/piano/progreso", { token, body: { datos, version } }),
  };

  /* ---------- Formato de los datos ---------- */
  const number = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const strings = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string") : []);

  // Cada sesión va como lista, sin repetir los nombres de los campos, para aprovechar los 100 KB.
  function packSession(s) {
    return [
      s.id, s.taskTitle, s.category === "WORK" ? 1 : 0, s.subTag, s.location || "", s.startedAtMillis, s.endedAtMillis,
      s.focusSeconds, s.earnedBreakSeconds, s.actualBreakSeconds, s.pausedSeconds || 0, s.breakRatioDivisor,
      s.focusQuality, s.distractionCount || 0, s.notes || "", s.isManualEntry ? 1 : 0,
    ];
  }

  function unpackSession(row) {
    if (!Array.isArray(row) || !row[0] || !(number(row[6]) > 0)) return null;
    return {
      id: String(row[0]),
      taskTitle: String(row[1] ?? ""),
      category: row[2] ? "WORK" : "STUDY",
      subTag: String(row[3] || "General"),
      location: String(row[4] ?? ""),
      startedAtMillis: number(row[5]),
      endedAtMillis: number(row[6]),
      focusSeconds: number(row[7]),
      earnedBreakSeconds: number(row[8]),
      actualBreakSeconds: number(row[9]),
      pausedSeconds: number(row[10]),
      breakRatioDivisor: number(row[11], 5),
      focusQuality: Math.min(5, Math.max(1, number(row[12], 4))),
      distractionCount: number(row[13]),
      notes: String(row[14] ?? ""),
      isManualEntry: Boolean(row[15]),
    };
  }

  function pickPrefs(prefs) {
    return Object.fromEntries(SYNCED_PREFS.map((key) => [key, prefs[key]]));
  }

  // `rest` son los datos de otras aplicaciones que comparten el mismo objeto.
  function encodeData({ sessions, prefs }, rest = {}) {
    return { ...rest, [DATA_KEY]: { v: 1, sesiones: sessions.map(packSession), ajustes: pickPrefs(prefs) } };
  }

  function decodeData(datos) {
    const isObject = datos && typeof datos === "object" && !Array.isArray(datos);
    const { [DATA_KEY]: own, ...rest } = isObject ? datos : {};
    if (!own || !Array.isArray(own.sesiones)) return { data: null, rest };
    const prefs = {};
    const source = own.ajustes || {};
    if (Number(source.breakRatioDivisor)) prefs.breakRatioDivisor = Math.min(8, Math.max(3, Number(source.breakRatioDivisor)));
    if (Number(source.dailyGoalMinutes)) prefs.dailyGoalMinutes = Math.min(600, Math.max(30, Number(source.dailyGoalMinutes)));
    LIST_PREFS.forEach((key) => { prefs[key] = strings(source[key]); });
    return { data: { sessions: own.sesiones.map(unpackSession).filter(Boolean), prefs }, rest };
  }

  // Une sin perder sesiones. Si una está en ambos lados, gana la de `local`.
  function mergeData(local, remote) {
    const byId = new Map([...remote.sessions, ...local.sessions].map((s) => [s.id, s]));
    const prefs = { ...remote.prefs, ...pickPrefs(local.prefs) };
    LIST_PREFS.forEach((key) => {
      const seen = new Set();
      prefs[key] = [...strings(local.prefs[key]), ...strings(remote.prefs[key])].filter((item) => {
        const lower = item.toLowerCase();
        return !seen.has(lower) && seen.add(lower);
      });
    });
    return { sessions: [...byId.values()].sort((a, b) => b.endedAtMillis - a.endedAtMillis), prefs };
  }

  // Huella corta de nuestros datos, para saber si el servidor cambió algo que nos importe.
  function fingerprint(data) {
    const text = JSON.stringify(encodeData(decodeData(encodeData(data)).data));
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    return `${text.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
  }

  globalThis.FlowCloud = {
    ApiError, api, validateUser, validatePassword, validateName, pickPrefs, encodeData, decodeData, mergeData, fingerprint,
  };
})();
