(() => {
  "use strict";

  /* =========================================================
   * 1. CONSTANTES (los cálculos viven en logic.js)
   * ========================================================= */
  const STORAGE_KEYS = {
    SESSIONS: "flowmodoro_sessions_v1",
    PREFS: "flowmodoro_prefs_v1",
    TIMER: "flowmodoro_active_timer_v1",
    SYNC: "flowmodoro_sync_v1",
  };
  const ACCOUNT_KEY = "flowmodoro_cuenta_v1";

  const {
    FLOW_CONSTANTS, CATEGORIES, DEFAULT_LOCATIONS, MAX_LOCATION_LENGTH, MAX_TAG_LENGTH, STAGES,
    clamp, startOfDayMillis, formatTimer, formatDurationHuman, getCategory,
    computeFlowStage, computeTideLevel, calculateEarnedBreakSeconds, recordedBreakSeconds, getLostSeconds, getRestSeconds, computeStats,
    computeComparison, computeProgress,
  } = globalThis.FlowLogic;
  const {
    ApiError, api, validateUser, validatePassword, validateName, pickPrefs, encodeData, decodeData, mergeData, fingerprint,
  } = globalThis.FlowCloud;
  const { BACKGROUNDS, AMBIENTS, drawAmbient } = globalThis.FlowScenes;

  const ANIMATIONS = [
    { id: "AUTO", title: "Automática", subtitle: "La que mejor va con tu fondo" },
    { id: "NONE", title: "Ninguna", subtitle: "Solo el fondo y la marea" },
    ...AMBIENTS,
    { id: "ORBITAL", title: "Órbita Astral", subtitle: "Estudio, Ciencias" },
    { id: "BREATHING_AURORA", title: "Aura Respirar", subtitle: "Calma, Descanso" },
    { id: "LIQUID_WAVES", title: "Marea de Luz", subtitle: "Lectura, Redacción" },
    { id: "STAR_RAIN", title: "Lluvia Estelar", subtitle: "Repaso, Noche" },
    { id: "RADAR_SWEEP", title: "Radar de Flujo", subtitle: "Trabajo, Análisis" },
    { id: "SACRED_LOTUS", title: "Mandala Lotus", subtitle: "Diseño, Creatividad" },
    { id: "EQUALIZER_PULSE", title: "Pulso Rítmico", subtitle: "Código, Ingeniería" },
    { id: "FIREFLIES", title: "Luciérnagas", subtitle: "Idiomas, Memoria" },
    { id: "DNA_HELIX", title: "Hélice Dual", subtitle: "Práctica, Lógica" },
    { id: "PENDULUM_ARC", title: "Reloj Cósmico", subtitle: "Examen, Enfoque" },
  ];

  const STUDY_COLOR = "#63D2B4";
  const WORK_COLOR = "#8DB8F0";
  const REST_COLOR = "#FF9B7A";
  const LOST_COLOR = "#A06CD5"; // tiempo perdido en pausas
  const TOTAL_COLOR = "#2F93BD"; // enfoque total, sin separar por categoría
  const NIGHT_COLOR = "#101B3B";
  const DEEP_COLOR = "#1A3160";
  const FOAM_COLOR = "#E8F3F1";
  const DONUT_COLORS = ["#63D2B4", "#8DB8F0", "#2F93BD", "#D9C7F0", "#4A7DC0", "#A9B9D6"];

  /* =========================================================
   * 2. UTILIDADES SEGURAS Y FORMATEO
   * ========================================================= */
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uid() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function getBackground() {
    return BACKGROUNDS.find((b) => b.id === prefs.background) || null;
  }

  // Automática: con foto, la animación de ese paisaje; sin ella, según categoría, etiqueta o descanso.
  function resolveAnimation(selectedId, isBreak, categoryRaw, subTag) {
    const found = ANIMATIONS.find((a) => a.id !== "AUTO" && a.id === selectedId);
    if (found) return found;
    const background = getBackground();
    if (background) return ANIMATIONS.find((a) => a.id === background.anim);
    if (isBreak) return ANIMATIONS.find((a) => a.id === "BREATHING_AURORA");
    const tag = String(subTag || "").toLowerCase();
    const pick = (id) => ANIMATIONS.find((a) => a.id === id);
    if (tag.includes("código") || tag.includes("codigo") || tag.includes("backend") || tag.includes("dev")) return pick("EQUALIZER_PULSE");
    if (tag.includes("diseño") || tag.includes("diseno") || tag.includes("arte")) return pick("SACRED_LOTUS");
    if (tag.includes("lectura") || tag.includes("redacción") || tag.includes("redaccion")) return pick("LIQUID_WAVES");
    if (tag.includes("idioma") || tag.includes("inglés") || tag.includes("ingles")) return pick("FIREFLIES");
    if (tag.includes("análisis") || tag.includes("analisis") || tag.includes("planif")) return pick("RADAR_SWEEP");
    if (tag.includes("práctica") || tag.includes("practica") || tag.includes("mate")) return pick("DNA_HELIX");
    if (tag.includes("examen")) return pick("PENDULUM_ARC");
    if (tag.includes("repaso")) return pick("STAR_RAIN");
    if (categoryRaw === "WORK") return pick("RADAR_SWEEP");
    return pick("ORBITAL");
  }

  /* =========================================================
   * 4. ALMACENAMIENTO LOCAL (localStorage)
   * ========================================================= */
  function defaultPrefs() {
    return {
      breakRatioDivisor: FLOW_CONSTANTS.DEFAULT_BREAK_RATIO_DIVISOR,
      dailyGoalMinutes: 120,
      hapticOnBreakEnd: true,
      soundOnBreakEnd: true,
      selectedCategory: "STUDY",
      selectedSubTag: "General",
      customTags: [],
      dismissedTags: [],
      timerAnimation: "AUTO",
      background: "MAREA",
      lastLocation: "",
      savedLocations: [],
      dismissedLocations: [],
    };
  }

  function defaultTimerState() {
    return {
      phase: "IDLE", // IDLE | FLOWING | PAUSED | REFLECTION | BREAK
      taskTitle: "",
      category: "STUDY",
      subTag: "General",
      breakRatioDivisor: FLOW_CONSTANTS.DEFAULT_BREAK_RATIO_DIVISOR,
      accumulatedFocusMillis: 0,
      activeSegmentStartWall: 0,
      accumulatedPausedMillis: 0,
      pauseSegmentStartWall: 0,
      sessionStartedWallMillis: 0,
      sessionEndedWallMillis: 0,
      distractionNotes: [],
      distractionCount: 0,
      reflectionQuality: 4,
      reflectionNotes: "",
      reflectionLocation: "",
      continuousFlowStreakSeconds: 0,
      suggestLongBreak: false,
      savedSessionId: null,
      breakTotalSeconds: 0,
      breakStartWallMillis: 0,
      breakEndWallMillis: 0,
      breakCompletedNotified: false,
    };
  }

  function loadJson(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false; // el navegador bloquea el almacenamiento o está lleno
    }
  }

  // Cada cuenta tiene su propio espacio en el navegador; sin cuenta se usan las claves de siempre.
  function spaceKey(name, owner) {
    return owner ? `${STORAGE_KEYS[name]}:${owner.toLowerCase()}` : STORAGE_KEYS[name];
  }

  function readSpace(owner) {
    const prefs = { ...defaultPrefs(), ...loadJson(spaceKey("PREFS", owner), {}) };
    prefs.breakRatioDivisor = clamp(Number(prefs.breakRatioDivisor) || 5, 3, 8);
    prefs.dailyGoalMinutes = clamp(Number(prefs.dailyGoalMinutes) || 120, 30, 600);
    ["customTags", "dismissedTags", "savedLocations", "dismissedLocations"].forEach((key) => {
      if (!Array.isArray(prefs[key])) prefs[key] = [];
    });

    const list = loadJson(spaceKey("SESSIONS", owner), []);
    const timer = { ...defaultTimerState(), ...loadJson(spaceKey("TIMER", owner), {}) };
    if (!Array.isArray(timer.distractionNotes)) timer.distractionNotes = [];
    // Sincronizar categoría / divisor iniciales si está en IDLE
    if (timer.phase === "IDLE") {
      timer.category = prefs.selectedCategory === "WORK" ? "WORK" : "STUDY";
      timer.subTag = prefs.selectedSubTag || "General";
      timer.breakRatioDivisor = prefs.breakRatioDivisor;
    }
    return {
      prefs,
      sessions: Array.isArray(list) ? list : [],
      timer,
      // version: última versión del servidor que conocemos. dirty: hay cambios sin subir.
      // base y sent: huellas de lo último recibido y de lo último enviado.
      sync: { version: null, dirty: false, mergeNext: false, base: "", sent: "", ...loadJson(spaceKey("SYNC", owner), {}) },
    };
  }

  function removeSpace(owner) {
    Object.keys(STORAGE_KEYS).forEach((name) => {
      try { window.localStorage.removeItem(spaceKey(name, owner)); } catch {}
    });
  }

  /* =========================================================
   * 5. ESTADO DE LA APLICACIÓN
   * ========================================================= */
  // { usuario, nombre, token, expira }. Sin token, la sesión caducó pero sus datos siguen a la vista.
  let account = loadJson(ACCOUNT_KEY, null);
  if (!account || !account.usuario) account = null;

  let { prefs, sessions, timer, sync } = readSpace(owner());
  let lastPrefsJson = JSON.stringify(pickPrefs(prefs));

  function owner() {
    return account ? account.usuario : "";
  }

  let ui = {
    activeTab: "timer",
    focusOverlayMinimized: false,
    statsPeriod: "WEEK",
    donutMode: "location",
    donutSelectedIndex: 0,
    locationMetric: "score",
    selectedHeatmapIndex: null,
    selectedTrendIndex: null,
    selectedHourlyIndex: null,
    historyFilter: "ALL",
    historySearch: "",
    manualCategory: "STUDY",
    manualQuality: 4,
    manualBreakEdited: false,
    confirmCallback: null,
    choiceDismiss: null,
    lastFocusedElement: null,
    announcedStage: null,
    titleBlinkInterval: null,
    defaultTitle: document.title || "Método Flowmodoro",
  };

  function persistPrefs() {
    saveJson(spaceKey("PREFS", owner()), prefs);
    const json = JSON.stringify(pickPrefs(prefs));
    if (json !== lastPrefsJson) {
      lastPrefsJson = json;
      markDirty();
    }
  }

  function persistSessions() {
    saveJson(spaceKey("SESSIONS", owner()), sessions);
    markDirty();
  }

  function persistTimer() {
    saveJson(spaceKey("TIMER", owner()), timer);
  }

  function persistSync() {
    if (account) saveJson(spaceKey("SYNC", owner()), sync);
  }

  /* =========================================================
   * 6. CÁLCULOS DE TIEMPO PRECISOS (Date.now())
   * ========================================================= */
  function getElapsedFocusMillis() {
    if (timer.phase === "FLOWING") {
      const now = Date.now();
      const delta = timer.activeSegmentStartWall > 0 && now >= timer.activeSegmentStartWall
        ? now - timer.activeSegmentStartWall
        : 0;
      return Math.max(0, timer.accumulatedFocusMillis + delta);
    }
    if (timer.phase === "PAUSED" || timer.phase === "REFLECTION" || timer.phase === "BREAK") {
      return Math.max(0, timer.accumulatedFocusMillis);
    }
    return 0;
  }

  function getElapsedFocusSeconds() {
    const secs = Math.floor(getElapsedFocusMillis() / 1000);
    if (timer.phase === "REFLECTION" || timer.phase === "BREAK") return Math.max(1, secs);
    return secs;
  }

  function getElapsedPausedMillis() {
    const base = Math.max(0, timer.accumulatedPausedMillis || 0);
    if (timer.phase === "PAUSED" && timer.pauseSegmentStartWall > 0) {
      const delta = Math.max(0, Date.now() - timer.pauseSegmentStartWall);
      return base + delta;
    }
    return base;
  }

  function getElapsedPausedSeconds() {
    return Math.floor(getElapsedPausedMillis() / 1000);
  }

  function getBreakRemainingSeconds() {
    if (timer.phase !== "BREAK") return 0;
    const remMs = timer.breakEndWallMillis - Date.now();
    return Math.max(0, Math.ceil(remMs / 1000));
  }

  function getBreakElapsedSeconds() {
    if (timer.phase !== "BREAK") return 0;
    if (timer.breakStartWallMillis > 0) {
      return Math.max(0, Math.floor((Date.now() - timer.breakStartWallMillis) / 1000));
    }
    return Math.max(0, timer.breakTotalSeconds - getBreakRemainingSeconds());
  }

  /* =========================================================
   * 7. FEEDBACK DEL NAVEGADOR (Web Audio, Vibración, Notificaciones)
   * ========================================================= */
  let audioCtx = null;

  function playSoftChime() {
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) audioCtx = new AudioContextCtor();
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime;
      const playTone = (freq, startOffset, duration) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.04);
      };
      playTone(587.33, 0, 0.28); // D5
      playTone(880.0, 0.18, 0.42); // A5
    } catch {
      // Fallback silencioso si el navegador restringe autoplay
    }
  }

  function triggerVibration() {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate([180, 120, 240]);
      }
    } catch {
      // No soportado en escritorio / iOS
    }
  }

  function sendBrowserNotification(title, body) {
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(title, { body });
        return true;
      }
    } catch {
      // Algunos navegadores móviles restringen new Notification() sin SW
    }
    return false;
  }

  function startTitleBlink(alertText) {
    stopTitleBlink();
    let flip = false;
    document.title = alertText;
    ui.titleBlinkInterval = window.setInterval(() => {
      flip = !flip;
      document.title = flip ? alertText : ui.defaultTitle;
    }, 1200);
  }

  function stopTitleBlink() {
    if (ui.titleBlinkInterval !== null) {
      window.clearInterval(ui.titleBlinkInterval);
      ui.titleBlinkInterval = null;
    }
  }

  function triggerBreakFinishedAlert(isTest = false) {
    if (prefs.hapticOnBreakEnd) triggerVibration();
    if (prefs.soundOnBreakEnd) playSoftChime();

    const notified = sendBrowserNotification(
      isTest ? "Prueba de alerta Flowmodoro" : "Descanso terminado",
      isTest
        ? "Las alertas locales de Flowmodoro están funcionando."
        : "Tu descanso proporcional terminó. ¡Listo para volver a fluir!"
    );

    if (!isTest) {
      document.getElementById("break-alert-banner").hidden = false;
      if (document.hidden || !notified) {
        startTitleBlink("¡Descanso terminado! — Flowmodoro");
      }
    } else if (!notified) {
      showToast("Alerta probada (sin permiso de notificación; se usará el aviso visual y sonido).");
    } else {
      showToast("Alerta y notificación enviadas.");
    }
  }

  /* =========================================================
   * 8. TOAST Y MODALES ACCESIBLES
   * ========================================================= */
  let toastTimeout = null;

  function showToast(message) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.hidden = false;
    if (toastTimeout) window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      el.hidden = true;
    }, 3400);
  }

  function announce(message) {
    document.getElementById("live-status").textContent = message;
  }

  function setPressed(btn, pressed) {
    btn.classList.toggle("is-active", pressed);
    btn.setAttribute("aria-pressed", String(pressed));
  }

  function isFocusable(el) {
    return Boolean(el && el.isConnected && !el.closest("[inert]") && el.getClientRects().length);
  }

  // Lleva el foco a `id` solo si el elemento que lo tenía desapareció.
  function rescueFocus(id) {
    if (document.activeElement !== document.body && isFocusable(document.activeElement)) return;
    const el = document.getElementById(id);
    if (isFocusable(el)) el.focus({ preventScroll: true });
  }

  // Redibuja un contenedor sin perder el foco del botón que se estaba usando.
  function renderKeepingFocus(container, html) {
    const active = container.contains(document.activeElement) ? document.activeElement : null;
    const attr = active && [...active.attributes].find((a) => a.name.startsWith("data-"));
    container.innerHTML = html;
    if (!attr) return;
    const again = [...container.querySelectorAll(`[${attr.name}]`)].find((el) => el.getAttribute(attr.name) === attr.value);
    if (again) again.focus({ preventScroll: true });
  }

  // Todo lo que queda detrás de un modal o del reloj grande deja de ser alcanzable.
  function syncInert() {
    const modalOpen = !document.getElementById("modal-backdrop").hidden;
    const overlayOpen = isFocusOverlayVisible();
    document.querySelectorAll(".skip-link, .app-header, #break-alert-banner, #active-session-bar, #main-content, .mobile-bottom-nav")
      .forEach((el) => { el.inert = modalOpen || overlayOpen; });
    document.getElementById("focus-overlay").inert = modalOpen;
  }

  function openModal(modalId) {
    const backdrop = document.getElementById("modal-backdrop");
    if (backdrop.hidden) ui.lastFocusedElement = document.activeElement;
    backdrop.querySelectorAll(".modal-dialog").forEach((m) => {
      m.hidden = m.id !== modalId;
    });
    backdrop.hidden = false;
    const first = document.getElementById(modalId).querySelector("input, textarea, select, button");
    if (first) first.focus();
    syncInert();
  }

  function closeAllModals() {
    const backdrop = document.getElementById("modal-backdrop");
    backdrop.hidden = true;
    backdrop.querySelectorAll(".modal-dialog").forEach((m) => {
      m.hidden = true;
    });
    ui.confirmCallback = null;
    const onDismiss = ui.choiceDismiss;
    ui.choiceDismiss = null;
    document.getElementById("auth-clave").value = "";
    syncInert();
    if (isFocusable(ui.lastFocusedElement)) ui.lastFocusedElement.focus();
    else rescueFocus("main-content");
    ui.lastFocusedElement = null;
    if (onDismiss) onDismiss();
  }

  // Pregunta con varias respuestas. `onDismiss` se llama si se cierra sin elegir.
  function openChoice(title, description, choices, onDismiss = null) {
    document.getElementById("modal-choice-title").textContent = title;
    document.getElementById("modal-choice-desc").textContent = description;
    const container = document.getElementById("modal-choice-actions");
    container.innerHTML = choices.map((c, i) =>
      `<button type="button" class="btn btn-full ${i === 0 ? "btn-primary" : "btn-outline"}">${escapeHtml(c.label)}</button>`).join("");
    [...container.children].forEach((btn, i) => btn.addEventListener("click", () => {
      ui.choiceDismiss = null;
      closeAllModals();
      choices[i].action();
    }));
    openModal("modal-choice");
    ui.choiceDismiss = onDismiss;
  }

  function trapModalFocus(e) {
    const modal = document.querySelector(".modal-dialog:not([hidden])");
    const items = [...modal.querySelectorAll("button, input, select, textarea")]
      .filter((el) => isFocusable(el) && !el.disabled && el.tabIndex >= 0);
    if (!items.length) return;
    const last = items[items.length - 1];
    if (!modal.contains(document.activeElement)) {
      e.preventDefault();
      items[0].focus();
    } else if (e.shiftKey && document.activeElement === items[0]) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      items[0].focus();
    }
  }

  function openConfirm(title, description, confirmLabel, onConfirm) {
    document.getElementById("modal-confirm-title").textContent = title;
    document.getElementById("modal-confirm-desc").textContent = description;
    document.getElementById("modal-confirm-ok-btn").textContent = confirmLabel;
    ui.confirmCallback = onConfirm;
    openModal("modal-confirm");
  }

  /* =========================================================
   * 9. TAGS Y LUGARES RECORDADOS
   * ========================================================= */
  function getTagsForCategory(categoryRaw) {
    const defaults = getCategory(categoryRaw).defaultTags;
    const dismissedSet = new Set(prefs.dismissedTags.map((t) => t.toLowerCase()));
    const list = [];
    const seen = new Set();

    for (const tag of [...defaults, ...prefs.customTags]) {
      const clean = tag.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (dismissedSet.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      list.push(clean);
    }
    if (!list.length) list.push("General");
    return list;
  }

  function getRememberedLocations() {
    const dismissedSet = new Set(prefs.dismissedLocations.map((l) => l.toLowerCase()));
    const list = [];
    const seen = new Set();
    for (const loc of [...DEFAULT_LOCATIONS, ...prefs.savedLocations]) {
      const clean = loc.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (dismissedSet.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      list.push(clean);
    }
    return list;
  }

  function addCustomTag(rawTag) {
    const clean = rawTag.trim().slice(0, MAX_TAG_LENGTH);
    if (!clean) return;
    const existing = prefs.customTags.find((t) => t.toLowerCase() === clean.toLowerCase());
    const resolved = existing || clean;
    if (!existing) prefs.customTags.push(resolved);
    prefs.dismissedTags = prefs.dismissedTags.filter((t) => t.toLowerCase() !== resolved.toLowerCase());
    prefs.selectedSubTag = resolved;
    timer.subTag = resolved;
    persistPrefs();
    persistTimer();
    renderTimerView();
  }

  function removeCustomTag(rawTag) {
    const clean = rawTag.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    prefs.customTags = prefs.customTags.filter((t) => t.toLowerCase() !== lower);
    if (!prefs.dismissedTags.includes(lower)) prefs.dismissedTags.push(lower);
    if (timer.subTag.toLowerCase() === lower) {
      timer.subTag = "General";
      prefs.selectedSubTag = "General";
    }
    persistPrefs();
    persistTimer();
    renderTimerView();
  }

  function addCustomLocation(rawLoc) {
    const clean = rawLoc.trim().slice(0, MAX_LOCATION_LENGTH);
    if (!clean) return;
    const lower = clean.toLowerCase();
    const defMatch = DEFAULT_LOCATIONS.find((l) => l.toLowerCase() === lower);
    const savedMatch = prefs.savedLocations.find((l) => l.toLowerCase() === lower);
    const resolved = defMatch || savedMatch || clean;
    if (!defMatch && !savedMatch) prefs.savedLocations.push(resolved);
    prefs.dismissedLocations = prefs.dismissedLocations.filter((l) => l.toLowerCase() !== lower);
    prefs.lastLocation = resolved;
    if (timer.phase === "REFLECTION") timer.reflectionLocation = resolved;
    persistPrefs();
    persistTimer();
    renderReflection();
  }

  function removeCustomLocation(rawLoc) {
    const clean = rawLoc.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    prefs.savedLocations = prefs.savedLocations.filter((l) => l.toLowerCase() !== lower);
    if (!prefs.dismissedLocations.includes(lower)) prefs.dismissedLocations.push(lower);
    if (prefs.lastLocation.toLowerCase() === lower) prefs.lastLocation = "";
    if (timer.reflectionLocation.toLowerCase() === lower) timer.reflectionLocation = "";
    persistPrefs();
    persistTimer();
    renderReflection();
  }

  /* =========================================================
   * 10. LA MAREA Y LAS 10 ANIMACIONES EN CANVAS
   * ========================================================= */
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastFrameTime = 0;
  let waveClock = 0; // avanza con el oleaje, más lento en pausa
  let tideLevel = 0; // nivel dibujado, que persigue suavemente al nivel real

  // Los dos relojes (vista normal y pantalla completa) son la misma escena con otro tamaño.
  function createTide(rootId, canvasId, marksId, readoutId, controlsId) {
    const canvas = document.getElementById(canvasId);
    const tide = {
      root: document.getElementById(rootId),
      canvas,
      ctx: canvas.getContext("2d"),
      marks: document.getElementById(marksId),
      readout: document.getElementById(readoutId),
      controls: document.getElementById(controlsId),
      photo: canvas.previousElementSibling,
      stageIndex: -1,
    };
    tide.marks.innerHTML = STAGES.map((st) => `<li class="tide-mark" data-stage="${st.stepNumber}">${escapeHtml(st.shortLabel)}</li>`).join("");
    return tide;
  }
  const viewTide = createTide("tide-view", "flow-canvas", "tide-marks", "tide-readout", "dial-controls");
  const overlayTide = createTide("focus-overlay", "focus-ambient-canvas", "focus-marks", "focus-readout", "focus-controls");
  let animFrameId = null;

  function isFocusOverlayVisible() {
    return (timer.phase === "FLOWING" || timer.phase === "PAUSED") && !ui.focusOverlayMinimized;
  }

  function renderAnimationScene(targetCtx, width, height, cx, cy, r, t, anim, isBreak, isAmbient) {
    const rgb1 = isBreak ? "255, 155, 122" : "99, 210, 180";
    const rgb2 = isBreak ? "232, 243, 241" : "141, 184, 240";
    const accent = isBreak ? "#FF9B7A" : "#63D2B4";
    const accent2 = isBreak ? "#E8F3F1" : "#8DB8F0";
    const scale = r / 132;

    targetCtx.save();
    const glow = targetCtx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
    glow.addColorStop(0, `rgba(${rgb1}, 0.16)`);
    glow.addColorStop(1, "rgba(16, 27, 59, 0)");
    targetCtx.fillStyle = glow;
    targetCtx.fillRect(0, 0, width, height);

    targetCtx.translate(cx, cy);
    targetCtx.scale(scale, scale);

    switch (anim.id) {
      case "ORBITAL": {
        for (let i = 0; i < 3; i++) {
          const rad = 58 + i * 26;
          targetCtx.strokeStyle = i === 1 ? `rgba(${rgb2},0.24)` : `rgba(${rgb1},0.24)`;
          targetCtx.lineWidth = isAmbient ? 0.9 : 1.2;
          targetCtx.beginPath();
          targetCtx.ellipse(0, 0, rad, rad * 0.56, t * 0.18 + i * 1.05, 0, Math.PI * 2);
          targetCtx.stroke();

          const a = t * (0.7 - i * 0.15) + i * 2.1;
          const ox = Math.cos(a) * rad;
          const oy = Math.sin(a) * rad * 0.56;
          const rot = t * 0.18 + i * 1.05;
          const px = ox * Math.cos(rot) - oy * Math.sin(rot);
          const py = ox * Math.sin(rot) + oy * Math.cos(rot);
          targetCtx.fillStyle = i % 2 === 0 ? accent : accent2;
          targetCtx.beginPath();
          targetCtx.arc(px, py, (3.8 - i * 0.4) / (isAmbient ? 1.5 : 1), 0, Math.PI * 2);
          targetCtx.fill();
        }
        break;
      }
      case "BREATHING_AURORA": {
        const pulse = 0.85 + 0.15 * Math.sin(t * 1.15);
        for (let i = 0; i < 3; i++) {
          const rad = (62 + i * 24) * pulse;
          targetCtx.fillStyle = i % 2 === 0 ? `rgba(${rgb1},0.10)` : `rgba(${rgb2},0.08)`;
          targetCtx.beginPath();
          targetCtx.arc(0, 0, rad, 0, Math.PI * 2);
          targetCtx.fill();
        }
        break;
      }
      case "LIQUID_WAVES": {
        const half = width / scale / 2 + 8; // de borde a borde
        for (let w = 0; w < 3; w++) {
          targetCtx.beginPath();
          const baseY = 38 + w * 18;
          targetCtx.moveTo(-half, 400);
          for (let x = -half; x <= half; x += 6) {
            const y = baseY + Math.sin(x * 0.032 + t * (1.2 + w * 0.35) + w) * (10 + w * 2);
            targetCtx.lineTo(x, y);
          }
          targetCtx.lineTo(half, 400);
          targetCtx.closePath();
          targetCtx.fillStyle = w === 0 ? `rgba(${rgb1},0.16)` : `rgba(${rgb2},0.10)`;
          targetCtx.fill();
        }
        break;
      }
      case "STAR_RAIN": {
        for (let i = 0; i < 18; i++) {
          const x = -112 + ((i * 37) % 224);
          const y = ((t * (38 + (i % 4) * 14) + i * 43) % 340) - 170;
          targetCtx.strokeStyle = i % 3 === 0 ? `rgba(${rgb2},0.42)` : `rgba(${rgb1},0.34)`;
          targetCtx.lineWidth = isAmbient ? 1.0 : 1.6;
          targetCtx.beginPath();
          targetCtx.moveTo(x, y);
          targetCtx.lineTo(x, y + 18);
          targetCtx.stroke();
        }
        break;
      }
      case "RADAR_SWEEP": {
        for (let ring = 40; ring <= 120; ring += 40) {
          targetCtx.strokeStyle = `rgba(${rgb1},0.18)`;
          targetCtx.lineWidth = isAmbient ? 0.8 : 1;
          targetCtx.beginPath();
          targetCtx.arc(0, 0, ring, 0, Math.PI * 2);
          targetCtx.stroke();
        }
        const ang = t * 1.1;
        targetCtx.fillStyle = `rgba(${rgb1},0.15)`;
        targetCtx.beginPath();
        targetCtx.moveTo(0, 0);
        targetCtx.arc(0, 0, 132, ang - 0.55, ang);
        targetCtx.closePath();
        targetCtx.fill();
        break;
      }
      case "SACRED_LOTUS": {
        const petals = 8;
        for (let i = 0; i < petals; i++) {
          const a = (i * Math.PI * 2) / petals + t * 0.2;
          targetCtx.save();
          targetCtx.rotate(a);
          targetCtx.strokeStyle = i % 2 === 0 ? `rgba(${rgb1},0.28)` : `rgba(${rgb2},0.24)`;
          targetCtx.lineWidth = isAmbient ? 0.9 : 1.4;
          targetCtx.beginPath();
          targetCtx.ellipse(54, 0, 34, 15, 0, 0, Math.PI * 2);
          targetCtx.stroke();
          targetCtx.restore();
        }
        break;
      }
      case "EQUALIZER_PULSE": {
        const bars = 20;
        const barW = 4;
        const gap = 8;
        const startX = -((bars - 1) * gap) / 2;
        for (let i = 0; i < bars; i++) {
          const h = 14 + Math.abs(Math.sin(t * 2.4 + i * 0.55)) * 42;
          targetCtx.fillStyle = i % 2 === 0 ? `rgba(${rgb1},0.34)` : `rgba(${rgb2},0.24)`;
          targetCtx.fillRect(startX + i * gap - barW / 2, 78 - h, barW, h);
        }
        break;
      }
      case "FIREFLIES": {
        for (let i = 0; i < 16; i++) {
          const ang = t * 0.35 + i * 1.3;
          const rad = 42 + ((i * 23) % 78) + Math.sin(t + i) * 10;
          const x = Math.cos(ang + i * 0.4) * rad;
          const y = Math.sin(ang * 1.2 + i) * rad;
          const alpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 2));
          targetCtx.fillStyle = i % 2 === 0 ? `rgba(${rgb1},${alpha})` : `rgba(${rgb2},${alpha})`;
          targetCtx.beginPath();
          targetCtx.arc(x, y, isAmbient ? 1.8 : 2.8, 0, Math.PI * 2);
          targetCtx.fill();
        }
        break;
      }
      case "DNA_HELIX": {
        for (let i = 0; i < 14; i++) {
          const y = -92 + i * 14;
          const x1 = Math.sin(t * 1.6 + i * 0.55) * 76;
          const x2 = -Math.sin(t * 1.6 + i * 0.55) * 76;
          targetCtx.strokeStyle = "rgba(169,185,214,0.18)";
          targetCtx.lineWidth = isAmbient ? 0.8 : 1;
          targetCtx.beginPath();
          targetCtx.moveTo(x1, y);
          targetCtx.lineTo(x2, y);
          targetCtx.stroke();
          targetCtx.fillStyle = accent;
          targetCtx.beginPath();
          targetCtx.arc(x1, y, isAmbient ? 1.9 : 2.8, 0, Math.PI * 2);
          targetCtx.fill();
          targetCtx.fillStyle = accent2;
          targetCtx.beginPath();
          targetCtx.arc(x2, y, isAmbient ? 1.9 : 2.8, 0, Math.PI * 2);
          targetCtx.fill();
        }
        break;
      }
      case "PENDULUM_ARC": {
        const swing = Math.sin(t * 1.2) * 0.72;
        targetCtx.strokeStyle = `rgba(${rgb2},0.22)`;
        targetCtx.lineWidth = isAmbient ? 0.9 : 1.4;
        targetCtx.beginPath();
        targetCtx.arc(0, -60, 148, Math.PI * 0.5 - 0.75, Math.PI * 0.5 + 0.75);
        targetCtx.stroke();
        const px = Math.sin(swing) * 148;
        const py = -60 + Math.cos(swing) * 148;
        targetCtx.strokeStyle = `rgba(${rgb1},0.45)`;
        targetCtx.beginPath();
        targetCtx.moveTo(0, -60);
        targetCtx.lineTo(px, py);
        targetCtx.stroke();
        targetCtx.fillStyle = accent;
        targetCtx.beginPath();
        targetCtx.arc(px, py, isAmbient ? 3.8 : 5.5, 0, Math.PI * 2);
        targetCtx.fill();
        break;
      }
    }

    targetCtx.restore();
  }

  // El nivel que debería tener el agua ahora mismo, de 0 a 1.
  function getTargetTideLevel() {
    if (timer.phase === "BREAK") {
      const start = Math.max(0.2, computeTideLevel(getElapsedFocusSeconds()));
      const remaining = Math.max(0, timer.breakEndWallMillis - Date.now()) / 1000;
      return start * clamp(remaining / Math.max(1, timer.breakTotalSeconds), 0, 1);
    }
    const focusSeconds = getElapsedFocusMillis() / 1000;
    const level = computeTideLevel(focusSeconds);
    if (timer.phase === "PAUSED" && timer.pauseSegmentStartWall > 0) {
      // En pausa la marea baja al ritmo en que lo haría el descanso ganado.
      const paused = Math.max(0, Date.now() - timer.pauseSegmentStartWall) / 1000;
      return level * (1 - clamp(paused / Math.max(1, calculateEarnedBreakSeconds(focusSeconds, timer.breakRatioDivisor)), 0, 1));
    }
    return level;
  }

  function drawWaterBand(c, w, h, surface, amp, seed, color) {
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w + 12; x += 12) {
      const y = surface
        + Math.sin(x * 0.011 + waveClock * 0.9 + seed) * amp
        + Math.sin(x * 0.023 - waveClock * 0.6 + seed * 2) * amp * 0.45;
      c.lineTo(x, y);
    }
    c.lineTo(w, h);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }

  // Sombra suave que acompaña al reloj para que se lea sobre cualquier foto.
  function drawReadoutShade(c, w, centerY, height, strong) {
    const rx = Math.min(w * 0.75, 520);
    const ry = height * 1.05;
    c.save();
    c.translate(w / 2, centerY);
    c.scale(1, ry / rx);
    const shade = c.createRadialGradient(0, 0, 0, 0, 0, rx);
    shade.addColorStop(0, `rgba(9, 16, 38, ${strong ? 0.8 : 0.7})`);
    shade.addColorStop(0.5, `rgba(9, 16, 38, ${strong ? 0.7 : 0.58})`);
    shade.addColorStop(1, "rgba(9, 16, 38, 0)");
    c.fillStyle = shade;
    c.fillRect(-rx, -rx, rx * 2, rx * 2);
    c.restore();
  }

  // Pone la foto elegida detrás del agua; si no carga, se queda la noche.
  function renderBackground() {
    const background = getBackground();
    [viewTide, overlayTide].forEach((tide) => {
      const id = background ? background.id : "";
      if (tide.photo.dataset.background === id) return;
      tide.photo.dataset.background = id;
      tide.root.classList.remove("has-photo");
      if (!background) return;
      const image = new Image();
      image.onload = () => {
        if (tide.photo.dataset.background !== id) return;
        tide.photo.style.backgroundImage = `url("${background.file}")`;
        tide.photo.style.backgroundPosition = background.position || "50% 50%";
        tide.root.classList.add("has-photo");
        ensureCanvasLoop();
      };
      image.onerror = () => {
        if (tide.photo.dataset.background !== id) return;
        delete tide.photo.dataset.background;
      };
      image.src = background.file;
    });
  }

  function drawTide(tide, anim, resting, losing) {
    const w = tide.root.clientWidth;
    const h = tide.root.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (tide.canvas.width !== Math.floor(w * dpr) || tide.canvas.height !== Math.floor(h * dpr)) {
      tide.canvas.width = Math.floor(w * dpr);
      tide.canvas.height = Math.floor(h * dpr);
    }
    const c = tide.ctx;
    const gap = 22; // espacio entre la cresta de la ola y el reloj
    const seabed = h - tide.controls.offsetTop + 14;
    const readoutH = tide.readout.offsetHeight;
    const topH = tide.root.querySelector(".tide-top").offsetHeight;
    const range = Math.max(40, h - seabed - readoutH - gap - topH - 12);
    const surface = h - seabed - tideLevel * range;

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h); // detrás está la noche o la foto (.tide-photo)
    const hasPhoto = tide.root.classList.contains("has-photo");

    if (resting || losing) {
      // Atardecer coral en el descanso; violeta mientras una pausa se lleva el flujo.
      const glow = resting ? "255, 155, 122" : "160, 108, 213";
      const dusk = c.createLinearGradient(0, surface - h * 0.5, 0, surface + 10);
      dusk.addColorStop(0, `rgba(${glow}, 0)`);
      dusk.addColorStop(1, `rgba(${glow}, 0.3)`);
      c.fillStyle = dusk;
      c.fillRect(0, 0, w, h);
    }

    const readoutCenter = surface - gap - readoutH / 2;
    drawAmbient(c, w, h, waveClock, anim.id);
    if (hasPhoto) drawReadoutShade(c, w, readoutCenter, readoutH, resting || losing);
    c.globalAlpha = 0.5;
    renderAnimationScene(c, w, h, w / 2, readoutCenter, Math.max(170, Math.min(w, h) * 0.36), waveClock, anim, resting, true);
    c.globalAlpha = 1;

    // De la capa más alta a la más profunda; cada una tapa a la anterior.
    const crest = resting ? "rgba(255, 155, 122, 0.55)" : losing ? "rgba(160, 108, 213, 0.75)" : "rgba(232, 243, 241, 0.28)";
    drawWaterBand(c, w, h, surface - 5, 6, 2.4, crest);
    const topBand = Math.min(3, Math.floor(tideLevel * 4 + 1e-6));
    for (let i = topBand; i >= 0; i--) {
      const isSurface = i === topBand;
      const y = isSurface ? surface : h - seabed - ((i + 1) / 4) * range;
      drawWaterBand(c, w, h, y, isSurface ? 6 : 2.5, i * 1.7, STAGES[i].color);
    }
    const abyss = c.createLinearGradient(0, h - seabed - 4, 0, h);
    abyss.addColorStop(0, "rgba(26, 49, 96, 0)");
    abyss.addColorStop(0.25, DEEP_COLOR);
    abyss.addColorStop(1, NIGHT_COLOR);
    c.fillStyle = abyss;
    c.fillRect(0, h - seabed - 4, w, seabed + 4);

    tide.readout.style.transform = `translate(-50%, ${(surface - gap - readoutH).toFixed(1)}px)`;
    [...tide.marks.children].forEach((mark, i) => {
      let y = h - seabed - ((i + 0.5) / 4) * range;
      const submerged = surface < y - 18;
      if (!submerged) y = Math.min(y, surface - 26); // nunca partido por la línea de agua
      mark.style.transform = `translateY(${y.toFixed(1)}px) translateY(-50%)`;
      mark.classList.toggle("is-submerged", submerged);
      // En pantallas estrechas el nombre cede el sitio al reloj.
      const textFloor = timer.phase === "IDLE" ? surface : surface - gap - 30;
      const behindClock = w < 900 && y > surface - gap - readoutH - 12 && y < textFloor;
      mark.classList.toggle("is-hidden", behindClock || (range < 76 && i !== topBand));
    });
  }

  function drawFlowAnimation(timestamp) {
    const reduced = reducedMotionQuery.matches;
    const resting = timer.phase === "BREAK";
    const losing = timer.phase === "PAUSED";
    const dt = lastFrameTime ? Math.min(0.1, (timestamp - lastFrameTime) / 1000) : 0;
    lastFrameTime = timestamp;
    if (!reduced) waveClock += dt * (timer.phase === "IDLE" || timer.phase === "PAUSED" ? 0.5 : 1);

    const target = getTargetTideLevel();
    tideLevel = reduced || Math.abs(target - tideLevel) < 0.0005
      ? target
      : tideLevel + (target - tideLevel) * Math.min(1, dt * 3);

    const anim = resolveAnimation(prefs.timerAnimation, resting, timer.category, timer.subTag);
    const visible = needsTideDraw();
    if (visible) drawTide(isFocusOverlayVisible() ? overlayTide : viewTide, anim, resting, losing);
    animFrameId = visible && !reduced ? window.requestAnimationFrame(drawFlowAnimation) : null;
  }

  function needsTideDraw() {
    return isFocusOverlayVisible() || (ui.activeTab === "timer" && timer.phase !== "REFLECTION");
  }

  // Con movimiento reducido no hay bucle: cada llamada dibuja un solo cuadro.
  function ensureCanvasLoop() {
    if (needsTideDraw()) {
      if (animFrameId === null) {
        lastFrameTime = 0;
        animFrameId = window.requestAnimationFrame(drawFlowAnimation);
      }
    } else if (animFrameId !== null) {
      window.cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function minimizeOverlay() {
    ui.focusOverlayMinimized = true;
    renderActiveSessionSurface();
    ensureCanvasLoop();
    rescueFocus("active-bar-open-btn");
  }

  function renderActiveSessionSurface() {
    const overlay = document.getElementById("focus-overlay");
    const bar = document.getElementById("active-session-bar");
    const showOverlay = isFocusOverlayVisible();
    const isActivePhase = timer.phase === "FLOWING" || timer.phase === "PAUSED" || timer.phase === "BREAK";

    overlay.hidden = !showOverlay;
    overlay.classList.toggle("is-paused", timer.phase === "PAUSED");
    document.body.classList.toggle("has-focus-overlay", showOverlay);
    syncInert();

    // Barra compacta visible en todas las pantallas cuando hay sesión activa minimizada (o en descanso desde otra pestaña)
    const showBar = isActivePhase && !showOverlay && (timer.phase !== "BREAK" || ui.activeTab !== "timer");
    bar.hidden = !showBar;

    if (showOverlay) {
      const catLabel = getCategory(timer.category).label;
      document.getElementById("focus-phase-text").textContent = timer.phase === "PAUSED" ? "Pausado" : "En estado de flujo";
      document.getElementById("focus-task-title").textContent = (timer.taskTitle || "").trim() || "Sesión de concentración";
      document.getElementById("focus-meta-text").textContent = `${catLabel}, ${timer.subTag || "General"}`;

      const isPaused = timer.phase === "PAUSED";
      document.getElementById("focus-pause-icon").toggleAttribute("hidden", isPaused);
      document.getElementById("focus-resume-icon").toggleAttribute("hidden", !isPaused);
      document.getElementById("focus-pause-caption").textContent = isPaused ? "Seguir" : "Pausa";
      document.getElementById("focus-pause-resume-btn").setAttribute("aria-label", isPaused ? "Reanudar flujo" : "Pausar flujo");
      document.getElementById("focus-distraction-caption").textContent =
        timer.distractionCount > 0 ? `Nota (${timer.distractionCount})` : "Anotar";
    }

    if (showOverlay) rescueFocus("focus-pause-resume-btn");

    if (showBar) {
      const barPauseBtn = document.getElementById("active-bar-pause-btn");
      if (timer.phase === "BREAK") {
        barPauseBtn.hidden = true;
      } else {
        barPauseBtn.hidden = false;
        barPauseBtn.textContent = timer.phase === "PAUSED" ? "Seguir" : "Pausar";
      }
      document.getElementById("active-bar-open-btn").textContent = timer.phase === "BREAK" ? "Ver" : "Ampliar";
    }
  }

  /* =========================================================
   * 11. CONTROLADOR DEL TEMPORIZADOR
   * ========================================================= */
  function startFlow() {
    stopTitleBlink();
    document.getElementById("break-alert-banner").hidden = true;
    const now = Date.now();
    timer.phase = "FLOWING";
    timer.accumulatedFocusMillis = 0;
    timer.activeSegmentStartWall = now;
    timer.accumulatedPausedMillis = 0;
    timer.pauseSegmentStartWall = 0;
    timer.sessionStartedWallMillis = now;
    timer.sessionEndedWallMillis = 0;
    timer.distractionNotes = [];
    timer.distractionCount = 0;
    timer.breakRatioDivisor = prefs.breakRatioDivisor;
    timer.savedSessionId = null;
    timer.breakCompletedNotified = false;
    ui.focusOverlayMinimized = false;
    persistTimer();
    renderTimerView();
    ensureCanvasLoop();
  }

  function pauseFlow() {
    if (timer.phase !== "FLOWING") return;
    timer.accumulatedFocusMillis = getElapsedFocusMillis();
    timer.activeSegmentStartWall = 0;
    timer.pauseSegmentStartWall = Date.now();
    timer.phase = "PAUSED";
    persistTimer();
    renderTimerView();
  }

  function resumeFlow() {
    if (timer.phase !== "PAUSED") return;
    const now = Date.now();
    timer.accumulatedPausedMillis = getElapsedPausedMillis();
    timer.pauseSegmentStartWall = 0;
    timer.activeSegmentStartWall = now;
    timer.phase = "FLOWING";
    persistTimer();
    renderTimerView();
  }

  function logDistraction(note) {
    if (timer.phase !== "FLOWING" && timer.phase !== "PAUSED") return;
    const clean = note.trim().slice(0, 120);
    timer.distractionCount = (timer.distractionCount || 0) + 1;
    if (clean) timer.distractionNotes.push(clean);
    persistTimer();
    renderTimerView();
    showToast("Distracción estacionada. ¡Sigue en tu flujo!");
  }

  function finishFlowToReflection() {
    if (timer.phase !== "FLOWING" && timer.phase !== "PAUSED") return;
    const focusMillis = Math.max(1000, getElapsedFocusMillis());
    const focusSeconds = Math.max(1, Math.floor(focusMillis / 1000));
    const newContinuous = (timer.continuousFlowStreakSeconds || 0) + focusSeconds;
    const combinedNotes = timer.distractionNotes.length
      ? `Distracciones anotadas:\n${timer.distractionNotes.map((n) => `• ${n}`).join("\n")}`
      : "";

    const pausedMillis = getElapsedPausedMillis();
    timer.phase = "REFLECTION";
    timer.accumulatedFocusMillis = focusMillis;
    timer.activeSegmentStartWall = 0;
    timer.accumulatedPausedMillis = pausedMillis;
    timer.pauseSegmentStartWall = 0;
    timer.sessionEndedWallMillis = Date.now();
    timer.continuousFlowStreakSeconds = newContinuous;
    timer.suggestLongBreak = newContinuous >= FLOW_CONSTANTS.LONG_BREAK_SUGGESTION_STREAK_SECONDS;
    timer.reflectionQuality = 4;
    timer.reflectionNotes = combinedNotes;
    timer.reflectionLocation = timer.reflectionLocation || prefs.lastLocation || "";
    persistTimer();
    document.title = ui.defaultTitle;
    if (ui.activeTab !== "timer") switchTab("timer");
    else renderTimerView();
    window.scrollTo(0, 0);
    rescueFocus("reflection-title");
    ensureCanvasLoop();
  }

  function saveSessionFromReflection(actualBreakSeconds) {
    const focusSeconds = getElapsedFocusSeconds();
    const earnedBreakSeconds = calculateEarnedBreakSeconds(focusSeconds, timer.breakRatioDivisor);
    const cleanLocation = (timer.reflectionLocation || "").trim().slice(0, MAX_LOCATION_LENGTH);
    if (cleanLocation) {
      prefs.lastLocation = cleanLocation;
      const lower = cleanLocation.toLowerCase();
      if (!DEFAULT_LOCATIONS.some((l) => l.toLowerCase() === lower) &&
          !prefs.savedLocations.some((l) => l.toLowerCase() === lower)) {
        prefs.savedLocations.push(cleanLocation);
      }
      persistPrefs();
    }

    const pausedSeconds = getElapsedPausedSeconds();
    const totalBreakSeconds = Math.max(0, (actualBreakSeconds || 0) + pausedSeconds); // ver getRestSeconds

    const session = {
      id: uid(),
      taskTitle: (timer.taskTitle || "").trim() || `${getCategory(timer.category).label} · ${timer.subTag}`,
      category: timer.category === "WORK" ? "WORK" : "STUDY",
      subTag: timer.subTag || "General",
      location: cleanLocation,
      startedAtMillis: timer.sessionStartedWallMillis || (Date.now() - focusSeconds * 1000),
      endedAtMillis: timer.sessionEndedWallMillis || Date.now(),
      focusSeconds,
      earnedBreakSeconds,
      actualBreakSeconds: totalBreakSeconds,
      pausedSeconds,
      breakRatioDivisor: timer.breakRatioDivisor,
      focusQuality: clamp(Number(timer.reflectionQuality) || 4, 1, 5),
      distractionCount: timer.distractionCount || 0,
      notes: (timer.reflectionNotes || "").trim(),
      isManualEntry: false,
    };

    sessions.unshift(session);
    persistSessions();
    return session;
  }

  function saveAndStartBreak(overrideBreakSeconds = null) {
    if (timer.phase !== "REFLECTION") return;
    const focusSeconds = getElapsedFocusSeconds();
    const earned = calculateEarnedBreakSeconds(focusSeconds, timer.breakRatioDivisor);
    const targetBreak = Math.max(FLOW_CONSTANTS.MIN_BREAK_SECONDS, overrideBreakSeconds || earned);
    const saved = saveSessionFromReflection(0);
    const now = Date.now();

    timer.phase = "BREAK";
    timer.savedSessionId = saved.id;
    timer.breakTotalSeconds = targetBreak;
    timer.breakStartWallMillis = now;
    timer.breakEndWallMillis = now + targetBreak * 1000;
    timer.breakCompletedNotified = false;
    persistTimer();
    document.getElementById("break-alert-banner").hidden = true;
    renderTimerView();
    ensureCanvasLoop();
    window.scrollTo(0, 0);
    rescueFocus("finish-break-btn");
    showToast(`Sesión guardada. Descanso de ${formatTimer(targetBreak)} iniciado.`);
  }

  function saveWithoutBreak() {
    if (timer.phase !== "REFLECTION") return;
    saveSessionFromReflection(0);
    const keepStreak = timer.continuousFlowStreakSeconds || 0;
    timer = {
      ...defaultTimerState(),
      category: prefs.selectedCategory === "WORK" ? "WORK" : "STUDY",
      subTag: prefs.selectedSubTag || "General",
      breakRatioDivisor: prefs.breakRatioDivisor,
      continuousFlowStreakSeconds: keepStreak,
    };
    persistTimer();
    renderTimerView();
    ensureCanvasLoop();
    window.scrollTo(0, 0);
    rescueFocus("start-flow-btn");
    showToast("Sesión guardada en tu historial local.");
  }

  function discardCurrentSession() {
    const keepStreak = timer.continuousFlowStreakSeconds || 0;
    timer = {
      ...defaultTimerState(),
      category: prefs.selectedCategory === "WORK" ? "WORK" : "STUDY",
      subTag: prefs.selectedSubTag || "General",
      breakRatioDivisor: prefs.breakRatioDivisor,
      continuousFlowStreakSeconds: keepStreak,
    };
    persistTimer();
    document.title = ui.defaultTitle;
    renderTimerView();
    ensureCanvasLoop();
    window.scrollTo(0, 0);
    rescueFocus("start-flow-btn");
    showToast("Sesión descartada.");
  }

  function extendBreakTwoMinutes() {
    if (timer.phase !== "BREAK") return;
    stopTitleBlink();
    document.getElementById("break-alert-banner").hidden = true;
    const now = Date.now();
    const currentRem = getBreakRemainingSeconds();
    timer.breakTotalSeconds += FLOW_CONSTANTS.BREAK_EXTENSION_SECONDS;
    timer.breakEndWallMillis = now + (currentRem + FLOW_CONSTANTS.BREAK_EXTENSION_SECONDS) * 1000;
    timer.breakCompletedNotified = false;
    persistTimer();
    renderTimerView();
    showToast("Descanso extendido +2 minutos.");
  }

  function finishBreakAndReturnIdle() {
    if (timer.phase !== "BREAK") return;
    stopTitleBlink();
    document.getElementById("break-alert-banner").hidden = true;
    const elapsedBreak = getBreakElapsedSeconds();
    const countedBreak = recordedBreakSeconds(elapsedBreak, timer.breakTotalSeconds);

    // La racha se evalúa con el tiempo real; el historial guarda como máximo lo programado.
    // Las pausas son tiempo perdido: no cuentan como descanso para reiniciarla.
    const idx = timer.savedSessionId ? sessions.findIndex((s) => s.id === timer.savedSessionId) : -1;
    if (idx !== -1) {
      sessions[idx].actualBreakSeconds = countedBreak + getLostSeconds(sessions[idx]);
      persistSessions();
    }

    const nextStreak = elapsedBreak >= FLOW_CONSTANTS.STREAK_RESET_BREAK_SECONDS
      ? 0
      : (timer.continuousFlowStreakSeconds || 0);

    timer = {
      ...defaultTimerState(),
      category: prefs.selectedCategory === "WORK" ? "WORK" : "STUDY",
      subTag: prefs.selectedSubTag || "General",
      breakRatioDivisor: prefs.breakRatioDivisor,
      continuousFlowStreakSeconds: nextStreak,
    };
    persistTimer();
    document.title = ui.defaultTitle;
    renderTimerView();
    ensureCanvasLoop();
    rescueFocus("start-flow-btn");
    showToast(countedBreak < elapsedBreak
      ? `Descanso registrado: ${formatDurationHuman(countedBreak)}, lo programado.`
      : `Descanso registrado: ${formatDurationHuman(countedBreak)}.`);
  }

  /* =========================================================
   * 12. RENDER: ENFOQUE Y REFLEXIÓN
   * ========================================================= */
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el.textContent !== text) el.textContent = text;
  }

  // El 9 de Red Hat Display es más ancho que las demás cifras: .nine lo compensa.
  function setClock(id, text) {
    const el = document.getElementById(id);
    if (el.textContent !== text) el.innerHTML = text.replace(/9/g, '<span class="nine">9</span>');
  }

  function updateMarks(tide, stageIndex) {
    if (tide.stageIndex === stageIndex) return;
    tide.stageIndex = stageIndex;
    [...tide.marks.children].forEach((mark, i) => {
      mark.classList.toggle("is-current", i === stageIndex);
      if (i === stageIndex) mark.setAttribute("aria-current", "step");
      else mark.removeAttribute("aria-current");
    });
  }

  function renderTimerTickOnly() {
    if (timer.phase === "REFLECTION") return;
    if (reducedMotionQuery.matches) ensureCanvasLoop();

    const isBreak = timer.phase === "BREAK";
    [viewTide, overlayTide].forEach((tide) => {
      tide.root.classList.toggle("is-break", isBreak);
      tide.root.classList.toggle("is-losing", timer.phase === "PAUSED");
    });

    if (isBreak) {
      const rem = getBreakRemainingSeconds();
      updateMarks(viewTide, -1);
      setText("stage-title", rem > 0 ? "Descanso" : "Descanso terminado");
      setClock("timer-display", formatTimer(rem));
      setText("dial-earned-label", `De un total de ${formatTimer(timer.breakTotalSeconds)}`);
      setText("stage-footer", "");

      if (rem === 0 && !timer.breakCompletedNotified) {
        timer.breakCompletedNotified = true;
        persistTimer();
        triggerBreakFinishedAlert(false);
      }

      if (ui.titleBlinkInterval === null) {
        document.title = `${formatTimer(rem)} · Descanso — Flowmodoro`;
      }
      setText("active-bar-time", formatTimer(rem));
      setText("active-bar-label", "Descanso proporcional");
      return;
    }

    const isPaused = timer.phase === "PAUSED";
    const isActive = timer.phase === "FLOWING" || isPaused;
    const focusSecs = getElapsedFocusSeconds();
    const stageSnap = computeFlowStage(focusSecs);
    const stage = stageSnap.currentStage;
    const formattedFocus = formatTimer(focusSecs);
    const pausedSecs = getElapsedPausedSeconds();

    const earnedBreak = formatTimer(calculateEarnedBreakSeconds(focusSecs, timer.breakRatioDivisor));
    let earnedText = `Descanso ganado: ${earnedBreak}`;
    if (timer.phase === "IDLE") earnedText = `Ganas 1 min de descanso cada ${timer.breakRatioDivisor} de enfoque`;
    else if (isPaused) earnedText = `Tiempo perdido: ${formatTimer(pausedSecs)}`;
    const nextText = isPaused
      ? "Sigue cuando puedas"
      : stageSnap.nextStage
      ? `${stageSnap.nextStage.title} en ${formatTimer(stageSnap.secondsToNextStage)}`
      : "Descansa cuando sientas fatiga";

    const stageText = timer.phase === "IDLE" ? "Marea baja" : stage.title;
    setText("stage-title", stageText);
    setClock("timer-display", formattedFocus);
    setText("dial-earned-label", earnedText);
    setText("stage-footer", isActive ? nextText : "");
    setText("focus-stage-label", stageText);
    setClock("focus-timer-display", formattedFocus);
    setText("focus-earned-label", earnedText);
    setText("focus-stage-footer", nextText);
    const stageIndex = isActive ? stage.stepNumber - 1 : -1;
    updateMarks(viewTide, stageIndex);
    updateMarks(overlayTide, stageIndex);

    // Solo se anuncia el cambio de etapa, nunca cada segundo.
    if (isActive && ui.announcedStage !== null && ui.announcedStage !== stage.id) {
      announce(`Entraste en ${stage.title}.`);
    }
    ui.announcedStage = isActive ? stage.id : null;

    setText("active-bar-time", formattedFocus);
    setText("active-bar-label", isPaused
      ? `Tiempo perdido ${formatTimer(pausedSecs)}`
      : (timer.taskTitle || "").trim() || stage.title);

    if (timer.phase === "FLOWING") {
      document.title = `${formattedFocus} · Enfoque — Flowmodoro`;
    } else if (isPaused) {
      document.title = `Pausa (${formattedFocus}) — Flowmodoro`;
    } else {
      document.title = ui.defaultTitle;
    }
  }

  function renderTimerView() {
    renderBackground();
    const activeLayout = document.getElementById("timer-active-layout");
    const reflectionLayout = document.getElementById("reflection-layout");

    if (timer.phase === "REFLECTION") {
      activeLayout.hidden = true;
      reflectionLayout.hidden = false;
      renderActiveSessionSurface();
      renderReflection();
      return;
    }

    activeLayout.hidden = false;
    reflectionLayout.hidden = true;

    const isBreak = timer.phase === "BREAK";
    const phaseMap = {
      IDLE: "Listo para fluir",
      FLOWING: "En estado de flujo",
      PAUSED: "Pausado",
      BREAK: "Baja la marea",
    };
    const phaseText = phaseMap[timer.phase] || "Listo para fluir";
    document.getElementById("dial-phase-label").textContent = phaseText;

    // Streak
    const streakEl = document.getElementById("dial-streak-label");
    if ((timer.continuousFlowStreakSeconds || 0) >= 60) {
      streakEl.hidden = false;
      streakEl.textContent = `Racha continua: ${formatDurationHuman(timer.continuousFlowStreakSeconds)} de flujo.`;
    } else {
      streakEl.hidden = true;
    }

    // Task title
    const titleDisplay = document.getElementById("task-title-display");
    if ((timer.taskTitle || "").trim()) {
      titleDisplay.textContent = timer.taskTitle.trim();
      titleDisplay.classList.remove("is-placeholder");
    } else {
      titleDisplay.textContent = "¿En qué vas a concentrarte?";
      titleDisplay.classList.add("is-placeholder");
    }

    // Category buttons
    setPressed(document.getElementById("cat-study-btn"), timer.category === "STUDY");
    setPressed(document.getElementById("cat-work-btn"), timer.category === "WORK");

    // Tags
    const tags = getTagsForCategory(timer.category);
    const tagsRow = document.getElementById("tags-row");
    renderKeepingFocus(tagsRow, tags.map((tag) => {
      const active = tag.toLowerCase() === (timer.subTag || "").toLowerCase();
      return `<button type="button" class="chip-btn ${active ? "is-active" : ""}" aria-pressed="${active}" data-select-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`;
    }).join(""));

    // Distractions panel
    const distPanel = document.getElementById("distractions-panel");
    const distList = document.getElementById("distractions-list");
    if (timer.distractionNotes.length > 0 && (timer.phase === "FLOWING" || timer.phase === "PAUSED" || isBreak)) {
      distPanel.hidden = false;
      document.getElementById("distractions-count-label").textContent = String(timer.distractionNotes.length);
      distList.innerHTML = timer.distractionNotes.map((n) => `<li>${escapeHtml(n)}</li>`).join("");
    } else {
      distPanel.hidden = true;
    }

    // Controls visibility
    document.getElementById("controls-idle").hidden = timer.phase !== "IDLE";
    document.getElementById("controls-flowing").hidden = timer.phase !== "FLOWING" && timer.phase !== "PAUSED";
    document.getElementById("controls-break").hidden = !isBreak;

    const pauseIcon = document.getElementById("pause-icon");
    const resumeIcon = document.getElementById("resume-icon");
    const pauseCaption = document.getElementById("pause-resume-caption");
    const pauseBtn = document.getElementById("pause-resume-btn");
    if (timer.phase === "PAUSED") {
      pauseIcon.toggleAttribute("hidden", true);
      resumeIcon.toggleAttribute("hidden", false);
      pauseCaption.textContent = "Seguir";
      pauseBtn.setAttribute("aria-label", "Reanudar flujo");
    } else {
      pauseIcon.toggleAttribute("hidden", false);
      resumeIcon.toggleAttribute("hidden", true);
      pauseCaption.textContent = "Pausa";
      pauseBtn.setAttribute("aria-label", "Pausar flujo");
    }

    document.getElementById("distraction-caption").textContent =
      timer.distractionCount > 0 ? `Nota (${timer.distractionCount})` : "Anotar";

    document.getElementById("dial-hint").textContent = isBreak
      ? "Descansa la vista y muévete un poco. Te avisaremos cuando baje la marea."
      : timer.phase === "PAUSED"
        ? "La pausa no cuenta como descanso, sino como tiempo perdido. Sigue cuando puedas o termina el bloque para descansar."
        : "El agua sube mientras te concentras. Detén el bloque cuando sientas fatiga.";

    renderActiveSessionSurface();
    renderTimerTickOnly();
  }

  function renderReflection() {
    const focusSeconds = getElapsedFocusSeconds();
    const earned = calculateEarnedBreakSeconds(focusSeconds, timer.breakRatioDivisor);

    document.getElementById("reflection-focus-duration").textContent = formatTimer(focusSeconds);
    document.getElementById("reflection-ratio-label").textContent = `Descanso proporcional (1:${timer.breakRatioDivisor})`;
    document.getElementById("reflection-earned-break").textContent = formatTimer(earned);
    document.getElementById("save-start-break-btn").textContent = `Guardar e iniciar descanso (${formatTimer(earned)})`;

    const pausedSecs = getElapsedPausedSeconds();
    const pausedNoteEl = document.getElementById("reflection-paused-note");
    if (pausedSecs > 0) {
      pausedNoteEl.hidden = false;
      pausedNoteEl.textContent = `Tiempo perdido en pausas: ${formatTimer(pausedSecs)}`;
    } else {
      pausedNoteEl.hidden = true;
    }

    document.getElementById("start-long-break-btn").hidden = !timer.suggestLongBreak;

    // Locations
    const locations = getRememberedLocations();
    const selectedLoc = (timer.reflectionLocation || "").trim();
    const ordered = [];
    if (selectedLoc) ordered.push(selectedLoc);
    if (prefs.lastLocation && !ordered.some((x) => x.toLowerCase() === prefs.lastLocation.toLowerCase())) {
      ordered.push(prefs.lastLocation);
    }
    for (const loc of locations) {
      if (!ordered.some((x) => x.toLowerCase() === loc.toLowerCase())) ordered.push(loc);
    }

    document.getElementById("reflection-location-hint").hidden = !selectedLoc;
    renderKeepingFocus(document.getElementById("reflection-locations-row"), ordered.map((loc) => {
      const active = selectedLoc.toLowerCase() === loc.toLowerCase();
      return `<button type="button" class="chip-btn chip-location ${active ? "is-active" : ""}" aria-pressed="${active}" data-select-location="${escapeHtml(loc)}">${escapeHtml(loc)}</button>`;
    }).join(""));

    // Stars
    renderStarsContainer("reflection-stars", timer.reflectionQuality, (rating) => {
      timer.reflectionQuality = rating;
      persistTimer();
      renderReflection();
    });

    const notesEl = document.getElementById("reflection-notes-input");
    if (document.activeElement !== notesEl) {
      notesEl.value = timer.reflectionNotes || "";
    }
  }

  function renderStarsContainer(containerId, currentValue, onSelect) {
    const container = document.getElementById(containerId);
    renderKeepingFocus(container, [1, 2, 3, 4, 5].map((rating) => {
      const filled = rating <= currentValue;
      const checked = rating === currentValue;
      return `
        <button type="button" class="star-btn ${filled ? "is-filled" : ""}" role="radio" aria-checked="${checked}" tabindex="${checked ? 0 : -1}" aria-label="${rating} de 5" data-star="${rating}">
          ${filled ? "★" : "☆"}
        </button>
      `;
    }).join(""));
    const select = (rating) => {
      onSelect(rating);
      container.querySelector(`[data-star="${rating}"]`).focus();
    };
    container.querySelectorAll("[data-star]").forEach((btn) => {
      btn.addEventListener("click", () => select(Number(btn.dataset.star)));
      btn.addEventListener("keydown", (e) => {
        const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        select(clamp(currentValue + step, 1, 5));
      });
    });
  }

  /* =========================================================
   * 13. RENDER: ESTADÍSTICAS CON GRÁFICAS SVG INTERACTIVAS
   * ========================================================= */
  function renderStatsView() {
    document.querySelectorAll("#stats-period-bar [data-period]").forEach((btn) => {
      setPressed(btn, btn.dataset.period === ui.statsPeriod);
    });

    const emptyEl = document.getElementById("stats-empty");
    const contentEl = document.getElementById("stats-content");

    if (!sessions.length) {
      emptyEl.hidden = false;
      contentEl.hidden = true;
      return;
    }

    emptyEl.hidden = true;
    contentEl.hidden = false;

    const stats = computeStats(sessions, ui.statsPeriod, prefs.dailyGoalMinutes, prefs.breakRatioDivisor);

    // Resumen: una cifra principal y tres de apoyo
    document.getElementById("stats-kpi-grid").innerHTML = `
      <div class="kpi-main">
        <strong>${formatDurationHuman(stats.totalFocusSeconds)}</strong>
        <span>en flujo, ${stats.sessionCount} ${stats.sessionCount === 1 ? "sesión" : "sesiones"}</span>
      </div>
      <dl class="kpi-list">
        <div>
          <dt>Duración media</dt>
          <dd>${formatDurationHuman(stats.avgSessionFocusSeconds)}</dd>
          <dd class="kpi-sub">La más larga: ${formatDurationHuman(stats.longestSessionSeconds)}</dd>
        </div>
        <div>
          <dt>Descanso tomado</dt>
          <dd>${formatDurationHuman(stats.totalBreakSeconds)}</dd>
          <dd class="kpi-sub">${stats.totalDistractions} ${stats.totalDistractions === 1 ? "distracción" : "distracciones"}</dd>
        </div>
        <div>
          <dt>Tiempo perdido</dt>
          <dd>${formatDurationHuman(stats.totalLostSeconds)}</dd>
          <dd class="kpi-sub">${stats.pausedSessionCount ? `En pausas de ${stats.pausedSessionCount} ${stats.pausedSessionCount === 1 ? "sesión" : "sesiones"}` : "Ninguna pausa en este periodo"}</dd>
        </div>
        <div>
          <dt>Calidad media</dt>
          <dd>${stats.avgFocusQuality.toFixed(1)} / 5</dd>
          <dd class="kpi-sub">Racha: ${stats.currentStreakDays} d (máxima ${stats.longestStreakDays} d)</dd>
        </div>
      </dl>
    `;

    // Weekly stacked SVG bar chart
    renderWeeklyChart(stats.dailySeries);
    renderTimeUse(stats);
    renderComparison(computeComparison(sessions, ui.statsPeriod));
    const progress = computeProgress(sessions);
    renderWeeksChart(progress);
    renderWeekdays(progress.weekdayAverages);
    renderRecords(progress.records);

    // Stages distribution
    document.getElementById("stages-flow20-label").textContent = `${stats.flow20PlusRatePercent}% Flujo (20m+)`;
    document.getElementById("chart-stages").innerHTML = stats.stageDistribution.map((item) => `
      <div class="bar-row">
        <div class="bar-row-head">
          <span>${escapeHtml(item.stage.title)} <span class="meta-text">(${item.stage.range})</span></span>
          <span class="tabular meta-text">${item.sessionCount} · ${item.percent}%</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${item.percent}%;background:${item.stage.mark}"></div>
        </div>
      </div>
    `).join("");

    // Discipline & distractions
    document.getElementById("discipline-ratio-label").textContent = `Ratio 1:${stats.breakRatioDivisor}`;
    let disciplineHint = "Sin descansos calculados";
    if (stats.totalEarnedBreakSeconds > 0) {
      if (stats.breakAdherencePercent >= 85 && stats.breakAdherencePercent <= 115) {
        disciplineHint = "Equilibrio óptimo según tu fórmula";
      } else if (stats.breakAdherencePercent < 85) {
        disciplineHint = "Estás descansando menos de lo que ganaste";
      } else {
        disciplineHint = "Tomaste un poco más de descanso del calculado";
      }
    }
    document.getElementById("discipline-hint").textContent = disciplineHint;
    const notes = [];
    if (stats.topDistractionTag) notes.push(`<li>Más distracciones en: <strong>${escapeHtml(stats.topDistractionTag)}</strong></li>`);
    if (stats.topDistractionTimeSlot) notes.push(`<li>Horario con más interrupciones: <strong>${escapeHtml(stats.topDistractionTimeSlot)}</strong></li>`);
    document.getElementById("stats-discipline").innerHTML = `
      <div class="metric-list">
        <div class="metric-mini">
          <strong class="tabular">${stats.breakAdherencePercent}%</strong>
          <span>Descanso real</span>
        </div>
        <div class="metric-mini">
          <strong class="tabular">${stats.distractionsPerHour.toFixed(1)}/h</strong>
          <span>Distracciones</span>
        </div>
        <div class="metric-mini">
          <strong class="tabular">${stats.cleanSessionsPercent}%</strong>
          <span>Bloques limpios</span>
        </div>
      </div>
      ${notes.length ? `<ul class="discipline-notes">${notes.join("")}</ul>` : `<p class="meta-text">Sin interrupciones registradas en este periodo.</p>`}
    `;

    // Fatigue buckets
    document.getElementById("fatigue-optimal-label").textContent = stats.optimalDurationLabel ? `Óptimo: ${stats.optimalDurationLabel}` : "";
    document.getElementById("chart-fatigue").innerHTML = stats.fatigueBuckets.map((b) => {
      const pct = b.sessionCount ? Math.round((b.avgQuality / 5) * 100) : 0;
      return `
        <div class="bar-row">
          <div class="bar-row-head">
            <span class="tabular">${escapeHtml(b.label)}</span>
            <span class="meta-text tabular">${b.sessionCount ? `★ ${b.avgQuality.toFixed(1)} / 5 · ${b.sessionCount} ses.` : "Sin bloques"}</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join("");
    document.getElementById("fatigue-hint").textContent = stats.fatigueDropoffHint || "";

    // Heatmap 30d
    document.getElementById("heatmap-summary").textContent = `${stats.activeDaysLast30} días activos · ${stats.goalMetDaysLast30} metas cumplidas`;
    document.getElementById("heatmap-goal-label").textContent = `${stats.goalCompletionPercentLast30}% meta`;
    const hmEl = document.getElementById("chart-heatmap");
    hmEl.innerHTML = stats.heatmapDays.map((day, i) => {
      let level = 0;
      if (day.goalMet) level = 3;
      else if (day.focusMinutes >= stats.dailyGoalMinutes * 0.5) level = 2;
      else if (day.focusMinutes > 0) level = 1;
      const sel = ui.selectedHeatmapIndex === i ? "is-selected" : "";
      return `<button type="button" class="hm-btn hm-${level} ${sel}" aria-pressed="${sel !== ""}" data-hm-idx="${i}" aria-label="${escapeHtml(day.dateLabel)}, ${day.focusMinutes} minutos${day.goalMet ? ", meta cumplida" : ""}">${day.dayNumber}</button>`;
    }).join("");
    hmEl.querySelectorAll("[data-hm-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.selectedHeatmapIndex = Number(btn.dataset.hmIdx);
        const day = stats.heatmapDays[ui.selectedHeatmapIndex];
        document.getElementById("heatmap-detail").textContent =
          `${day.dateLabel}: ${day.focusMinutes}m enfocados${day.goalMet ? " · ¡Meta cumplida!" : ""}`;
        hmEl.querySelectorAll(".hm-btn").forEach((b) => {
          b.classList.toggle("is-selected", b === btn);
          b.setAttribute("aria-pressed", String(b === btn));
        });
      });
    });

    // Category split + time slots
    const catTotal = Math.max(1, stats.studyFocusSeconds + stats.workFocusSeconds);
    const studyPct = stats.sessionCount ? Math.round((stats.studyFocusSeconds / catTotal) * 100) : 0;
    const workPct = stats.sessionCount ? 100 - studyPct : 0;
    document.getElementById("stats-category-split").innerHTML = `
      <div class="split-bar">
        <div class="split-study" style="width:${studyPct}%"></div>
        <div class="split-work" style="width:${workPct}%"></div>
      </div>
      <div class="split-labels">
        <span><strong class="accent-blue">Estudio (${studyPct}%)</strong> · ${stats.studySessionCount} bloques</span>
        <span><strong class="accent-ice">Trabajo (${workPct}%)</strong> · ${stats.workSessionCount} bloques</span>
      </div>
    `;
    document.getElementById("stats-timeslots").innerHTML = stats.timeOfDayInsights.map((slot) => `
      <div class="list-row">
        <div class="list-row-main">
          <strong>${escapeHtml(slot.slotName)} <span class="meta-text">(${slot.hoursRange})</span></strong>
          <span class="meta-text">${slot.sessionCount ? `Prom. ${slot.avgFocusMinutes}m · ${slot.sessionCount} ses.` : "Sin datos"}</span>
        </div>
        <span class="list-row-val tabular">${slot.totalFocusMinutes}m</span>
      </div>
    `).join("");

    // Donut
    renderDonutChart(ui.donutMode === "location" ? stats.locationShareSlices : stats.tagShareSlices);

    // Quality Trend
    renderTrendChart(stats.sessionTrend);

    // Hourly Rhythm
    renderHourlyChart(stats.hourlyRhythm);

    // Locations
    document.getElementById("best-location-label").textContent = stats.bestLocationLabel
      ? `Mejor lugar: ${stats.bestLocationLabel}`
      : "Al terminar un bloque elige dónde te concentraste para comparar espacios.";
    renderLocationsCard(stats.locationInsights);

    // Top tags
    const topTagsEl = document.getElementById("stats-top-tags");
    topTagsEl.innerHTML = stats.topTags.length
      ? stats.topTags.map((t) => `
          <div class="list-row">
            <div class="list-row-main">
              <strong>${escapeHtml(t.tag)} <span class="meta-text">· ${getCategory(t.category).label}</span></strong>
              <span class="meta-text tabular">${t.sessionCount} ${t.sessionCount === 1 ? "sesión" : "sesiones"}, promedio ${t.avgFocusMinutes}m</span>
            </div>
            <span class="list-row-val tabular">${t.totalMinutes}m</span>
          </div>
        `).join("")
      : `<p class="meta-text">Sin datos para este periodo.</p>`;
  }

  // Punto o barra de una gráfica SVG utilizable con ratón, toque y teclado.
  function bindChartPoint(el, onShow, showOnFocus = true) {
    el.addEventListener("click", onShow);
    if (showOnFocus) {
      el.addEventListener("mouseenter", onShow);
      el.addEventListener("focus", onShow);
    }
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      onShow();
    });
  }

  // A dónde se fue el tiempo: enfoque, descanso y pausas, y en qué franja del día se pierde más.
  function renderTimeUse(stats) {
    const parts = [
      { label: "Enfoque", seconds: stats.totalFocusSeconds, color: STUDY_COLOR },
      { label: "Descanso", seconds: stats.totalBreakSeconds, color: REST_COLOR },
      { label: "Tiempo perdido", seconds: stats.totalLostSeconds, color: LOST_COLOR },
    ];
    const total = Math.max(1, parts.reduce((acc, p) => acc + p.seconds, 0));
    const percent = (p) => Math.round((p.seconds / total) * 100);

    const slots = stats.timeOfDayInsights;
    const worst = slots.reduce((a, b) => (b.lostPercent > a.lostPercent ? b : a));
    document.getElementById("chart-time-use").innerHTML = `
      <div class="split-bar time-use-bar" aria-hidden="true">
        ${parts.filter((p) => p.seconds > 0).map((p) => `<div style="flex:${p.seconds} 0 0;background:${p.color}" title="${p.label}: ${formatDurationHuman(p.seconds)}"></div>`).join("")}
      </div>
      <dl class="time-use-list">
        ${parts.map((p) => `
          <div>
            <dt><span class="legend-swatch" style="background:${p.color}"></span>${p.label}</dt>
            <dd class="tabular">${formatDurationHuman(p.seconds)} <span class="meta-text">${percent(p)}%</span></dd>
          </div>`).join("")}
      </dl>
      <h3 class="time-use-title">Tiempo perdido por franja</h3>
      ${slots.map((slot) => `
        <div class="bar-row">
          <div class="bar-row-head">
            <span>${slot.slotName}</span>
            <span class="tabular meta-text">${slot.sessionCount ? `${formatDurationHuman(slot.lostSeconds)}, ${slot.lostPercent}%` : "Sin sesiones"}</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${slot.lostPercent}%;background:${LOST_COLOR}"></div></div>
        </div>`).join("")}
    `;
    document.getElementById("time-use-hint").textContent = worst.lostPercent > 0
      ? `Donde más tiempo pierdes: ${worst.slotName.toLowerCase()}.`
      : "No perdiste tiempo en pausas en este periodo.";
  }

  function formatShortDate(ms) {
    return new Date(ms).toLocaleDateString("es", { day: "numeric", month: "short", year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  }

  function renderComparison(comparison) {
    document.getElementById("stats-comparison-card").hidden = !comparison;
    if (!comparison) return;
    setText("comparison-subtitle", {
      TODAY: "Hoy frente a ayer a esta misma hora",
      WEEK: "Últimos 7 días frente a los 7 anteriores",
      MONTH: "Últimos 30 días frente a los 30 anteriores",
    }[ui.statsPeriod]);
    const { current, previous } = comparison;
    const container = document.getElementById("stats-comparison");
    if (!previous.sessionCount) {
      container.innerHTML = `<p class="meta-text">No hay sesiones en el periodo anterior para comparar.</p>`;
      return;
    }
    const metric = (label, key, format, unit = 1) => {
      // Se resta lo que se muestra, para que las cifras cuadren a la vista.
      const now = Math.floor(current[key] / unit + 1e-9) * unit;
      const before = Math.floor(previous[key] / unit + 1e-9) * unit;
      const diff = now - before;
      const change = Math.abs(diff) < unit / 2 ? "Igual" : `${format(Math.abs(diff))} ${diff > 0 ? "más" : "menos"}`;
      return `
        <div class="metric-mini">
          <span class="comparison-label">${label}</span>
          <strong class="tabular">${change}</strong>
          <span class="meta-text tabular">${format(now)}, antes ${format(before)}</span>
        </div>`;
    };
    const minutes = (sec) => (sec < 60 ? "0m" : formatDurationHuman(sec));
    const stars = (v) => v.toFixed(1);
    container.innerHTML = [
      metric("Enfoque", "focusSeconds", minutes, 60),
      metric("Sesiones", "sessionCount", String),
      current.sessionCount ? metric("Calidad media", "avgQuality", stars, 0.1) : "",
      metric("Tiempo perdido", "lostSeconds", minutes, 60),
    ].join("");
  }

  function renderWeeksChart({ weeks, avgWeekSeconds }) {
    const max = Math.max(600, ...weeks.map((w) => w.seconds));
    const w = 420;
    const step = (w - 16) / weeks.length;
    const barW = 22;
    const describe = (week) =>
      `${week.isCurrent ? "Esta semana" : `Semana del ${formatShortDate(week.startMillis)}`}: ${week.seconds ? `${formatDurationHuman(week.seconds)} en ${week.sessionCount} ses.` : "sin sesiones"}`;
    const bars = weeks.map((week, i) => {
      const x = 8 + i * step + (step - barW) / 2;
      const barH = (week.seconds / max) * 110;
      // Una etiqueta cada tres semanas, y siempre la actual.
      const label = week.isCurrent ? "Hoy" : i % 3 === 0 ? formatShortDate(week.startMillis).replace(/ (de )?\d{4}$/, "") : "";
      return `
        <g class="chart-point" role="button" tabindex="0" aria-label="${describe(week)}" data-week-idx="${i}">
          <rect x="${x}" y="16" width="${barW}" height="110" rx="6" class="chart-slot"></rect>
          ${barH > 0 ? `<rect x="${x}" y="${126 - barH}" width="${barW}" height="${barH}" rx="4" fill="${TOTAL_COLOR}"></rect>` : ""}
          ${label ? `<text x="${x + barW / 2}" y="148" text-anchor="middle" class="chart-label" font-size="11.5">${label}</text>` : ""}
        </g>`;
    }).join("");
    const container = document.getElementById("chart-weeks");
    container.innerHTML = `<svg viewBox="0 0 ${w} 160" role="group" aria-label="Enfoque de las últimas 12 semanas">${bars}</svg>`;
    container.querySelectorAll("[data-week-idx]").forEach((g) => {
      bindChartPoint(g, () => setText("chart-weeks-detail", describe(weeks[Number(g.dataset.weekIdx)])));
    });
    setText("weeks-average-label", avgWeekSeconds === null ? "" : `Media: ${formatDurationHuman(avgWeekSeconds)} por semana`);
  }

  function renderWeekdays(days) {
    const max = Math.max(...days.map((d) => d.avgSeconds));
    const best = days.find((d) => d.avgSeconds === max);
    document.getElementById("chart-weekdays").innerHTML = days.map((d) => `
      <div class="bar-row">
        <div class="bar-row-head">
          <span>${d.label}</span>
          <span class="tabular meta-text">${d.dayCount ? formatDurationHuman(d.avgSeconds) : "Sin datos"}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${max ? Math.round((d.avgSeconds / max) * 100) : 0}%;background:${TOTAL_COLOR}"></div></div>
      </div>`).join("");
    setText("weekdays-hint", max
      ? `Tu día más fuerte: ${best.label.toLowerCase()}.`
      : "Aparecerá cuando tengas sesiones de días anteriores.");
  }

  function renderRecords(records) {
    const rows = [
      ["Mejor día", formatDurationHuman(records.bestDay.seconds), formatShortDate(records.bestDay.startMillis)],
      ["Mejor semana", formatDurationHuman(records.bestWeek.seconds), `Semana del ${formatShortDate(records.bestWeek.startMillis)}`],
      ["Sesión más larga", formatDurationHuman(records.longestSession.seconds), formatShortDate(records.longestSession.startMillis)],
      ["Racha más larga", `${records.longestStreakDays} ${records.longestStreakDays === 1 ? "día" : "días"}`, "Días seguidos con alguna sesión"],
      ["Enfoque total", formatDurationHuman(records.totalSeconds), `${records.sessionCount} ${records.sessionCount === 1 ? "sesión" : "sesiones"}`],
    ];
    document.getElementById("stats-records").innerHTML = rows.map(([label, value, note]) => `
      <div><dt>${label}</dt><dd>${value}</dd><dd class="kpi-sub">${note}</dd></div>`).join("");
  }

  function renderWeeklyChart(series) {
    // Una pausa olvidada no debe aplastar la gráfica: su barra se recorta y el detalle da la cifra real.
    const focusMax = Math.max(10, ...series.map((d) => d.totalMinutes));
    const shownLost = (d) => Math.min(d.lostMinutes, focusMax);
    const maxMin = Math.max(10, ...series.map((d) => d.totalMinutes + shownLost(d)));
    const w = 420;
    const h = 160;
    const barW = 28;
    const step = (w - 40) / series.length;

    const describe = (d) =>
      `${d.dayLabel}: ${d.totalMinutes} min (Estudio ${d.studyMinutes}, Trabajo ${d.workMinutes}) en ${d.sessionCount} ses.${d.lostMinutes ? ` Tiempo perdido: ${formatDurationHuman(d.lostMinutes * 60)}.` : ""}`;

    const bars = series.map((d, i) => {
      const x = 28 + i * step + (step - barW) / 2;
      const studyH = (d.studyMinutes / maxMin) * 110;
      const workH = (d.workMinutes / maxMin) * 110;
      const yWork = 126 - workH;
      const yStudy = yWork - studyH;
      const lostH = (shownLost(d) / maxMin) * 110;
      const gap = d.totalMinutes > 0 ? 2 : 0;
      const yLost = yStudy - lostH;
      return `
        <g class="chart-point" role="button" tabindex="0" aria-label="${describe(d)}" data-weekly-idx="${i}">
          <rect x="${x}" y="16" width="${barW}" height="110" rx="6" class="chart-slot"></rect>
          ${workH > 0 ? `<rect x="${x}" y="${yWork}" width="${barW}" height="${workH}" rx="4" fill="${WORK_COLOR}"></rect>` : ""}
          ${studyH > 0 ? `<rect x="${x}" y="${yStudy}" width="${barW}" height="${studyH}" rx="4" fill="${STUDY_COLOR}"></rect>` : ""}
          ${lostH > gap ? `<rect x="${x}" y="${yLost}" width="${barW}" height="${lostH - gap}" rx="4" fill="${LOST_COLOR}"></rect>` : ""}
          <text x="${x + barW / 2}" y="148" text-anchor="middle" class="chart-label" font-size="11.5">${d.dayLabel}</text>
        </g>
      `;
    }).join("");

    const container = document.getElementById("chart-weekly");
    container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="Actividad de los últimos 7 días">${bars}</svg>`;
    container.querySelectorAll("[data-weekly-idx]").forEach((g) => {
      bindChartPoint(g, () => setText("chart-weekly-detail", describe(series[Number(g.dataset.weeklyIdx)])));
    });
  }

  function renderDonutChart(slices) {
    const container = document.getElementById("chart-donut");
    setPressed(document.getElementById("donut-location-btn"), ui.donutMode === "location");
    setPressed(document.getElementById("donut-tag-btn"), ui.donutMode === "tag");

    if (!slices.length) {
      container.innerHTML = `<p class="meta-text">Sin datos suficientes para ${ui.donutMode === "location" ? "lugar" : "etiqueta"}.</p>`;
      return;
    }

    if (ui.donutSelectedIndex >= slices.length) ui.donutSelectedIndex = 0;
    const active = slices[ui.donutSelectedIndex];
    const radius = 58;
    const circ = 2 * Math.PI * radius;
    let offset = 0;

    const arcs = slices.map((slice, i) => {
      const len = (slice.percent / 100) * circ;
      const color = DONUT_COLORS[i % DONUT_COLORS.length];
      const svgArc = `<circle cx="78" cy="78" r="${radius}" fill="none" stroke="${color}" stroke-width="${i === ui.donutSelectedIndex ? 22 : 18}" stroke-dasharray="${len} ${circ}" stroke-dashoffset="${-offset}" transform="rotate(-90 78 78)" data-donut-arc="${i}" style="cursor:pointer"></circle>`;
      offset += len;
      return svgArc;
    }).join("");

    const legend = slices.map((slice, i) => {
      const color = DONUT_COLORS[i % DONUT_COLORS.length];
      return `
        <button type="button" class="donut-legend-btn ${i === ui.donutSelectedIndex ? "is-active" : ""}" aria-pressed="${i === ui.donutSelectedIndex}" data-donut-idx="${i}">
          <span class="donut-legend-left">
            <span class="donut-dot" style="background:${color}"></span>
            <span>${escapeHtml(slice.label)}</span>
          </span>
          <span class="tabular meta-text">${slice.totalMinutes}m (${slice.percent}%)</span>
        </button>
      `;
    }).join("");

    renderKeepingFocus(container, `
      <div class="donut-svg-wrap" aria-hidden="true">
        <svg viewBox="0 0 156 156">
          <circle cx="78" cy="78" r="${radius}" fill="none" class="chart-track" stroke-width="18"></circle>
          ${arcs}
        </svg>
        <div class="donut-center">
          <strong>${active.percent}%</strong>
          <span>${escapeHtml(active.label)}</span>
        </div>
      </div>
      <div class="donut-legend">${legend}</div>
    `);

    container.querySelectorAll("[data-donut-idx], [data-donut-arc]").forEach((el) => {
      el.addEventListener("click", () => {
        ui.donutSelectedIndex = Number(el.dataset.donutIdx ?? el.dataset.donutArc);
        renderDonutChart(slices);
      });
    });
  }

  function renderTrendChart(points) {
    const container = document.getElementById("chart-trend");
    const statusEl = document.getElementById("trend-status-label");
    document.getElementById("trend-subtitle").textContent = points.length === 1 ? "Último bloque" : `Últimos ${points.length} bloques`;

    if (points.length < 2) {
      statusEl.textContent = "";
      container.innerHTML = `<p class="meta-text">Registra al menos 2 sesiones para ver la tendencia.</p>`;
      return;
    }

    const firstHalf = points.slice(0, Math.floor(points.length / 2));
    const secondHalf = points.slice(Math.floor(points.length / 2));
    const avg = (arr) => arr.reduce((a, b) => a + b.focusQuality, 0) / arr.length;
    const diff = avg(secondHalf) - avg(firstHalf);
    if (diff >= 0.25) {
      statusEl.textContent = "Subiendo";
      statusEl.style.color = "var(--focus)";
    } else if (diff <= -0.25) {
      statusEl.textContent = "En descenso";
      statusEl.style.color = "var(--danger)";
    } else {
      statusEl.textContent = "Estable";
      statusEl.style.color = "var(--text-muted)";
    }

    const w = 420;
    const h = 150;
    const padX = 38;
    const padY = 20;
    const stepX = (w - padX * 2) / Math.max(1, points.length - 1);
    const coords = points.map((p, i) => ({
      x: padX + i * stepX,
      y: padY + ((5 - p.focusQuality) / 4) * (h - padY * 2 - 12),
      p,
    }));
    const poly = coords.map((c) => `${c.x},${c.y}`).join(" ");

    const describe = (pt) =>
      `${pt.taskTitle}, ${pt.location}: ${pt.focusMinutes} min, calidad ${pt.focusQuality} de 5, ${pt.stage.title}`;

    renderKeepingFocus(container, `
      <svg viewBox="0 0 ${w} ${h}" role="group" aria-label="Tendencia de calidad">
        ${[1, 3, 5].map((q) => {
          const y = padY + ((5 - q) / 4) * (h - padY * 2 - 12);
          return `<line x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}" class="chart-grid" stroke-dasharray="3 4"></line>
                  <text x="6" y="${y + 4}" class="chart-label" font-size="10">${q}★</text>`;
        }).join("")}
        <polyline fill="none" stroke="${STUDY_COLOR}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${poly}"></polyline>
        ${coords.map((c, i) => `
          <circle cx="${c.x}" cy="${c.y}" r="${ui.selectedTrendIndex === i ? 7 : 4.5}" class="chart-point" role="button" tabindex="0" aria-label="${escapeHtml(describe(c.p))}" fill="${ui.selectedTrendIndex === i ? FOAM_COLOR : c.p.stage.mark}" stroke="${NIGHT_COLOR}" stroke-width="1.5" data-trend-idx="${i}"></circle>
        `).join("")}
      </svg>
    `);
    container.querySelectorAll("[data-trend-idx]").forEach((el) => {
      bindChartPoint(el, () => {
        ui.selectedTrendIndex = Number(el.dataset.trendIdx);
        setText("chart-trend-detail", describe(points[ui.selectedTrendIndex]));
        renderTrendChart(points);
      }, false);
    });
  }

  function renderHourlyChart(buckets) {
    const maxMin = Math.max(10, ...buckets.map((b) => b.totalMinutes));
    const w = 420;
    const h = 156;
    const step = (w - 32) / buckets.length;
    const barW = 30;

    const describe = (b) => b.sessionCount
      ? `${b.label} (${b.rangeLabel}): ${b.totalMinutes} min, calidad ${b.avgQuality.toFixed(1)}, ${b.sessionCount} ses.`
      : `${b.label} (${b.rangeLabel}): sin sesiones`;

    const bars = buckets.map((b, i) => {
      const x = 16 + i * step + (step - barW) / 2;
      const barH = (b.totalMinutes / maxMin) * 96;
      const y = 122 - barH;
      return `
        <g class="chart-point" role="button" tabindex="0" aria-label="${describe(b)}" data-hourly-idx="${i}">
          <rect x="${x}" y="26" width="${barW}" height="96" rx="6" class="chart-slot"></rect>
          ${barH > 0 ? `<rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="5" fill="${TOTAL_COLOR}"></rect>` : ""}
          <text x="${x + barW / 2}" y="142" text-anchor="middle" class="chart-label" font-size="10.5">${b.label}</text>
        </g>
      `;
    }).join("");

    const pts = buckets
      .map((b, i) => {
        if (!b.sessionCount) return null;
        const x = 16 + i * step + step / 2;
        const y = 26 + ((5 - b.avgQuality) / 4) * 96;
        return { x, y, i };
      })
      .filter(Boolean);

    const line = pts.length >= 2
      ? `<polyline fill="none" stroke="${FOAM_COLOR}" pointer-events="none" stroke-width="2" points="${pts.map((p) => `${p.x},${p.y}`).join(" ")}"></polyline>`
      : "";
    const dots = pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="${FOAM_COLOR}" pointer-events="none"></circle>`).join("");

    const container = document.getElementById("chart-hourly");
    container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="Ritmo por bloques horarios">${bars}${line}${dots}</svg>`;
    container.querySelectorAll("[data-hourly-idx]").forEach((el) => {
      bindChartPoint(el, () => setText("chart-hourly-detail", describe(buckets[Number(el.dataset.hourlyIdx)])));
    });
  }

  function renderLocationsCard(insights) {
    document.querySelectorAll("#location-metric-bar [data-loc-metric]").forEach((btn) => {
      setPressed(btn, btn.dataset.locMetric === ui.locationMetric);
    });

    const container = document.getElementById("chart-locations");
    if (!insights.length) {
      container.innerHTML = `<p class="meta-text">Al terminar un bloque elige dónde te concentraste para comparar en qué espacio rindes mejor.</p>`;
      return;
    }

    const sorted = [...insights].sort((a, b) => {
      if (ui.locationMetric === "quality") return b.avgQuality - a.avgQuality;
      if (ui.locationMetric === "avg") return b.avgFocusMinutes - a.avgFocusMinutes;
      if (ui.locationMetric === "total") return b.totalMinutes - a.totalMinutes;
      return b.productivityScore - a.productivityScore;
    });

    const maxVal = Math.max(1, ...sorted.map((it) => {
      if (ui.locationMetric === "quality") return 5;
      if (ui.locationMetric === "avg") return it.avgFocusMinutes;
      if (ui.locationMetric === "total") return it.totalMinutes;
      return 100;
    }));

    container.innerHTML = sorted.map((it) => {
      let val = it.productivityScore;
      let label = `${it.productivityScore} pts`;
      if (ui.locationMetric === "quality") {
        val = it.avgQuality;
        label = `★ ${it.avgQuality.toFixed(1)}`;
      } else if (ui.locationMetric === "avg") {
        val = it.avgFocusMinutes;
        label = `${it.avgFocusMinutes}m/blq`;
      } else if (ui.locationMetric === "total") {
        val = it.totalMinutes;
        label = `${it.totalMinutes}m`;
      }
      const pct = clamp((val / maxVal) * 100, 4, 100);
      return `
        <div class="bar-row">
          <div class="bar-row-head">
            <strong>${escapeHtml(it.location)}</strong>
            <span class="meta-text tabular">${label} · ${it.sessionCount} ses.</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          <span class="meta-text tabular">Prom. ${it.avgFocusMinutes}m · ★ ${it.avgQuality.toFixed(1)} · ${it.flow20PlusPercent}% Flujo 20m+ · ${it.distractionsPerHour.toFixed(1)} dist/h</span>
        </div>
      `;
    }).join("");
  }

  /* =========================================================
   * 14. RENDER: HISTORIAL
   * ========================================================= */
  function formatDayHeading(dayMillis) {
    const today = startOfDayMillis(Date.now());
    if (dayMillis === today) return "Hoy";
    if (dayMillis === startOfDayMillis(today - FLOW_CONSTANTS.DAY_MILLIS / 2)) return "Ayer";
    const text = new Date(dayMillis).toLocaleDateString("es", {
      weekday: "long", day: "numeric", month: "long",
      year: new Date(dayMillis).getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function renderSessionRow(s) {
    const stage = computeFlowStage(s.focusSeconds).currentStage;
    const ended = new Date(s.endedAtMillis);
    const time = `${String(ended.getHours()).padStart(2, "0")}:${String(ended.getMinutes()).padStart(2, "0")}`;
    const lostSecs = getLostSeconds(s);
    const restSecs = getRestSeconds(s);
    const details = [
      restSecs > 0 ? `Descanso ${formatDurationHuman(restSecs)}` : "Sin descanso",
      ...(lostSecs > 0 ? [`Perdido ${formatDurationHuman(lostSecs)}`] : []),
      `Calidad ${s.focusQuality}/5`,
    ];
    if (s.distractionCount > 0) details.push(`${s.distractionCount} ${s.distractionCount === 1 ? "distracción" : "distracciones"}`);
    const meta = [time, getCategory(s.category).label, s.subTag, (s.location || "").trim(), s.isManualEntry ? "Manual" : ""]
      .filter(Boolean).map(escapeHtml).join(", ");
    return `
      <article class="session-row">
        <span class="depth-gauge" role="img" aria-label="Llegaste a ${stage.title}" title="${stage.title}">
          ${STAGES.map((st) => `<i style="${st.stepNumber <= stage.stepNumber ? `background:${st.mark}` : ""}"></i>`).join("")}
        </span>
        <div class="session-body">
          <h3 class="session-title">${escapeHtml(s.taskTitle)}</h3>
          <p class="session-meta">${meta}</p>
          <p class="session-metrics">${details.map((d) => `<span>${d}</span>`).join("")}</p>
          ${s.notes ? `<p class="session-notes">${escapeHtml(s.notes)}</p>` : ""}
        </div>
        <strong class="session-duration">${formatDurationHuman(s.focusSeconds)}</strong>
        <button type="button" class="btn-delete-icon" data-delete-id="${escapeHtml(s.id)}" aria-label="Eliminar sesión ${escapeHtml(s.taskTitle)}">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M9 6V4h6v2" />
          </svg>
        </button>
      </article>
    `;
  }

  function renderHistoryView() {
    document.getElementById("history-count-label").textContent =
      `${sessions.length} ${sessions.length === 1 ? "bloque guardado" : "bloques guardados"} en este dispositivo`;

    document.querySelectorAll("#history-filter-bar [data-filter]").forEach((btn) => {
      setPressed(btn, btn.dataset.filter === ui.historyFilter);
    });

    const query = ui.historySearch.trim().toLowerCase();
    document.getElementById("history-search-clear").hidden = !query;

    const filtered = sessions.filter((s) => {
      if (ui.historyFilter !== "ALL" && s.category !== ui.historyFilter) return false;
      if (!query) return true;
      const hay = `${s.taskTitle} ${s.subTag} ${s.location || ""} ${s.notes || ""}`.toLowerCase();
      return hay.includes(query);
    });

    const listEl = document.getElementById("history-list");
    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <p class="empty-desc">${sessions.length ? "Ninguna sesión coincide. Prueba con otra búsqueda o filtro." : "Aquí aparecerán tus bloques. Inicia uno en Enfoque o registra una sesión manual."}</p>
        </div>
      `;
      return;
    }

    const days = new Map();
    for (const s of [...filtered].sort((a, b) => b.endedAtMillis - a.endedAtMillis)) {
      const key = startOfDayMillis(s.endedAtMillis);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(s);
    }
    listEl.innerHTML = [...days].map(([day, list]) => `
      <section class="day-group">
        <header class="day-head">
          <h2>${formatDayHeading(day)}</h2>
          <span>${formatDurationHuman(list.reduce((acc, s) => acc + s.focusSeconds, 0))} en flujo</span>
        </header>
        ${list.map(renderSessionRow).join("")}
      </section>
    `).join("");

    listEl.querySelectorAll("[data-delete-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.deleteId;
        openConfirm(
          "Eliminar sesión",
          "¿Deseas borrar este bloque de tu historial y estadísticas?",
          "Eliminar",
          () => {
            sessions = sessions.filter((s) => s.id !== id);
            persistSessions();
            renderHistoryView();
            showToast("Sesión eliminada.");
          }
        );
      });
    });
  }

  /* =========================================================
   * 15. RENDER: MÉTODO
   * ========================================================= */
  function renderMethodView() {
    const div = prefs.breakRatioDivisor;
    document.getElementById("guide-step5-desc").textContent =
      `Descansa según tu fórmula (ej. 1:${div}) para recargar sin enfriarte.`;
    document.getElementById("guide-formula-title").textContent = `Fórmula de descanso (Ratio 1:${div})`;
    document.getElementById("guide-formula-desc").textContent =
      `Descanso = Tiempo enfocado ÷ ${div}. (Usa 1:4 para esfuerzo cognitivo muy alto, 1:5 estándar o 1:6 para flujo ligero).`;

    const examples = [20, 25, 45, 60, 90];
    document.getElementById("guide-formula-table").innerHTML = examples.map((mins) => {
      const rest = Math.max(1, Math.round(mins / div));
      return `
        <div class="formula-row" role="row">
          <span role="cell">${mins} min de flujo</span>
          <strong role="cell">${rest} min de descanso</strong>
        </div>
      `;
    }).join("");
  }

  /* =========================================================
   * 16. RENDER: AJUSTES Y ANIMACIONES
   * ========================================================= */
  function renderSettingsModal() {
    document.querySelectorAll("#settings-ratio-options [data-divisor]").forEach((btn) => {
      setPressed(btn, Number(btn.dataset.divisor) === prefs.breakRatioDivisor);
    });
    const goal = prefs.dailyGoalMinutes;
    document.getElementById("settings-daily-goal").value = String(goal);
    document.getElementById("settings-daily-goal-label").textContent =
      `Meta diaria de enfoque: ${goal} min (${Math.floor(goal / 60)}h ${goal % 60}m)`;

    document.getElementById("settings-haptic").checked = Boolean(prefs.hapticOnBreakEnd);
    document.getElementById("settings-sound").checked = Boolean(prefs.soundOnBreakEnd);

    const hasVibrate = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
    document.getElementById("haptic-support-note").textContent = hasVibrate
      ? "Compatible en este dispositivo"
      : "No disponible en este navegador/dispositivo";

    const notifText = document.getElementById("notification-status-text");
    const notifBtn = document.getElementById("request-notifications-btn");
    if (typeof Notification === "undefined") {
      notifText.textContent = "Este navegador no soporta la API de Notificaciones. Se usará el aviso visual en pantalla, sonido y título de pestaña.";
      notifBtn.hidden = true;
    } else if (Notification.permission === "granted") {
      notifText.textContent = "Permiso concedido. Recibirás un aviso del sistema cuando termine tu descanso.";
      notifBtn.hidden = true;
    } else if (Notification.permission === "denied") {
      notifText.textContent = "Notificaciones bloqueadas por el navegador. Como alternativa recibirás alerta visual, sonido y parpadeo en la pestaña.";
      notifBtn.hidden = true;
    } else {
      notifText.textContent = "Activa las notificaciones para recibir el aviso de fin de descanso aunque la pestaña esté en segundo plano.";
      notifBtn.hidden = false;
    }
  }

  function renderScenePicker() {
    const options = [{ id: "MAREA", title: "Marea nocturna" }, ...BACKGROUNDS];
    const selected = getBackground()?.id || "MAREA";
    const backgrounds = document.getElementById("background-picker-grid");
    renderKeepingFocus(backgrounds, options.map((b) => `
      <button type="button" class="background-option ${selected === b.id ? "is-active" : ""}" aria-pressed="${selected === b.id}" data-pick-background="${b.id}">
        ${b.thumb ? `<img src="${b.thumb}" alt="" width="320" height="200" />` : `<span class="background-tide" aria-hidden="true"></span>`}
        <span>${escapeHtml(b.title)}</span>
      </button>
    `).join(""));
    backgrounds.querySelectorAll("[data-pick-background]").forEach((btn) => {
      btn.addEventListener("click", () => pickScene({ background: btn.dataset.pickBackground }));
    });

    const animations = document.getElementById("animation-picker-grid");
    renderKeepingFocus(animations, ANIMATIONS.map((a) => {
      const active = prefs.timerAnimation === a.id;
      const auto = resolveAnimation("AUTO", timer.phase === "BREAK", timer.category, timer.subTag);
      return `
      <button type="button" class="animation-option ${active ? "is-active" : ""}" aria-pressed="${active}" data-pick-anim="${a.id}">
        <strong>${escapeHtml(a.title)}</strong>
        <span>${escapeHtml(a.id === "AUTO" ? `Ahora: ${auto.title}` : a.subtitle)}</span>
      </button>`;
    }).join(""));
    animations.querySelectorAll("[data-pick-anim]").forEach((btn) => {
      btn.addEventListener("click", () => pickScene({ timerAnimation: btn.dataset.pickAnim }));
    });
  }

  function pickScene(change) {
    Object.assign(prefs, change);
    persistPrefs();
    renderScenePicker();
    renderTimerView();
    ensureCanvasLoop();
  }

  function openScenePicker() {
    renderScenePicker();
    openModal("modal-animation");
  }

  /* =========================================================
   * 17. NAVEGACIÓN DE PESTAÑAS
   * ========================================================= */
  function switchTab(tab) {
    ui.activeTab = tab;
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
      btn.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll(".view").forEach((view) => {
      const isMatch = view.id === `view-${tab}`;
      view.classList.toggle("is-active", isMatch);
      view.hidden = !isMatch;
    });

    if (tab === "timer") renderTimerView();
    else if (tab === "stats") renderStatsView();
    else if (tab === "history") renderHistoryView();
    else if (tab === "method") renderMethodView();

    renderActiveSessionSurface();
    ensureCanvasLoop();
  }

  /* =========================================================
   * 18. EVENT LISTENERS
   * ========================================================= */
  function bindEvents() {
    // Nav tabs
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
      btn.addEventListener("keydown", (e) => {
        const tabs = [...btn.parentElement.querySelectorAll("[data-tab]")];
        const i = tabs.indexOf(btn);
        const next = {
          ArrowRight: tabs[(i + 1) % tabs.length],
          ArrowLeft: tabs[(i - 1 + tabs.length) % tabs.length],
          Home: tabs[0],
          End: tabs[tabs.length - 1],
        }[e.key];
        if (!next) return;
        e.preventDefault();
        switchTab(next.dataset.tab);
        next.focus();
      });
    });
    document.querySelector("[data-nav-link='timer']").addEventListener("click", (e) => {
      e.preventDefault();
      switchTab("timer");
    });

    // Empty stats CTA
    document.getElementById("empty-stats-start-btn").addEventListener("click", () => {
      switchTab("timer");
      if (timer.phase === "IDLE") startFlow();
    });

    // Banner alerts
    document.getElementById("banner-extend-btn").addEventListener("click", extendBreakTwoMinutes);
    document.getElementById("banner-finish-btn").addEventListener("click", finishBreakAndReturnIdle);

    // Timer buttons
    document.getElementById("start-flow-btn").addEventListener("click", startFlow);
    document.getElementById("pause-resume-btn").addEventListener("click", () => {
      if (timer.phase === "FLOWING") pauseFlow();
      else if (timer.phase === "PAUSED") resumeFlow();
    });
    document.getElementById("finish-flow-btn").addEventListener("click", finishFlowToReflection);
    document.getElementById("extend-break-btn").addEventListener("click", extendBreakTwoMinutes);
    document.getElementById("finish-break-btn").addEventListener("click", finishBreakAndReturnIdle);

    // Controles del reloj grande (pantalla completa) y barra persistente
    document.getElementById("focus-minimize-btn").addEventListener("click", () => {
      minimizeOverlay();
    });
    document.getElementById("focus-animation-btn").addEventListener("click", openScenePicker);
    document.getElementById("focus-pause-resume-btn").addEventListener("click", () => {
      if (timer.phase === "FLOWING") pauseFlow();
      else if (timer.phase === "PAUSED") resumeFlow();
    });
    document.getElementById("focus-finish-btn").addEventListener("click", finishFlowToReflection);
    document.getElementById("focus-distraction-btn").addEventListener("click", () => {
      document.getElementById("distraction-input").value = "";
      openModal("modal-distraction");
    });
    const reopenFocusClock = () => {
      if (timer.phase === "BREAK") {
        switchTab("timer");
        return;
      }
      ui.focusOverlayMinimized = false;
      renderActiveSessionSurface();
      renderTimerTickOnly();
      ensureCanvasLoop();
    };
    document.getElementById("active-bar-expand-btn").addEventListener("click", reopenFocusClock);
    document.getElementById("active-bar-open-btn").addEventListener("click", reopenFocusClock);
    document.getElementById("active-bar-pause-btn").addEventListener("click", () => {
      if (timer.phase === "FLOWING") pauseFlow();
      else if (timer.phase === "PAUSED") resumeFlow();
    });

    // Category buttons
    document.getElementById("cat-study-btn").addEventListener("click", () => {
      timer.category = "STUDY";
      timer.subTag = "General";
      prefs.selectedCategory = "STUDY";
      prefs.selectedSubTag = "General";
      persistPrefs();
      persistTimer();
      renderTimerView();
    });
    document.getElementById("cat-work-btn").addEventListener("click", () => {
      timer.category = "WORK";
      timer.subTag = "General";
      prefs.selectedCategory = "WORK";
      prefs.selectedSubTag = "General";
      persistPrefs();
      persistTimer();
      renderTimerView();
    });

    // Tags delegation
    document.getElementById("tags-row").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-tag]");
      if (!btn) return;
      timer.subTag = btn.dataset.selectTag;
      prefs.selectedSubTag = timer.subTag;
      persistPrefs();
      persistTimer();
      renderTimerView();
    });

    // Reflection events
    document.getElementById("reflection-locations-row").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-location]");
      if (!btn) return;
      const loc = btn.dataset.selectLocation;
      timer.reflectionLocation = timer.reflectionLocation.toLowerCase() === loc.toLowerCase() ? "" : loc;
      persistTimer();
      renderReflection();
    });
    document.getElementById("reflection-notes-input").addEventListener("input", (e) => {
      timer.reflectionNotes = e.target.value;
      persistTimer();
    });
    document.getElementById("save-start-break-btn").addEventListener("click", () => saveAndStartBreak(null));
    document.getElementById("start-long-break-btn").addEventListener("click", () => saveAndStartBreak(FLOW_CONSTANTS.LONG_BREAK_SECONDS));
    document.getElementById("save-without-break-btn").addEventListener("click", saveWithoutBreak);
    document.getElementById("discard-session-btn").addEventListener("click", () => {
      openConfirm(
        "Descartar sesión",
        "Se perderá este bloque sin guardarse en tu historial.",
        "Descartar",
        discardCurrentSession
      );
    });

    // Task modal
    document.getElementById("task-title-btn").addEventListener("click", () => {
      document.getElementById("task-title-input").value = timer.taskTitle || "";
      openModal("modal-task");
    });
    document.getElementById("save-task-title-btn").addEventListener("click", () => {
      timer.taskTitle = document.getElementById("task-title-input").value.trim().slice(0, 80);
      persistTimer();
      renderTimerView();
      closeAllModals();
    });

    // Custom tag modal
    document.getElementById("open-custom-tag-btn").addEventListener("click", () => {
      document.getElementById("custom-tag-input").value = "";
      const wrap = document.getElementById("saved-custom-tags-wrap");
      const list = document.getElementById("saved-custom-tags-list");
      wrap.hidden = prefs.customTags.length === 0;
      list.innerHTML = prefs.customTags.map((t) => `
        <span class="chip-btn">
          <button type="button" style="background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:0" data-use-custom-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>
          <button type="button" class="chip-remove" data-del-custom-tag="${escapeHtml(t)}" aria-label="Quitar ${escapeHtml(t)}">×</button>
        </span>
      `).join("");
      list.querySelectorAll("[data-use-custom-tag]").forEach((b) => b.addEventListener("click", () => {
        timer.subTag = b.dataset.useCustomTag;
        prefs.selectedSubTag = timer.subTag;
        persistPrefs();
        persistTimer();
        renderTimerView();
        closeAllModals();
      }));
      list.querySelectorAll("[data-del-custom-tag]").forEach((b) => b.addEventListener("click", () => {
        removeCustomTag(b.dataset.delCustomTag);
        closeAllModals();
      }));
      openModal("modal-tag");
    });
    document.getElementById("save-custom-tag-btn").addEventListener("click", () => {
      const val = document.getElementById("custom-tag-input").value;
      if (val.trim()) {
        addCustomTag(val);
        closeAllModals();
      }
    });

    // Custom location modal
    document.getElementById("open-custom-location-btn").addEventListener("click", () => {
      document.getElementById("custom-location-input").value = "";
      const wrap = document.getElementById("saved-custom-locations-wrap");
      const list = document.getElementById("saved-custom-locations-list");
      wrap.hidden = prefs.savedLocations.length === 0;
      list.innerHTML = prefs.savedLocations.map((l) => `
        <span class="chip-btn chip-location">
          <button type="button" style="background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:0" data-use-custom-loc="${escapeHtml(l)}">${escapeHtml(l)}</button>
          <button type="button" class="chip-remove" data-del-custom-loc="${escapeHtml(l)}" aria-label="Quitar ${escapeHtml(l)}">×</button>
        </span>
      `).join("");
      list.querySelectorAll("[data-use-custom-loc]").forEach((b) => b.addEventListener("click", () => {
        timer.reflectionLocation = b.dataset.useCustomLoc;
        prefs.lastLocation = timer.reflectionLocation;
        persistPrefs();
        persistTimer();
        renderReflection();
        closeAllModals();
      }));
      list.querySelectorAll("[data-del-custom-loc]").forEach((b) => b.addEventListener("click", () => {
        removeCustomLocation(b.dataset.delCustomLoc);
        closeAllModals();
      }));
      openModal("modal-location");
    });
    document.getElementById("save-custom-location-btn").addEventListener("click", () => {
      const val = document.getElementById("custom-location-input").value;
      if (val.trim()) {
        addCustomLocation(val);
        closeAllModals();
      }
    });

    // Distraction modal
    document.getElementById("open-distraction-btn").addEventListener("click", () => {
      document.getElementById("distraction-input").value = "";
      openModal("modal-distraction");
    });
    document.getElementById("save-distraction-btn").addEventListener("click", () => {
      logDistraction(document.getElementById("distraction-input").value);
      closeAllModals();
    });

    // Animation picker modal
    document.getElementById("open-animation-picker-btn").addEventListener("click", openScenePicker);

    // Settings modal
    document.getElementById("open-settings-btn").addEventListener("click", () => {
      renderSettingsModal();
      openModal("modal-settings");
    });
    document.querySelectorAll("#settings-ratio-options [data-divisor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const div = Number(btn.dataset.divisor);
        prefs.breakRatioDivisor = div;
        if (timer.phase === "IDLE") timer.breakRatioDivisor = div;
        persistPrefs();
        persistTimer();
        renderSettingsModal();
        renderTimerView();
        renderMethodView();
      });
    });
    document.getElementById("settings-daily-goal").addEventListener("input", (e) => {
      prefs.dailyGoalMinutes = clamp(Number(e.target.value), 30, 480);
      persistPrefs();
      renderSettingsModal();
      if (ui.activeTab === "stats") renderStatsView();
    });
    document.getElementById("settings-haptic").addEventListener("change", (e) => {
      prefs.hapticOnBreakEnd = Boolean(e.target.checked);
      persistPrefs();
    });
    document.getElementById("settings-sound").addEventListener("change", (e) => {
      prefs.soundOnBreakEnd = Boolean(e.target.checked);
      persistPrefs();
    });
    document.getElementById("settings-scene-btn").addEventListener("click", openScenePicker);
    document.getElementById("test-feedback-btn").addEventListener("click", () => {
      triggerBreakFinishedAlert(true);
    });
    document.getElementById("request-notifications-btn").addEventListener("click", () => {
      if (typeof Notification === "undefined") return;
      Notification.requestPermission().then(() => {
        renderSettingsModal();
      }).catch(() => renderSettingsModal());
    });
    document.getElementById("clear-all-data-btn").addEventListener("click", () => {
      openConfirm(
        "Borrar todos los datos",
        account
          ? "Se eliminarán de este navegador el historial, los ajustes y el cronómetro de tu cuenta, y se cerrará la sesión. La copia guardada en tu cuenta no se borra."
          : "Se eliminará permanentemente tu historial, etiquetas, lugares, estado del temporizador y ajustes guardados en este navegador.",
        "Sí, borrar todo",
        () => {
          removeSpace(owner());
          if (account) closeSession();
          else loadSpace();
          switchTab("timer");
          showToast("Los datos se borraron de este navegador.");
        }
      );
    });

    // Stats controls
    document.querySelectorAll("#stats-period-bar [data-period]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.statsPeriod = btn.dataset.period;
        ui.selectedTrendIndex = null;
        ui.selectedHourlyIndex = null;
        renderStatsView();
      });
    });
    document.getElementById("donut-location-btn").addEventListener("click", () => {
      ui.donutMode = "location";
      ui.donutSelectedIndex = 0;
      renderStatsView();
    });
    document.getElementById("donut-tag-btn").addEventListener("click", () => {
      ui.donutMode = "tag";
      ui.donutSelectedIndex = 0;
      renderStatsView();
    });
    document.querySelectorAll("#location-metric-bar [data-loc-metric]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.locationMetric = btn.dataset.locMetric;
        renderStatsView();
      });
    });

    // History controls
    document.getElementById("history-search-input").addEventListener("input", (e) => {
      ui.historySearch = e.target.value;
      renderHistoryView();
    });
    document.getElementById("history-search-clear").addEventListener("click", () => {
      ui.historySearch = "";
      document.getElementById("history-search-input").value = "";
      renderHistoryView();
    });
    document.querySelectorAll("#history-filter-bar [data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.historyFilter = btn.dataset.filter;
        renderHistoryView();
      });
    });

    // Manual session modal
    const populateManualTags = () => {
      const sel = document.getElementById("manual-tag-select");
      sel.innerHTML = getTagsForCategory(ui.manualCategory)
        .map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`)
        .join("");
    };
    document.getElementById("open-manual-session-btn").addEventListener("click", () => {
      ui.manualCategory = "STUDY";
      ui.manualQuality = 4;
      ui.manualBreakEdited = false;
      setPressed(document.getElementById("manual-cat-study"), true);
      setPressed(document.getElementById("manual-cat-work"), false);
      document.getElementById("manual-title-input").value = "";
      document.getElementById("manual-focus-input").value = "40";
      document.getElementById("manual-break-input").value = String(Math.max(1, Math.round(40 / prefs.breakRatioDivisor)));
      document.getElementById("manual-location-input").value = prefs.lastLocation || "";
      document.getElementById("manual-notes-input").value = "";
      document.getElementById("manual-location-datalist").innerHTML = getRememberedLocations()
        .map((l) => `<option value="${escapeHtml(l)}"></option>`)
        .join("");
      populateManualTags();
      const handleManualStar = (r) => {
        ui.manualQuality = r;
        renderStarsContainer("manual-stars", r, handleManualStar);
      };
      renderStarsContainer("manual-stars", ui.manualQuality, handleManualStar);
      openModal("modal-manual");
    });
    document.getElementById("manual-cat-study").addEventListener("click", () => {
      ui.manualCategory = "STUDY";
      setPressed(document.getElementById("manual-cat-study"), true);
      setPressed(document.getElementById("manual-cat-work"), false);
      populateManualTags();
    });
    document.getElementById("manual-cat-work").addEventListener("click", () => {
      ui.manualCategory = "WORK";
      setPressed(document.getElementById("manual-cat-work"), true);
      setPressed(document.getElementById("manual-cat-study"), false);
      populateManualTags();
    });
    document.getElementById("manual-focus-input").addEventListener("input", (e) => {
      if (ui.manualBreakEdited) return;
      const mins = Math.max(0, Number(e.target.value) || 0);
      document.getElementById("manual-break-input").value = mins > 0
        ? String(Math.max(1, Math.round(mins / prefs.breakRatioDivisor)))
        : "0";
    });
    document.getElementById("manual-break-input").addEventListener("input", () => {
      ui.manualBreakEdited = true;
    });
    document.getElementById("manual-session-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const focusMin = clamp(Number(document.getElementById("manual-focus-input").value) || 0, 1, 600);
      const breakMin = clamp(Number(document.getElementById("manual-break-input").value) || 0, 0, 180);
      const subTag = document.getElementById("manual-tag-select").value || "General";
      const cleanLoc = document.getElementById("manual-location-input").value.trim().slice(0, MAX_LOCATION_LENGTH);
      const now = Date.now();
      const focusSecs = focusMin * 60;
      const session = {
        id: uid(),
        taskTitle: document.getElementById("manual-title-input").value.trim().slice(0, 80) || `${getCategory(ui.manualCategory).label} · ${subTag}`,
        category: ui.manualCategory,
        subTag,
        location: cleanLoc,
        startedAtMillis: now - focusSecs * 1000,
        endedAtMillis: now,
        focusSeconds: focusSecs,
        earnedBreakSeconds: calculateEarnedBreakSeconds(focusSecs, prefs.breakRatioDivisor),
        actualBreakSeconds: breakMin * 60,
        breakRatioDivisor: prefs.breakRatioDivisor,
        focusQuality: ui.manualQuality,
        distractionCount: 0,
        notes: document.getElementById("manual-notes-input").value.trim(),
        isManualEntry: true,
      };
      if (cleanLoc) {
        prefs.lastLocation = cleanLoc;
        const lower = cleanLoc.toLowerCase();
        if (!DEFAULT_LOCATIONS.some((l) => l.toLowerCase() === lower) &&
            !prefs.savedLocations.some((l) => l.toLowerCase() === lower)) {
          prefs.savedLocations.push(cleanLoc);
        }
        persistPrefs();
      }
      sessions.unshift(session);
      persistSessions();
      closeAllModals();
      renderHistoryView();
      showToast("Sesión manual guardada.");
    });

    // Generic modal closing & confirm
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", closeAllModals);
    });
    document.getElementById("modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "modal-backdrop") closeAllModals();
    });
    document.getElementById("modal-confirm-ok-btn").addEventListener("click", () => {
      const cb = ui.confirmCallback;
      closeAllModals();
      if (typeof cb === "function") cb();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && !document.getElementById("modal-backdrop").hidden) {
        trapModalFocus(e);
        return;
      }
      if (e.key !== "Escape") return;
      if (!document.getElementById("modal-backdrop").hidden) {
        closeAllModals();
      } else if (isFocusOverlayVisible()) {
        minimizeOverlay();
      }
    });
    window.addEventListener("resize", ensureCanvasLoop);

    [
      ["task-title-input", "save-task-title-btn"],
      ["custom-tag-input", "save-custom-tag-btn"],
      ["custom-location-input", "save-custom-location-btn"],
      ["distraction-input", "save-distraction-btn"],
    ].forEach(([inputId, btnId]) => {
      document.getElementById(inputId).addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          document.getElementById(btnId).click();
        }
      });
    });

    // Drift recovery on tab focus/visibility change
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        renderTimerTickOnly();
        if (timer.phase === "BREAK" && timer.breakCompletedNotified && getBreakRemainingSeconds() === 0) {
          stopTitleBlink();
        }
      }
    });
  }

  /* =========================================================
   * 19. CUENTA Y SINCRONIZACIÓN
   * ========================================================= */
  const cloud = {
    epoch: 0, // cambia al entrar o salir: descarta respuestas de una sesión anterior
    revision: 0, // cambia con cada edición local
    rest: {}, // datos de otras aplicaciones en el mismo objeto
    busy: false,
    running: null,
    timeout: null,
    retryAt: 0,
    error: "",
    blocked: false, // demasiado grande o inválido: esperar a que cambien los datos
    conflict: null, // { datos, version } más reciente del servidor, pendiente de decidir
    pendingPrompt: null, // "expired" | "conflict"
  };
  let authMode = "login";

  function hasUserData(space) {
    return space.sessions.length > 0
      || JSON.stringify(pickPrefs(space.prefs)) !== JSON.stringify(pickPrefs(defaultPrefs()));
  }

  function markDirty() {
    if (!account) return;
    cloud.revision++;
    cloud.blocked = false;
    sync.dirty = true;
    persistSync();
    scheduleSync(2000);
    renderAccount();
  }

  function scheduleSync(delay) {
    window.clearTimeout(cloud.timeout);
    if (!account || !account.token) return;
    cloud.timeout = window.setTimeout(runSync, Math.max(delay, cloud.retryAt - Date.now()));
  }

  // Carga en memoria el espacio de la cuenta activa (o el de sin cuenta) y redibuja.
  function loadSpace() {
    ({ prefs, sessions, timer, sync } = readSpace(owner()));
    lastPrefsJson = JSON.stringify(pickPrefs(prefs));
    ui.announcedStage = null;
    stopTitleBlink();
    document.title = ui.defaultTitle;
    document.getElementById("break-alert-banner").hidden = true;
    switchTab(ui.activeTab);
    renderAccount();
  }

  function replaceData(data) {
    sessions = data.sessions;
    prefs = { ...prefs, ...data.prefs };
    lastPrefsJson = JSON.stringify(pickPrefs(prefs));
    if (timer.phase === "IDLE") timer.breakRatioDivisor = prefs.breakRatioDivisor;
    saveJson(spaceKey("SESSIONS", owner()), sessions);
    saveJson(spaceKey("PREFS", owner()), prefs);
    if (ui.activeTab === "timer" && timer.phase === "REFLECTION") renderReflection();
    else switchTab(ui.activeTab);
  }

  // Aplica lo que hay en el servidor. Nunca sustituye cambios locales sin subir: para eso pregunta.
  function receive(progress) {
    const version = Number(progress?.version) || 0;
    const { data, rest } = decodeData(progress?.datos);
    if (version === sync.version) {
      cloud.rest = rest;
      return;
    }
    const mark = data ? fingerprint(data) : "";
    if (data && (mark === sync.base || mark === sync.sent)) {
      // Cambió la versión, pero no lo nuestro: escribió otra app o se perdió la respuesta de un guardado.
      Object.assign(cloud, { rest });
      Object.assign(sync, { version, base: mark });
      persistSync();
      return;
    }
    if (data && sync.dirty && !sync.mergeNext) {
      cloud.conflict = { version, data, rest };
      cloud.pendingPrompt = "conflict";
      return;
    }
    cloud.rest = rest;
    sync.version = version;
    if (data && sync.dirty) replaceData(mergeData({ sessions, prefs }, data));
    else if (data) replaceData(data);
    else sync.dirty = hasUserData({ sessions, prefs });
    sync.mergeNext = false;
    sync.base = mark;
    persistSync();
  }

  function runSync() {
    window.clearTimeout(cloud.timeout);
    if (!account || !account.token || cloud.conflict) return Promise.resolve();
    if (!cloud.busy) cloud.running = syncNow();
    return cloud.running;
  }

  async function syncNow() {
    const { epoch } = cloud;
    const { token } = account;
    cloud.busy = true;
    renderAccount();
    try {
      const progress = await api.getProgress(token);
      if (epoch !== cloud.epoch) return;
      receive(progress);
      if (sync.dirty && !cloud.conflict && !cloud.blocked) {
        const { revision } = cloud;
        sync.sent = fingerprint({ sessions, prefs });
        persistSync();
        const saved = await api.putProgress(token, encodeData({ sessions, prefs }, cloud.rest), sync.version);
        if (epoch !== cloud.epoch) return;
        sync.version = Number(saved?.version) || sync.version + 1;
        sync.base = sync.sent;
        sync.dirty = revision !== cloud.revision;
        persistSync();
      }
      if (!cloud.blocked) cloud.error = "";
    } catch (error) {
      if (epoch !== cloud.epoch) return;
      handleSyncError(error);
    } finally {
      if (epoch === cloud.epoch) {
        cloud.busy = false;
        if (sync.dirty && !cloud.blocked && !cloud.conflict) scheduleSync(cloud.error ? 60000 : 2000);
        renderAccount();
      }
    }
  }

  function handleSyncError(error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 401) {
      expireSession();
      return;
    }
    if (error.status === 409) {
      if (error.current) receive(error.current);
      // Sin el detalle de lo guardado, el siguiente intento lo pide con GET.
      return;
    }
    cloud.error = error.message;
    if (error.status === 413 || error.status === 422) {
      cloud.blocked = true;
      cloud.error += " Todo sigue guardado en este navegador.";
    }
    if (error.status === 429) cloud.retryAt = Date.now() + (error.retryAfter || 60) * 1000;
  }

  function askConflict() {
    const { conflict } = cloud;
    if (!conflict) return;
    const count = (n) => `${n} ${n === 1 ? "sesión" : "sesiones"}`;
    const resolve = (choose) => () => {
      if (cloud.conflict !== conflict) return;
      cloud.conflict = null;
      cloud.rest = conflict.rest;
      sync.version = conflict.version;
      choose();
      persistSync();
      runSync();
    };
    openChoice(
      "Hay cambios en otro dispositivo",
      `Tu cuenta tiene ${count(conflict.data.sessions.length)} y este navegador ${count(sessions.length)}, con cambios sin subir. Unir conserva las sesiones de ambos; si borraste alguna en uno solo, puede reaparecer.`,
      [
        { label: "Unir ambos", action: resolve(() => replaceData(mergeData({ sessions, prefs }, conflict.data))) },
        { label: "Usar los de mi cuenta", action: resolve(() => { replaceData(conflict.data); sync.dirty = false; }) },
        { label: "Usar los de este navegador", action: resolve(() => {}) },
      ],
      renderAccount
    );
  }

  // Los avisos esperan a que termine el bloque: nunca interrumpen el enfoque.
  function showPendingPrompt() {
    if (!cloud.pendingPrompt || !document.getElementById("modal-backdrop").hidden) return;
    if (timer.phase !== "IDLE" && timer.phase !== "BREAK") return;
    const prompt = cloud.pendingPrompt;
    cloud.pendingPrompt = null;
    if (prompt === "conflict") askConflict();
    else if (account && !account.token) openAuth("login", "Tu sesión caducó. Inicia sesión de nuevo para seguir guardando en tu cuenta.");
  }

  function resetCloud() {
    window.clearTimeout(cloud.timeout);
    Object.assign(cloud, {
      epoch: cloud.epoch + 1, rest: {}, busy: false, retryAt: 0, error: "", blocked: false, conflict: null, pendingPrompt: null,
    });
  }

  function expireSession() {
    resetCloud();
    account = { ...account, token: null, expira: null };
    saveJson(ACCOUNT_KEY, account);
    cloud.pendingPrompt = "expired";
    renderAccount();
  }

  function closeSession() {
    resetCloud();
    account = null;
    try { window.localStorage.removeItem(ACCOUNT_KEY); } catch {}
    loadSpace();
  }

  // Pasa los datos de sin cuenta al espacio de la cuenta y solo entonces borra los originales.
  function adoptGuestData() {
    const guest = readSpace("");
    const target = readSpace(owner());
    const merged = hasUserData(target) ? mergeData(target, guest) : guest;
    const stored = saveJson(spaceKey("SESSIONS", owner()), merged.sessions)
      && saveJson(spaceKey("PREFS", owner()), { ...guest.prefs, ...merged.prefs })
      && saveJson(spaceKey("SYNC", owner()), { ...target.sync, dirty: true, mergeNext: true });
    if (!stored) {
      showToast("El navegador no tiene espacio para pasar tus datos a la cuenta. Siguen guardados sin cuenta.");
      return;
    }
    ["SESSIONS", "PREFS"].forEach((name) => {
      try { window.localStorage.removeItem(STORAGE_KEYS[name]); } catch {}
    });
  }

  // Un cronómetro en marcha sin cuenta sigue corriendo al entrar.
  function adoptGuestTimer() {
    if (readSpace("").timer.phase === "IDLE" || readSpace(owner()).timer.phase !== "IDLE") return;
    const raw = loadJson(STORAGE_KEYS.TIMER, null);
    if (raw && saveJson(spaceKey("TIMER", owner()), raw)) {
      try { window.localStorage.removeItem(STORAGE_KEYS.TIMER); } catch {}
    }
  }

  function startSession(session, isNew) {
    resetCloud();
    account = session;
    const remembered = saveJson(ACCOUNT_KEY, account);
    adoptGuestTimer();
    const guest = readSpace("");
    const hasGuestData = hasUserData(guest);
    if (isNew && hasGuestData) adoptGuestData();
    loadSpace();
    closeAllModals();
    const name = account.nombre || account.usuario;
    if (!remembered) showToast(`Hola, ${name}. Este navegador no puede recordar tu sesión.`);
    else showToast(isNew ? `Cuenta creada. Hola, ${name}.` : `Hola, ${name}.`);

    if (isNew || !hasGuestData) {
      runSync();
      return;
    }
    const total = guest.sessions.length;
    openChoice(
      "Hay datos sin cuenta en este navegador",
      `${total ? `Encontramos ${total} ${total === 1 ? "sesión" : "sesiones"}` : "Encontramos etiquetas o ajustes"} de cuando usabas Flowmodoro sin iniciar sesión. ¿Los añadimos a tu cuenta?`,
      [
        { label: "Añadir a mi cuenta", action: () => { adoptGuestData(); loadSpace(); runSync(); } },
        { label: "Dejarlos aparte", action: runSync },
      ],
      runSync
    );
  }

  function openAuth(mode, notice = "") {
    authMode = mode;
    const isRegister = mode === "registro";
    document.getElementById("modal-auth-title").textContent = isRegister ? "Crear cuenta" : "Iniciar sesión";
    document.getElementById("auth-notice").textContent = notice;
    document.getElementById("auth-notice").hidden = !notice;
    document.getElementById("auth-register-fields").hidden = !isRegister;
    document.getElementById("auth-warning").hidden = !isRegister;
    document.getElementById("auth-user-hint").hidden = !isRegister;
    document.getElementById("auth-clave-hint").hidden = !isRegister;
    document.getElementById("auth-submit").textContent = isRegister ? "Crear cuenta" : "Iniciar sesión";
    document.getElementById("auth-switch-text").textContent = isRegister ? "¿Ya tienes cuenta?" : "¿Aún no tienes cuenta?";
    document.getElementById("auth-switch").textContent = isRegister ? "Iniciar sesión" : "Crear cuenta";
    const password = document.getElementById("auth-clave");
    password.value = "";
    password.autocomplete = isRegister ? "new-password" : "current-password";
    setPasswordVisible(false);
    const user = document.getElementById("auth-usuario");
    if (!isRegister && account && !user.value) user.value = account.usuario;
    setAuthErrors({});
    openModal("modal-auth");
    (user.value ? password : user).focus();
  }

  function setPasswordVisible(visible) {
    document.getElementById("auth-clave").type = visible ? "text" : "password";
    const btn = document.getElementById("auth-toggle-clave");
    btn.textContent = visible ? "Ocultar" : "Mostrar";
    btn.setAttribute("aria-label", visible ? "Ocultar contraseña" : "Mostrar contraseña");
  }

  function setAuthErrors(errors) {
    ["usuario", "clave", "nombre"].forEach((field) => {
      document.getElementById(`auth-${field}-error`).textContent = errors[field] || "";
      document.getElementById(`auth-${field}`).setAttribute("aria-invalid", String(Boolean(errors[field])));
    });
    document.getElementById("auth-error").textContent = errors.form || "";
    const first = ["usuario", "clave", "nombre"].find((field) => errors[field]);
    if (first) document.getElementById(`auth-${first}`).focus();
  }

  async function submitAuth() {
    const submit = document.getElementById("auth-submit");
    if (submit.disabled) return;
    const isRegister = authMode === "registro";
    const user = document.getElementById("auth-usuario").value.trim();
    const password = document.getElementById("auth-clave").value;
    const name = document.getElementById("auth-nombre").value.trim();
    const errors = isRegister
      ? { usuario: validateUser(user), clave: validatePassword(password), nombre: validateName(name) }
      : { usuario: user ? "" : "Escribe tu usuario.", clave: password ? "" : "Escribe tu contraseña." };
    setAuthErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    const label = submit.textContent;
    submit.disabled = true;
    submit.textContent = "Conectando…";
    try {
      const session = isRegister ? await api.register(user, password, name) : await api.login(user, password);
      document.getElementById("auth-form").reset();
      startSession(session, isRegister);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (isRegister && error.status === 409) setAuthErrors({ usuario: error.message });
      else setAuthErrors({ form: error.message });
    } finally {
      submit.disabled = false;
      if (submit.textContent === "Conectando…") submit.textContent = label;
    }
  }

  async function logout() {
    const token = account?.token;
    // Último intento de subir los cambios; si falla, quedan en el espacio de la cuenta.
    if (token && cloud.busy) await cloud.running;
    if (token && sync.dirty) await runSync();
    const pending = sync.dirty;
    if (!account) return;
    closeSession();
    showToast(pending
      ? "Sesión cerrada. Hay cambios sin subir: se enviarán cuando vuelvas a entrar en este navegador."
      : "Sesión cerrada.");
    if (token) {
      try { await api.logout(token); } catch { /* el token ya se olvidó aquí */ }
    }
  }

  function syncStatusText() {
    if (!account.token) return "Tu sesión caducó. Los cambios se guardan solo en este navegador.";
    if (cloud.conflict) return "Hay cambios en otro dispositivo. Elige qué conservar.";
    if (cloud.error) return cloud.error;
    if (cloud.busy) return "Guardando en tu cuenta…";
    return sync.dirty || sync.version === null ? "Hay cambios por subir." : "Todo está guardado en tu cuenta.";
  }

  function renderAccount() {
    const name = account ? account.nombre || account.usuario : "";
    setText("account-label", account && account.token ? name : "Entrar");
    document.getElementById("open-account-btn").setAttribute("aria-label",
      account && account.token ? `Cuenta de ${name}` : "Entrar en tu cuenta");
    if (!account) return;
    setText("account-name", name);
    setText("account-user", `Usuario: ${account.usuario}`);
    setText("account-status", syncStatusText());
    setText("account-main-btn", !account.token ? "Iniciar sesión" : cloud.conflict ? "Elegir qué conservar" : "Guardar ahora");
  }

  async function checkSession() {
    if (!account || !account.token) return;
    const expiry = typeof account.expira === "string" ? Date.parse(account.expira) : NaN;
    if (expiry <= Date.now()) {
      expireSession();
      return;
    }
    const { epoch } = cloud;
    try {
      const me = await api.me(account.token);
      if (epoch !== cloud.epoch) return;
      const user = me?.usuario && typeof me.usuario === "object" ? me.usuario : me;
      if (user?.nombre) {
        account.nombre = String(user.nombre);
        saveJson(ACCOUNT_KEY, account);
        renderAccount();
      }
    } catch (error) {
      if (epoch !== cloud.epoch) return;
      if (error.status === 401) {
        expireSession();
        return;
      }
      // Sin conexión o servidor caído: la sesión se conserva y se reintenta.
    }
    runSync();
  }

  function bindAccountEvents() {
    document.getElementById("open-account-btn").addEventListener("click", () => {
      if (!account) openAuth("login");
      else {
        renderAccount();
        openModal("modal-account");
      }
    });
    document.getElementById("auth-form").addEventListener("submit", (e) => {
      e.preventDefault();
      submitAuth();
    });
    document.getElementById("auth-switch").addEventListener("click", () =>
      openAuth(authMode === "registro" ? "login" : "registro"));
    document.getElementById("auth-toggle-clave").addEventListener("click", () =>
      setPasswordVisible(document.getElementById("auth-clave").type === "password"));
    document.getElementById("account-main-btn").addEventListener("click", () => {
      if (!account) return;
      if (!account.token) openAuth("login");
      else if (cloud.conflict) askConflict();
      else {
        cloud.blocked = false;
        runSync();
      }
    });
    document.getElementById("logout-btn").addEventListener("click", () => {
      closeAllModals();
      if (timer.phase === "IDLE") logout();
      else {
        openConfirm("Cerrar sesión", "Tienes un bloque en curso. Quedará guardado en tu cuenta en este navegador y lo verás al volver a entrar.", "Cerrar sesión", logout);
      }
    });
    window.addEventListener("online", () => scheduleSync(500));
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleSync(500);
    });
  }

  /* =========================================================
   * 20. INICIALIZACIÓN
   * ========================================================= */
  bindEvents();
  bindAccountEvents();
  renderTimerView();
  renderMethodView();
  ensureCanvasLoop();
  renderAccount();
  checkSession();

  // Ticker de refresco visual (el tiempo REAL siempre sale de Date.now())
  window.setInterval(() => {
    if (timer.phase === "FLOWING" || timer.phase === "PAUSED" || timer.phase === "BREAK") {
      renderTimerTickOnly();
    }
    showPendingPrompt();
  }, 250);
})();
