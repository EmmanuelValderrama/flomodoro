(() => {
  "use strict";

  /* =========================================================
   * 1. CONSTANTES Y REGLAS EXACTAS DEL REPOSITORIO ANDROID
   * ========================================================= */
  const STORAGE_KEYS = {
    SESSIONS: "flowmodoro_sessions_v1",
    PREFS: "flowmodoro_prefs_v1",
    TIMER: "flowmodoro_active_timer_v1",
  };

  const FLOW_CONSTANTS = {
    DEFAULT_BREAK_RATIO_DIVISOR: 5,
    MIN_BREAK_RATIO_DIVISOR: 3,
    MAX_BREAK_RATIO_DIVISOR: 8,
    MIN_BREAK_SECONDS: 30,
    LONG_BREAK_SECONDS: 1200, // 20 min
    LONG_BREAK_SUGGESTION_STREAK_SECONDS: 5400, // 90 min
    STREAK_RESET_BREAK_SECONDS: 900, // 15 min
    BREAK_EXTENSION_SECONDS: 120, // +2 min
    STAGE_WARM_UP_START_SECONDS: 600, // 10 min
    STAGE_FLOW_START_SECONDS: 1200, // 20 min
    STAGE_DEEP_FLOW_START_SECONDS: 2400, // 40 min
    DAY_MILLIS: 86400000,
    RING_CIRCUMFERENCE: 2 * Math.PI * 142,
  };

  const CATEGORIES = {
    STUDY: {
      raw: "STUDY",
      label: "Estudio",
      defaultTags: ["General", "Lectura", "Práctica", "Repaso", "Idiomas", "Examen"],
    },
    WORK: {
      raw: "WORK",
      label: "Trabajo",
      defaultTags: ["General", "Código", "Diseño", "Redacción", "Análisis", "Planificación"],
    },
  };

  const DEFAULT_LOCATIONS = ["Casa", "Biblioteca", "Cafetería", "Oficina", "Universidad"];
  const MAX_LOCATION_LENGTH = 40;
  const MAX_TAG_LENGTH = 24;

  const STAGES = [
    { id: "STRUGGLE", stepNumber: 1, title: "Arranque", shortLabel: "Arranque", startSeconds: 0, endSeconds: 600, range: "0–10m" },
    { id: "WARM_UP", stepNumber: 2, title: "Calentamiento", shortLabel: "Calentamiento", startSeconds: 600, endSeconds: 1200, range: "10–20m" },
    { id: "FLOW", stepNumber: 3, title: "Flujo", shortLabel: "Flujo", startSeconds: 1200, endSeconds: 2400, range: "20–40m" },
    { id: "DEEP_FLOW", stepNumber: 4, title: "Flujo Profundo", shortLabel: "Profundo", startSeconds: 2400, endSeconds: null, range: "40m+" },
  ];

  const ANIMATIONS = [
    { id: "AUTO", title: "Automático", subtitle: "Según categoría, etiqueta o descanso" },
    { id: "ORBITAL", title: "Órbita Astral", subtitle: "Estudio · Ciencias" },
    { id: "BREATHING_AURORA", title: "Aura Respirar", subtitle: "Calma · Descanso" },
    { id: "LIQUID_WAVES", title: "Marea de Luz", subtitle: "Lectura · Redacción" },
    { id: "STAR_RAIN", title: "Lluvia Estelar", subtitle: "Repaso · Noche" },
    { id: "RADAR_SWEEP", title: "Radar de Flujo", subtitle: "Trabajo · Análisis" },
    { id: "SACRED_LOTUS", title: "Mandala Lotus", subtitle: "Diseño · Creatividad" },
    { id: "EQUALIZER_PULSE", title: "Pulso Rítmico", subtitle: "Código · Ingeniería" },
    { id: "FIREFLIES", title: "Luciérnagas", subtitle: "Idiomas · Memoria" },
    { id: "DNA_HELIX", title: "Hélice Dual", subtitle: "Práctica · Lógica" },
    { id: "PENDULUM_ARC", title: "Reloj Cósmico", subtitle: "Examen · Enfoque" },
  ];

  const DONUT_COLORS = ["#2DD4BF", "#FBBF77", "#5EEAD4", "#F87171", "#94B3B8", "#1C4B56"];

  /* =========================================================
   * 2. UTILIDADES SEGURAS Y FORMATEO
   * ========================================================= */
  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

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

  function startOfDayMillis(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function formatTimer(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const seconds = safe % 60;
    const mm = String(minutes).padStart(2, "0");
    const ss = String(seconds).padStart(2, "0");
    return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatDurationHuman(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const totalMinutes = Math.floor(safe / 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (safe < 60) return `${safe}s`;
    if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h`;
    return `${minutes}m`;
  }

  function formatDateTimeShort(ms) {
    const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const d = new Date(ms);
    const day = String(d.getDate()).padStart(2, "0");
    const mon = months[d.getMonth()];
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${day} ${mon} · ${hh}:${mm}`;
  }

  function getCategory(raw) {
    return raw === "WORK" ? CATEGORIES.WORK : CATEGORIES.STUDY;
  }

  function resolveAnimation(selectedId, isBreak, categoryRaw, subTag) {
    const found = ANIMATIONS.find((a) => a.id !== "AUTO" && a.id === selectedId);
    if (found) return found;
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
   * 3. LÓGICA FLOWMODORO (FlowCalculator + FlowInsightsCalculator)
   * ========================================================= */
  function computeFlowStage(elapsedSeconds) {
    const safe = Math.max(0, elapsedSeconds);
    const w = FLOW_CONSTANTS.STAGE_WARM_UP_START_SECONDS;
    const f = FLOW_CONSTANTS.STAGE_FLOW_START_SECONDS;
    const d = FLOW_CONSTANTS.STAGE_DEEP_FLOW_START_SECONDS;

    let stageIndex = 0;
    if (safe >= d) stageIndex = 3;
    else if (safe >= f) stageIndex = 2;
    else if (safe >= w) stageIndex = 1;

    const currentStage = STAGES[stageIndex];
    const nextStage = stageIndex < 3 ? STAGES[stageIndex + 1] : null;

    let stageProgress = 1;
    if (stageIndex === 0) stageProgress = safe / w;
    else if (stageIndex === 1) stageProgress = (safe - w) / (f - w);
    else if (stageIndex === 2) stageProgress = (safe - f) / (d - f);
    stageProgress = clamp(stageProgress, 0, 1);

    let timelineProgress = 1;
    if (safe <= w) timelineProgress = (safe / w) * (1 / 3);
    else if (safe <= f) timelineProgress = (1 / 3) + ((safe - w) / (f - w)) * (1 / 3);
    else if (safe <= d) timelineProgress = (2 / 3) + ((safe - f) / (d - f)) * (1 / 3);
    timelineProgress = clamp(timelineProgress, 0, 1);

    const secondsToNextStage = currentStage.endSeconds !== null ? Math.max(0, currentStage.endSeconds - safe) : 0;

    return {
      currentStage,
      stageProgress,
      stagePercent: clamp(Math.floor(stageProgress * 100), 0, 100),
      timelineProgress,
      nextStage,
      secondsToNextStage,
    };
  }

  function calculateEarnedBreakSeconds(focusSeconds, divisor) {
    if (focusSeconds <= 0) return 0;
    const safeDivisor = clamp(Number(divisor) || FLOW_CONSTANTS.DEFAULT_BREAK_RATIO_DIVISOR, FLOW_CONSTANTS.MIN_BREAK_RATIO_DIVISOR, FLOW_CONSTANTS.MAX_BREAK_RATIO_DIVISOR);
    return Math.max(FLOW_CONSTANTS.MIN_BREAK_SECONDS, Math.round(focusSeconds / safeDivisor));
  }

  function computeLocationInsights(sessions) {
    const withLoc = sessions.filter((s) => (s.location || "").trim().length > 0);
    if (!withLoc.length) return [];

    const groups = new Map();
    for (const s of withLoc) {
      const key = s.location.trim().toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }

    const result = [];
    for (const group of groups.values()) {
      const nameCounts = new Map();
      for (const s of group) {
        const clean = s.location.trim();
        nameCounts.set(clean, (nameCounts.get(clean) || 0) + 1);
      }
      let displayLocation = group[0].location.trim();
      let maxCount = -1;
      for (const [name, cnt] of nameCounts.entries()) {
        if (cnt > maxCount) {
          maxCount = cnt;
          displayLocation = name;
        }
      }

      const totalSeconds = group.reduce((acc, s) => acc + s.focusSeconds, 0);
      const totalMinutes = Math.floor(totalSeconds / 60);
      const avgMinutes = Math.floor((totalSeconds / group.length) / 60);
      const avgQuality = group.reduce((acc, s) => acc + s.focusQuality, 0) / group.length;
      const totalDistractions = group.reduce((acc, s) => acc + s.distractionCount, 0);
      const distractionsPerHour = totalSeconds >= 60 ? totalDistractions / (totalSeconds / 3600) : 0;
      const flow20PlusCount = group.filter((s) => {
        const st = computeFlowStage(s.focusSeconds).currentStage.id;
        return st === "FLOW" || st === "DEEP_FLOW";
      }).length;
      const flow20PlusPercent = Math.round((flow20PlusCount * 100) / group.length);

      // Exact composite score from FlowInsightsCalculator.kt
      const qualityComponent = clamp(avgQuality / 5, 0, 1) * 45;
      const durationComponent = clamp(avgMinutes / 45, 0, 1) * 30;
      const flowComponent = (flow20PlusPercent / 100) * 15;
      const cleanComponent = (1 - clamp(distractionsPerHour / 4, 0, 1)) * 10;
      const productivityScore = clamp(Math.round(qualityComponent + durationComponent + flowComponent + cleanComponent), 1, 100);

      result.push({
        location: displayLocation,
        sessionCount: group.length,
        totalMinutes,
        avgFocusMinutes: avgMinutes,
        avgQuality,
        distractionsPerHour,
        flow20PlusPercent,
        productivityScore,
      });
    }

    return result.sort((a, b) =>
      b.productivityScore - a.productivityScore ||
      b.totalMinutes - a.totalMinutes ||
      b.sessionCount - a.sessionCount
    );
  }

  function buildHourlyRhythm(sessions) {
    const defs = [
      { label: "Madrug.", range: "0–6h", start: 0, end: 5 },
      { label: "Mañana", range: "6–10h", start: 6, end: 9 },
      { label: "Mediodía", range: "10–14h", start: 10, end: 13 },
      { label: "Tarde", range: "14–18h", start: 14, end: 17 },
      { label: "Noche", range: "18–22h", start: 18, end: 21 },
      { label: "Trasn.", range: "22–24h", start: 22, end: 23 },
    ];
    return defs.map((def) => {
      const group = sessions.filter((s) => {
        const h = new Date(s.startedAtMillis).getHours();
        return h >= def.start && h <= def.end;
      });
      const totalMinutes = Math.floor(group.reduce((acc, s) => acc + s.focusSeconds, 0) / 60);
      const avgQuality = group.length ? group.reduce((acc, s) => acc + s.focusQuality, 0) / group.length : 0;
      return {
        label: def.label,
        rangeLabel: def.range,
        totalMinutes,
        avgQuality,
        sessionCount: group.length,
      };
    });
  }

  function buildSessionTrend(sessions, limit = 14) {
    if (!sessions.length) return [];
    return [...sessions]
      .sort((a, b) => a.endedAtMillis - b.endedAtMillis)
      .slice(-limit)
      .map((s, idx) => ({
        indexLabel: `#${idx + 1}`,
        taskTitle: s.taskTitle || `${getCategory(s.category).label} · ${s.subTag}`,
        location: (s.location || "").trim() || "Sin lugar",
        focusMinutes: Math.max(1, Math.floor(s.focusSeconds / 60)),
        focusQuality: clamp(s.focusQuality, 1, 5),
        stage: computeFlowStage(s.focusSeconds).currentStage,
      }));
  }

  function buildShareSlices(sessions, keySelector, maxSlices = 5) {
    if (!sessions.length) return [];
    const totalSecs = Math.max(1, sessions.reduce((acc, s) => acc + s.focusSeconds, 0));
    const map = new Map();
    for (const s of sessions) {
      const key = (keySelector(s) || "").trim() || "Sin especificar";
      const prev = map.get(key) || { label: key, secs: 0, count: 0 };
      prev.secs += s.focusSeconds;
      prev.count += 1;
      map.set(key, prev);
    }
    const sorted = [...map.values()].sort((a, b) => b.secs - a.secs);
    const top = sorted.slice(0, maxSlices);
    const rest = sorted.slice(maxSlices);
    if (rest.length) {
      top.push({
        label: "Otros",
        secs: rest.reduce((acc, r) => acc + r.secs, 0),
        count: rest.reduce((acc, r) => acc + r.count, 0),
      });
    }
    return top.map((item) => ({
      label: item.label,
      totalMinutes: Math.floor(item.secs / 60),
      percent: Math.round((item.secs / totalSecs) * 100),
      sessionCount: item.count,
    }));
  }

  function computeStreakDays(sessions, nowMillis) {
    if (!sessions.length) return 0;
    const activeDays = new Set(sessions.map((s) => startOfDayMillis(s.endedAtMillis)));
    const todayStart = startOfDayMillis(nowMillis);
    let cursor = todayStart;
    if (!activeDays.has(todayStart)) {
      const yesterdayStart = startOfDayMillis(nowMillis - FLOW_CONSTANTS.DAY_MILLIS);
      if (!activeDays.has(yesterdayStart)) return 0;
      cursor = yesterdayStart;
    }
    let streak = 0;
    while (activeDays.has(cursor)) {
      streak++;
      cursor = startOfDayMillis(cursor - FLOW_CONSTANTS.DAY_MILLIS);
    }
    return streak;
  }

  function computeLongestStreakDays(sessions) {
    if (!sessions.length) return 0;
    const sortedDays = [...new Set(sessions.map((s) => startOfDayMillis(s.endedAtMillis)))].sort((a, b) => a - b);
    let best = 1;
    let current = 1;
    for (let i = 1; i < sortedDays.length; i++) {
      const expectedNext = startOfDayMillis(sortedDays[i - 1] + FLOW_CONSTANTS.DAY_MILLIS + 3600000);
      if (sortedDays[i] === expectedNext) {
        current++;
        if (current > best) best = current;
      } else {
        current = 1;
      }
    }
    return best;
  }

  function computeStats(allSessions, period, dailyGoalMinutes, breakRatioDivisor) {
    const nowMillis = Date.now();
    const startOfToday = startOfDayMillis(nowMillis);
    const todayFocusSeconds = allSessions
      .filter((s) => s.endedAtMillis >= startOfToday)
      .reduce((acc, s) => acc + s.focusSeconds, 0);

    let periodStart = -Infinity;
    if (period === "TODAY") periodStart = startOfToday;
    else if (period === "WEEK") periodStart = startOfDayMillis(nowMillis - 6 * FLOW_CONSTANTS.DAY_MILLIS);
    else if (period === "MONTH") periodStart = startOfDayMillis(nowMillis - 29 * FLOW_CONSTANTS.DAY_MILLIS);

    const filtered = allSessions.filter((s) => s.endedAtMillis >= periodStart);
    const totalFocusSeconds = filtered.reduce((acc, s) => acc + s.focusSeconds, 0);
    const totalBreakSeconds = filtered.reduce((acc, s) => acc + s.actualBreakSeconds, 0);
    const totalEarnedBreakSeconds = filtered.reduce((acc, s) => acc + s.earnedBreakSeconds, 0);
    const breakAdherencePercent = totalEarnedBreakSeconds > 0
      ? clamp(Math.floor((totalBreakSeconds / totalEarnedBreakSeconds) * 100), 0, 999)
      : 0;

    const studyList = filtered.filter((s) => s.category === "STUDY");
    const workList = filtered.filter((s) => s.category === "WORK");
    const avgSessionFocusSeconds = filtered.length ? Math.floor(totalFocusSeconds / filtered.length) : 0;
    const longestSessionSeconds = filtered.reduce((max, s) => Math.max(max, s.focusSeconds), 0);
    const avgFocusQuality = filtered.length
      ? filtered.reduce((acc, s) => acc + s.focusQuality, 0) / filtered.length
      : 0;
    const totalDistractions = filtered.reduce((acc, s) => acc + s.distractionCount, 0);
    const distractionsPerHour = totalFocusSeconds >= 60
      ? totalDistractions / (totalFocusSeconds / 3600)
      : 0;
    const cleanSessionsCount = filtered.filter((s) => s.distractionCount === 0).length;
    const cleanSessionsPercent = filtered.length ? Math.floor((cleanSessionsCount * 100) / filtered.length) : 0;

    // Top distraction tag
    const tagDistMap = new Map();
    for (const s of filtered) {
      if (s.distractionCount > 0) {
        const key = `${getCategory(s.category).label} · ${s.subTag}`;
        tagDistMap.set(key, (tagDistMap.get(key) || 0) + s.distractionCount);
      }
    }
    let topDistractionTag = null;
    let topTagVal = 0;
    for (const [k, v] of tagDistMap.entries()) {
      if (v > topTagVal) {
        topTagVal = v;
        topDistractionTag = `${k} (${v})`;
      }
    }

    // Top distraction slot
    const slotNameOf = (ms) => {
      const h = new Date(ms).getHours();
      if (h >= 5 && h <= 11) return "Mañana";
      if (h >= 12 && h <= 18) return "Tarde";
      return "Noche";
    };
    const slotDistMap = new Map();
    for (const s of filtered) {
      if (s.distractionCount > 0) {
        const name = slotNameOf(s.startedAtMillis);
        slotDistMap.set(name, (slotDistMap.get(name) || 0) + s.distractionCount);
      }
    }
    let topDistractionTimeSlot = null;
    let topSlotVal = 0;
    for (const [k, v] of slotDistMap.entries()) {
      if (v > topSlotVal) {
        topSlotVal = v;
        topDistractionTimeSlot = `${k} (${v})`;
      }
    }

    // Stage distribution
    const totalDen = Math.max(1, filtered.length);
    const stageDistribution = STAGES.map((stage) => {
      const count = filtered.filter((s) => computeFlowStage(s.focusSeconds).currentStage.id === stage.id).length;
      return {
        stage,
        sessionCount: count,
        percent: filtered.length ? Math.floor((count * 100) / totalDen) : 0,
      };
    });
    const struggleCount = stageDistribution[0].sessionCount;
    const flowCount = stageDistribution[2].sessionCount;
    const deepCount = stageDistribution[3].sessionCount;

    // Fatigue buckets
    const bucketDefs = [
      { label: "< 15m", test: (sec) => sec < 900 },
      { label: "15–30m", test: (sec) => sec >= 900 && sec < 1800 },
      { label: "30–50m", test: (sec) => sec >= 1800 && sec < 3000 },
      { label: "50m+", test: (sec) => sec >= 3000 },
    ];
    const fatigueBuckets = bucketDefs.map((b) => {
      const group = filtered.filter((s) => b.test(s.focusSeconds));
      return {
        label: b.label,
        sessionCount: group.length,
        avgQuality: group.length ? group.reduce((acc, s) => acc + s.focusQuality, 0) / group.length : 0,
        totalFocusMinutes: Math.floor(group.reduce((acc, s) => acc + s.focusSeconds, 0) / 60),
      };
    });
    const populatedBuckets = fatigueBuckets.map((b, index) => ({ ...b, index })).filter((b) => b.sessionCount > 0);
    let optimalDurationLabel = null;
    let fatigueDropoffHint = null;
    if (populatedBuckets.length) {
      const opt = [...populatedBuckets].sort((a, b) => b.avgQuality - a.avgQuality || b.sessionCount - a.sessionCount)[0];
      optimalDurationLabel = `${opt.label} (${opt.avgQuality.toFixed(1)}★)`;
      if (populatedBuckets.length >= 2) {
        const peak = [...populatedBuckets].sort((a, b) => b.avgQuality - a.avgQuality || b.index - a.index)[0];
        const drop = populatedBuckets.find((b) => b.index > peak.index && (peak.avgQuality - b.avgQuality) >= 0.4);
        fatigueDropoffHint = drop
          ? `Tu concentración suele caer en ${drop.label}; conviene pausar tras ${peak.label}.`
          : "Mantienes buena calidad de enfoque incluso en bloques largos.";
      }
    }

    // Heatmap 30d
    const safeGoal = clamp(Number(dailyGoalMinutes) || 120, 30, 600);
    const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const heatmapDays = [];
    for (let offset = 29; offset >= 0; offset--) {
      const ds = startOfDayMillis(nowMillis - offset * FLOW_CONSTANTS.DAY_MILLIS);
      const next = ds + FLOW_CONSTANTS.DAY_MILLIS;
      const d = new Date(ds);
      const mins = Math.floor(
        allSessions
          .filter((s) => s.endedAtMillis >= ds && s.endedAtMillis < next)
          .reduce((acc, s) => acc + s.focusSeconds, 0) / 60
      );
      heatmapDays.push({
        dateLabel: `${d.getDate()} ${months[d.getMonth()]}`,
        dayNumber: d.getDate(),
        focusMinutes: mins,
        goalMet: mins >= safeGoal,
      });
    }
    const activeDaysLast30 = heatmapDays.filter((h) => h.focusMinutes > 0).length;
    const goalMetDaysLast30 = heatmapDays.filter((h) => h.goalMet).length;
    const goalCompletionPercentLast30 = Math.floor((goalMetDaysLast30 * 100) / 30);

    // Weekly series (7d)
    const dayLabels = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    const dailySeries = [];
    for (let offset = 6; offset >= 0; offset--) {
      const ds = startOfDayMillis(nowMillis - offset * FLOW_CONSTANTS.DAY_MILLIS);
      const next = ds + FLOW_CONSTANTS.DAY_MILLIS;
      const daySessions = allSessions.filter((s) => s.endedAtMillis >= ds && s.endedAtMillis < next);
      const studyMinutes = Math.floor(daySessions.filter((s) => s.category === "STUDY").reduce((a, s) => a + s.focusSeconds, 0) / 60);
      const workMinutes = Math.floor(daySessions.filter((s) => s.category === "WORK").reduce((a, s) => a + s.focusSeconds, 0) / 60);
      dailySeries.push({
        dayLabel: dayLabels[new Date(ds).getDay()],
        studyMinutes,
        workMinutes,
        totalMinutes: studyMinutes + workMinutes,
        sessionCount: daySessions.length,
      });
    }

    // Time slots
    const slotDefs = [
      { key: "Mañana", range: "05:00 – 12:00", match: (h) => h >= 5 && h <= 11 },
      { key: "Tarde", range: "12:00 – 19:00", match: (h) => h >= 12 && h <= 18 },
      { key: "Noche", range: "19:00 – 05:00", match: (h) => h < 5 || h > 18 },
    ];
    const timeOfDayInsights = slotDefs.map((sd) => {
      const grp = filtered.filter((s) => sd.match(new Date(s.startedAtMillis).getHours()));
      const total = grp.reduce((a, s) => a + s.focusSeconds, 0);
      const avg = grp.length ? total / grp.length : 0;
      return {
        slotName: sd.key,
        hoursRange: sd.range,
        avgFocusMinutes: Math.floor(avg / 60),
        totalFocusMinutes: Math.floor(total / 60),
        sessionCount: grp.length,
      };
    });

    // Top tags (top 5)
    const tagMap = new Map();
    for (const s of filtered) {
      const key = `${s.category}::${s.subTag}`;
      const prev = tagMap.get(key) || { category: s.category, tag: s.subTag, secs: 0, count: 0 };
      prev.secs += s.focusSeconds;
      prev.count += 1;
      tagMap.set(key, prev);
    }
    const topTags = [...tagMap.values()]
      .sort((a, b) => b.secs - a.secs)
      .slice(0, 5)
      .map((t) => ({
        tag: t.tag,
        category: t.category,
        totalMinutes: Math.floor(t.secs / 60),
        sessionCount: t.count,
        avgFocusMinutes: Math.floor((t.secs / t.count) / 60),
      }));

    const locationInsights = computeLocationInsights(filtered);
    const bestLocationLabel = locationInsights.length
      ? `${locationInsights[0].location} (${locationInsights[0].productivityScore} pts · ★ ${locationInsights[0].avgQuality.toFixed(1)})`
      : null;

    return {
      totalFocusSeconds,
      totalBreakSeconds,
      totalEarnedBreakSeconds,
      breakAdherencePercent,
      breakRatioDivisor,
      studyFocusSeconds: studyList.reduce((a, s) => a + s.focusSeconds, 0),
      workFocusSeconds: workList.reduce((a, s) => a + s.focusSeconds, 0),
      sessionCount: filtered.length,
      studySessionCount: studyList.length,
      workSessionCount: workList.length,
      avgSessionFocusSeconds,
      longestSessionSeconds,
      avgFocusQuality,
      totalDistractions,
      distractionsPerHour,
      cleanSessionsPercent,
      topDistractionTag,
      topDistractionTimeSlot,
      todayFocusSeconds,
      dailyGoalMinutes: safeGoal,
      currentStreakDays: computeStreakDays(allSessions, nowMillis),
      longestStreakDays: computeLongestStreakDays(allSessions),
      flow20PlusRatePercent: filtered.length ? Math.floor(((flowCount + deepCount) * 100) / filtered.length) : 0,
      deepFlowRatePercent: filtered.length ? Math.floor((deepCount * 100) / filtered.length) : 0,
      struggleRatePercent: filtered.length ? Math.floor((struggleCount * 100) / filtered.length) : 0,
      stageDistribution,
      fatigueBuckets,
      optimalDurationLabel,
      fatigueDropoffHint,
      heatmapDays,
      activeDaysLast30,
      goalMetDaysLast30,
      goalCompletionPercentLast30,
      dailySeries,
      timeOfDayInsights,
      topTags,
      locationInsights,
      bestLocationLabel,
      hourlyRhythm: buildHourlyRhythm(filtered),
      sessionTrend: buildSessionTrend(filtered),
      locationShareSlices: buildShareSlices(filtered.filter((s) => (s.location || "").trim()), (s) => s.location),
      tagShareSlices: buildShareSlices(filtered, (s) => s.subTag),
    };
  }

  /* =========================================================
   * 4. ALMACENAMIENTO LOCAL (100% localStorage)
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
    } catch {
      // Silencioso si el navegador bloquea storage o está lleno
    }
  }

  function loadSessions() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.SESSIONS);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  /* =========================================================
   * 5. ESTADO DE LA APLICACIÓN
   * ========================================================= */
  let prefs = { ...defaultPrefs(), ...loadJson(STORAGE_KEYS.PREFS, {}) };
  prefs.breakRatioDivisor = clamp(Number(prefs.breakRatioDivisor) || 5, 3, 8);
  prefs.dailyGoalMinutes = clamp(Number(prefs.dailyGoalMinutes) || 120, 30, 600);
  if (!Array.isArray(prefs.customTags)) prefs.customTags = [];
  if (!Array.isArray(prefs.dismissedTags)) prefs.dismissedTags = [];
  if (!Array.isArray(prefs.savedLocations)) prefs.savedLocations = [];
  if (!Array.isArray(prefs.dismissedLocations)) prefs.dismissedLocations = [];

  let sessions = loadSessions();
  let timer = { ...defaultTimerState(), ...loadJson(STORAGE_KEYS.TIMER, {}) };
  if (!Array.isArray(timer.distractionNotes)) timer.distractionNotes = [];

  // Sincronizar categoría / divisor iniciales si está en IDLE
  if (timer.phase === "IDLE") {
    timer.category = prefs.selectedCategory === "WORK" ? "WORK" : "STUDY";
    timer.subTag = prefs.selectedSubTag || "General";
    timer.breakRatioDivisor = prefs.breakRatioDivisor;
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
    lastFocusedElement: null,
    titleBlinkInterval: null,
    defaultTitle: document.title || "Método Flowmodoro",
  };

  function persistPrefs() {
    saveJson(STORAGE_KEYS.PREFS, prefs);
  }

  function persistSessions() {
    saveJson(STORAGE_KEYS.SESSIONS, sessions);
  }

  function persistTimer() {
    saveJson(STORAGE_KEYS.TIMER, timer);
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

  function openModal(modalId) {
    const backdrop = document.getElementById("modal-backdrop");
    backdrop.querySelectorAll(".modal-dialog").forEach((m) => {
      m.hidden = m.id !== modalId;
    });
    ui.lastFocusedElement = document.activeElement;
    backdrop.hidden = false;

    const modal = document.getElementById(modalId);
    const focusable = modal.querySelector("input, textarea, select, button");
    if (focusable) {
      window.setTimeout(() => focusable.focus(), 30);
    }
  }

  function closeAllModals() {
    const backdrop = document.getElementById("modal-backdrop");
    backdrop.hidden = true;
    backdrop.querySelectorAll(".modal-dialog").forEach((m) => {
      m.hidden = true;
    });
    ui.confirmCallback = null;
    if (ui.lastFocusedElement && typeof ui.lastFocusedElement.focus === "function") {
      ui.lastFocusedElement.focus();
      ui.lastFocusedElement = null;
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
   * 10. RENDERIZADO DE LAS 10 ANIMACIONES EN CANVAS
   * ========================================================= */
  const canvas = document.getElementById("flow-canvas");
  const ctx = canvas.getContext("2d");
  const ambientCanvas = document.getElementById("focus-ambient-canvas");
  const ambientCtx = ambientCanvas.getContext("2d");
  const FOCUS_RING_CIRCUMFERENCE = 2 * Math.PI * 184;
  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let animFrameId = null;

  function isFocusOverlayVisible() {
    return (timer.phase === "FLOWING" || timer.phase === "PAUSED") && !ui.focusOverlayMinimized;
  }

  function renderAnimationScene(targetCtx, width, height, cx, cy, r, timestamp, anim, isBreak, isRunning, isAmbient) {
    const t = prefersReducedMotion ? 0 : (timestamp / 1000) * (isRunning ? 1 : 0.25);
    const rgb1 = isBreak ? "251, 191, 119" : "45, 212, 191";
    const rgb2 = isBreak ? "45, 212, 191" : "94, 234, 212";
    const accent = isBreak ? "#FBBF77" : "#2DD4BF";
    const accent2 = isBreak ? "#2DD4BF" : "#5EEAD4";
    const scale = r / 132;

    targetCtx.save();
    if (!isAmbient) {
      targetCtx.beginPath();
      targetCtx.arc(cx, cy, r, 0, Math.PI * 2);
      targetCtx.clip();
    }

    const glow = targetCtx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
    glow.addColorStop(0, `rgba(${rgb1}, 0.16)`);
    glow.addColorStop(1, "rgba(3, 25, 30, 0)");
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
        for (let w = 0; w < 3; w++) {
          targetCtx.beginPath();
          const baseY = 38 + w * 18;
          targetCtx.moveTo(-160, 160);
          for (let x = -160; x <= 160; x += 6) {
            const y = baseY + Math.sin(x * 0.032 + t * (1.2 + w * 0.35) + w) * (10 + w * 2);
            targetCtx.lineTo(x, y);
          }
          targetCtx.lineTo(160, 160);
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
          targetCtx.strokeStyle = "rgba(148,179,184,0.18)";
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

  function drawFlowAnimation(timestamp) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const isBreak = timer.phase === "BREAK";
    const isRunning = timer.phase === "FLOWING" || isBreak;
    const anim = resolveAnimation(prefs.timerAnimation, isBreak, timer.category, timer.subTag);
    const showOverlay = isFocusOverlayVisible();

    if (showOverlay) {
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(320, window.innerHeight);
      if (ambientCanvas.width !== Math.floor(vw * dpr) || ambientCanvas.height !== Math.floor(vh * dpr)) {
        ambientCanvas.width = Math.floor(vw * dpr);
        ambientCanvas.height = Math.floor(vh * dpr);
      }
      ambientCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ambientCtx.clearRect(0, 0, vw, vh);
      const radius = Math.max(240, Math.min(vw, vh) * 0.46);
      renderAnimationScene(ambientCtx, vw, vh, vw / 2, vh * 0.48, radius, timestamp, anim, isBreak, isRunning, true);
    } else if (ui.activeTab === "timer" && timer.phase !== "REFLECTION") {
      const size = 320;
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      renderAnimationScene(ctx, size, size, size / 2, size / 2, 132, timestamp, anim, isBreak, isRunning, false);
    }

    const shouldLoop = (showOverlay || (ui.activeTab === "timer" && timer.phase !== "REFLECTION")) && !prefersReducedMotion;
    if (shouldLoop) {
      animFrameId = window.requestAnimationFrame(drawFlowAnimation);
    } else {
      animFrameId = null;
    }
  }

  function ensureCanvasLoop() {
    const needsDraw = isFocusOverlayVisible() || (ui.activeTab === "timer" && timer.phase !== "REFLECTION");
    if (needsDraw) {
      if (animFrameId === null) {
        animFrameId = window.requestAnimationFrame(drawFlowAnimation);
      }
    } else if (animFrameId !== null) {
      window.cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function renderActiveSessionSurface() {
    const overlay = document.getElementById("focus-overlay");
    const bar = document.getElementById("active-session-bar");
    const showOverlay = isFocusOverlayVisible();
    const isActivePhase = timer.phase === "FLOWING" || timer.phase === "PAUSED" || timer.phase === "BREAK";

    overlay.hidden = !showOverlay;
    overlay.classList.toggle("is-paused", timer.phase === "PAUSED");
    document.body.classList.toggle("has-focus-overlay", showOverlay);

    // Barra compacta visible en todas las pantallas cuando hay sesión activa minimizada (o en descanso desde otra pestaña)
    const showBar = isActivePhase && !showOverlay && (timer.phase !== "BREAK" || ui.activeTab !== "timer");
    bar.hidden = !showBar;

    if (showOverlay) {
      const catLabel = getCategory(timer.category).label;
      const anim = resolveAnimation(prefs.timerAnimation, false, timer.category, timer.subTag);
      document.getElementById("focus-phase-text").textContent = timer.phase === "PAUSED" ? "Pausado" : "En estado de flujo";
      document.getElementById("focus-task-title").textContent = (timer.taskTitle || "").trim() || "Sesión de concentración";
      document.getElementById("focus-meta-text").textContent = `${catLabel} · ${timer.subTag || "General"}`;
      document.getElementById("focus-animation-label").textContent =
        prefs.timerAnimation === "AUTO" ? `Auto · ${anim.title}` : anim.title;

      const isPaused = timer.phase === "PAUSED";
      document.getElementById("focus-pause-icon").hidden = isPaused;
      document.getElementById("focus-resume-icon").hidden = !isPaused;
      document.getElementById("focus-pause-caption").textContent = isPaused ? "Seguir" : "Pausa";
      document.getElementById("focus-pause-resume-btn").setAttribute("aria-label", isPaused ? "Reanudar flujo" : "Pausar flujo");
      document.getElementById("focus-distraction-caption").textContent =
        timer.distractionCount > 0 ? `Nota (${timer.distractionCount})` : "Anotar";
    }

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
    renderTimerView();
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
    const totalBreakSeconds = Math.max(0, (actualBreakSeconds || 0) + pausedSeconds);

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

    let totalRestSeconds = elapsedBreak + getElapsedPausedSeconds();
    if (timer.savedSessionId) {
      const idx = sessions.findIndex((s) => s.id === timer.savedSessionId);
      if (idx !== -1) {
        const pausedSecs = sessions[idx].pausedSeconds || 0;
        totalRestSeconds = Math.max(0, elapsedBreak + pausedSecs);
        sessions[idx].actualBreakSeconds = totalRestSeconds;
        persistSessions();
      }
    }

    const nextStreak = totalRestSeconds >= FLOW_CONSTANTS.STREAK_RESET_BREAK_SECONDS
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
    showToast("Descanso registrado. ¡Listo para el siguiente flujo!");
  }

  /* =========================================================
   * 12. RENDER: ENFOQUE Y REFLEXIÓN
   * ========================================================= */
  function renderTimerTickOnly() {
    if (timer.phase === "REFLECTION") return;

    const isBreak = timer.phase === "BREAK";
    const focusSecs = getElapsedFocusSeconds();
    const earnedSecs = calculateEarnedBreakSeconds(focusSecs, timer.breakRatioDivisor);
    const todayStart = startOfDayMillis(Date.now());
    const todaySavedSecs = sessions
      .filter((s) => s.endedAtMillis >= todayStart)
      .reduce((acc, s) => acc + s.focusSeconds, 0);
    const liveTodaySecs = todaySavedSecs + (timer.phase === "FLOWING" || timer.phase === "PAUSED" ? focusSecs : 0);

    const ringEl = document.getElementById("dial-ring-progress");
    const dialStage = document.getElementById("dial-stage");
    dialStage.classList.toggle("is-break", isBreak);

    if (isBreak) {
      const rem = getBreakRemainingSeconds();
      const total = Math.max(1, timer.breakTotalSeconds);
      const frac = clamp(1 - rem / total, 0, 1);
      document.getElementById("timer-display").textContent = formatTimer(rem);
      document.getElementById("dial-earned-label").textContent = `Total descanso: ${formatTimer(total)}`;
      ringEl.style.strokeDashoffset = String(FLOW_CONSTANTS.RING_CIRCUMFERENCE * (1 - frac));
      document.getElementById("stage-progress-fill").style.width = `${(frac * 100).toFixed(1)}%`;
      document.getElementById("stage-footer").textContent =
        `Hoy en flujo: ${formatDurationHuman(todaySavedSecs)} / ${prefs.dailyGoalMinutes}m`;

      if (rem === 0 && !timer.breakCompletedNotified) {
        timer.breakCompletedNotified = true;
        persistTimer();
        triggerBreakFinishedAlert(false);
      }

      if (ui.titleBlinkInterval === null) {
        document.title = `${formatTimer(rem)} · Descanso — Flowmodoro`;
      }
      document.getElementById("active-bar-time").textContent = formatTimer(rem);
      document.getElementById("active-bar-label").textContent = "Descanso proporcional";
      return;
    }

    const stageSnap = computeFlowStage(focusSecs);
    const formattedFocus = formatTimer(focusSecs);
    const pausedSecs = getElapsedPausedSeconds();
    const earnedLabelText = timer.phase === "PAUSED"
      ? `En pausa (descanso): ${formatTimer(pausedSecs)}`
      : (pausedSecs > 0
          ? `Descanso ganado: ${formatTimer(earnedSecs)} · Pausa: ${formatTimer(pausedSecs)}`
          : `Descanso ganado: ${formatTimer(earnedSecs)}`);

    document.getElementById("timer-display").textContent = formattedFocus;
    document.getElementById("dial-earned-label").textContent = earnedLabelText;

    ringEl.style.strokeDashoffset = String(FLOW_CONSTANTS.RING_CIRCUMFERENCE * (1 - stageSnap.timelineProgress));
    document.getElementById("stage-progress-fill").style.width = `${(stageSnap.timelineProgress * 100).toFixed(1)}%`;

    // Sync reloj grande y barra persistente
    document.getElementById("focus-timer-display").textContent = formattedFocus;
    document.getElementById("focus-stage-label").textContent = stageSnap.currentStage.title;
    document.getElementById("focus-earned-label").textContent = earnedLabelText;
    document.getElementById("focus-ring-progress").style.strokeDashoffset =
      String(FOCUS_RING_CIRCUMFERENCE * (1 - stageSnap.timelineProgress));
    document.getElementById("focus-stage-fill").style.width = `${(stageSnap.timelineProgress * 100).toFixed(1)}%`;
    document.getElementById("active-bar-time").textContent = formattedFocus;
    document.getElementById("active-bar-label").textContent =
      timer.phase === "PAUSED"
        ? `Pausa (desc. ${formatTimer(pausedSecs)}) · ${stageSnap.currentStage.shortLabel}`
        : `${stageSnap.currentStage.shortLabel} · ${(timer.taskTitle || "").trim() || getCategory(timer.category).label}`;

    document.getElementById("stage-title").textContent = stageSnap.currentStage.title;
    const nodesEl = document.getElementById("stage-nodes");
    nodesEl.innerHTML = STAGES.map((st, idx) => {
      const currentIdx = STAGES.findIndex((x) => x.id === stageSnap.currentStage.id);
      const isCompleted = idx < currentIdx || (stageSnap.currentStage.id === "DEEP_FLOW" && idx < 3);
      const isCurrent = idx === currentIdx;
      const cls = isCurrent ? "is-current" : (isCompleted ? "is-completed" : "");
      const inner = isCurrent
        ? `${stageSnap.stagePercent}%`
        : (isCompleted ? "✓" : String(st.stepNumber));
      return `
        <div class="stage-node ${cls}">
          <div class="stage-node-circle tabular">${inner}</div>
          <span class="stage-node-label">${escapeHtml(st.shortLabel)}</span>
        </div>
      `;
    }).join("");

    const footerEl = document.getElementById("stage-footer");
    const focusFooterEl = document.getElementById("focus-stage-footer");
    if (stageSnap.nextStage) {
      const nextHtml = `
        <span>Siguiente etapa: <strong>${escapeHtml(stageSnap.nextStage.shortLabel)}</strong></span>
        <span aria-hidden="true">·</span>
        <span class="accent-ice tabular"><strong>${formatTimer(stageSnap.secondsToNextStage)}</strong></span>
      `;
      footerEl.innerHTML = nextHtml;
      focusFooterEl.innerHTML = nextHtml;
    } else {
      const deepHtml = `<span class="accent-ice">Flujo Profundo activo · Hoy ${formatDurationHuman(liveTodaySecs)}</span>`;
      footerEl.innerHTML = deepHtml;
      focusFooterEl.innerHTML = deepHtml;
    }

    if (timer.phase === "FLOWING") {
      document.title = `${formattedFocus} · Enfoque — Flowmodoro`;
    } else if (timer.phase === "PAUSED") {
      document.title = `Pausa (${formattedFocus}) — Flowmodoro`;
    } else {
      document.title = ui.defaultTitle;
    }
  }

  function renderTimerView() {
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
      BREAK: "Descanso proporcional",
    };
    const phaseText = phaseMap[timer.phase] || "Listo para fluir";
    document.getElementById("stage-kicker").textContent = phaseText;
    document.getElementById("dial-phase-label").textContent = phaseText;
    document.getElementById("stage-ratio-label").textContent = `Ratio 1:${timer.breakRatioDivisor}`;

    // Axis labels
    const axis = isBreak ? ["Inicio", "25%", "50%", "Fin"] : ["0m", "10m", "20m", "40m"];
    document.getElementById("stage-axis").innerHTML = axis.map((l) => `<span>${l}</span>`).join("");

    if (isBreak) {
      document.getElementById("stage-title").textContent = "Descanso";
      document.getElementById("stage-nodes").innerHTML = STAGES.map((st) => `
        <div class="stage-node is-completed">
          <div class="stage-node-circle">✓</div>
          <span class="stage-node-label">${escapeHtml(st.shortLabel)}</span>
        </div>
      `).join("");
    }

    // Animation label
    const resolvedAnim = resolveAnimation(prefs.timerAnimation, isBreak, timer.category, timer.subTag);
    document.getElementById("dial-animation-label").textContent =
      prefs.timerAnimation === "AUTO" ? `Auto · ${resolvedAnim.title}` : resolvedAnim.title;

    // Streak
    const streakEl = document.getElementById("dial-streak-label");
    if ((timer.continuousFlowStreakSeconds || 0) >= 60) {
      streakEl.hidden = false;
      streakEl.textContent = `Racha continua: ${formatDurationHuman(timer.continuousFlowStreakSeconds)}`;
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
    document.getElementById("cat-study-btn").classList.toggle("is-active", timer.category === "STUDY");
    document.getElementById("cat-work-btn").classList.toggle("is-active", timer.category === "WORK");

    // Tags
    const tags = getTagsForCategory(timer.category);
    const tagsRow = document.getElementById("tags-row");
    tagsRow.innerHTML = tags.map((tag) => {
      const active = tag.toLowerCase() === (timer.subTag || "").toLowerCase();
      return `<button type="button" class="chip-btn ${active ? "is-active" : ""}" data-select-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`;
    }).join("");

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
      pauseIcon.hidden = true;
      resumeIcon.hidden = false;
      pauseCaption.textContent = "Seguir";
      pauseBtn.setAttribute("aria-label", "Reanudar flujo");
    } else {
      pauseIcon.hidden = false;
      resumeIcon.hidden = true;
      pauseCaption.textContent = "Pausa";
      pauseBtn.setAttribute("aria-label", "Pausar flujo");
    }

    document.getElementById("distraction-caption").textContent =
      timer.distractionCount > 0 ? `Nota (${timer.distractionCount})` : "Anotar";

    document.getElementById("dial-hint").textContent = isBreak
      ? "Descansa la vista y muévete un poco. Recibirás aviso al terminar."
      : "Cronómetro ascendente sin presión de cuenta regresiva. Detén el bloque cuando sientas fatiga.";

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
      pausedNoteEl.textContent = `Pausas contadas como descanso: ${formatTimer(pausedSecs)}`;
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
    document.getElementById("reflection-locations-row").innerHTML = ordered.map((loc) => {
      const active = selectedLoc.toLowerCase() === loc.toLowerCase();
      return `<button type="button" class="chip-btn chip-location ${active ? "is-active" : ""}" data-select-location="${escapeHtml(loc)}">${escapeHtml(loc)}</button>`;
    }).join("");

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
    container.innerHTML = [1, 2, 3, 4, 5].map((rating) => {
      const filled = rating <= currentValue;
      return `
        <button type="button" class="star-btn ${filled ? "is-filled" : ""}" role="radio" aria-checked="${rating === currentValue}" aria-label="Calidad ${rating} de 5" data-star="${rating}">
          ${filled ? "★" : "☆"}
        </button>
      `;
    }).join("");
    container.querySelectorAll("[data-star]").forEach((btn) => {
      btn.addEventListener("click", () => onSelect(Number(btn.dataset.star)));
    });
  }

  /* =========================================================
   * 13. RENDER: ESTADÍSTICAS CON GRÁFICAS SVG INTERACTIVAS
   * ========================================================= */
  function renderStatsView() {
    document.querySelectorAll("#stats-period-bar [data-period]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.period === ui.statsPeriod);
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

    // 4 KPI Cards
    document.getElementById("stats-kpi-grid").innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Tiempo en flujo</span>
        <strong class="kpi-value tabular">${formatDurationHuman(stats.totalFocusSeconds)}</strong>
        <span class="kpi-sub tabular">${stats.sessionCount} sesiones</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Span real promedio</span>
        <strong class="kpi-value tabular">${formatDurationHuman(stats.avgSessionFocusSeconds)}</strong>
        <span class="kpi-sub tabular">Máx: ${formatDurationHuman(stats.longestSessionSeconds)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Descanso tomado</span>
        <strong class="kpi-value tabular">${formatDurationHuman(stats.totalBreakSeconds)}</strong>
        <span class="kpi-sub tabular">${stats.totalDistractions} distracciones</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Calidad y racha</span>
        <strong class="kpi-value tabular">${stats.sessionCount ? stats.avgFocusQuality.toFixed(1) : "0.0"} / 5</strong>
        <span class="kpi-sub tabular">Racha: ${stats.currentStreakDays}d · Máx: ${stats.longestStreakDays}d</span>
      </div>
    `;

    // Weekly stacked SVG bar chart
    renderWeeklyChart(stats.dailySeries);

    // Stages distribution
    document.getElementById("stages-flow20-label").textContent = `${stats.flow20PlusRatePercent}% Flujo (20m+)`;
    document.getElementById("chart-stages").innerHTML = stats.stageDistribution.map((item) => `
      <div class="bar-row">
        <div class="bar-row-head">
          <span>${escapeHtml(item.stage.title)} <span class="meta-text">(${item.stage.range})</span></span>
          <span class="tabular meta-text">${item.sessionCount} · ${item.percent}%</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${item.stage.id === "STRUGGLE" ? "bar-fill-burgundy" : ""}" style="width:${item.percent}%"></div>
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
      return `<button type="button" class="hm-btn hm-${level} ${sel}" data-hm-idx="${i}" aria-label="${escapeHtml(day.dateLabel)}, ${day.focusMinutes} minutos">${day.dayNumber}</button>`;
    }).join("");
    hmEl.querySelectorAll("[data-hm-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.selectedHeatmapIndex = Number(btn.dataset.hmIdx);
        const day = stats.heatmapDays[ui.selectedHeatmapIndex];
        document.getElementById("heatmap-detail").textContent =
          `${day.dateLabel}: ${day.focusMinutes}m enfocados${day.goalMet ? " · ¡Meta cumplida!" : ""}`;
        hmEl.querySelectorAll(".hm-btn").forEach((b) => b.classList.remove("is-selected"));
        btn.classList.add("is-selected");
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
              <span class="meta-text tabular">${t.sessionCount} sesiones · promedio ${t.avgFocusMinutes}m</span>
            </div>
            <span class="list-row-val tabular">${t.totalMinutes}m</span>
          </div>
        `).join("")
      : `<p class="meta-text">Sin datos para este periodo.</p>`;
  }

  function renderWeeklyChart(series) {
    const maxMin = Math.max(10, ...series.map((d) => d.totalMinutes));
    const w = 420;
    const h = 160;
    const barW = 28;
    const step = (w - 40) / series.length;

    const bars = series.map((d, i) => {
      const x = 28 + i * step + (step - barW) / 2;
      const studyH = (d.studyMinutes / maxMin) * 110;
      const workH = (d.workMinutes / maxMin) * 110;
      const yWork = 126 - workH;
      const yStudy = yWork - studyH;
      return `
        <g data-weekly-idx="${i}" style="cursor:pointer">
          <rect x="${x}" y="16" width="${barW}" height="110" rx="6" fill="rgba(255,255,255,0.03)"></rect>
          ${workH > 0 ? `<rect x="${x}" y="${yWork}" width="${barW}" height="${workH}" rx="4" fill="#FBBF77"></rect>` : ""}
          ${studyH > 0 ? `<rect x="${x}" y="${yStudy}" width="${barW}" height="${studyH}" rx="4" fill="#2DD4BF"></rect>` : ""}
          <text x="${x + barW / 2}" y="148" text-anchor="middle" fill="#94B3B8" font-size="11.5">${d.dayLabel}</text>
        </g>
      `;
    }).join("");

    const container = document.getElementById("chart-weekly");
    container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Actividad últimos 7 días">${bars}</svg>`;
    container.querySelectorAll("[data-weekly-idx]").forEach((g) => {
      const show = () => {
        const d = series[Number(g.dataset.weeklyIdx)];
        document.getElementById("chart-weekly-detail").textContent =
          `${d.dayLabel}: ${d.totalMinutes}m total (Estudio ${d.studyMinutes}m · Trabajo ${d.workMinutes}m · ${d.sessionCount} ses.)`;
      };
      g.addEventListener("mouseenter", show);
      g.addEventListener("click", show);
    });
  }

  function renderDonutChart(slices) {
    const container = document.getElementById("chart-donut");
    document.getElementById("donut-location-btn").classList.toggle("is-active", ui.donutMode === "location");
    document.getElementById("donut-tag-btn").classList.toggle("is-active", ui.donutMode === "tag");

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
      const svgArc = `<circle cx="78" cy="78" r="${radius}" fill="none" stroke="${color}" stroke-width="${i === ui.donutSelectedIndex ? 22 : 18}" stroke-dasharray="${len} ${circ}" stroke-dashoffset="${-offset}" transform="rotate(-90 78 78)" data-donut-idx="${i}" style="cursor:pointer"></circle>`;
      offset += len;
      return svgArc;
    }).join("");

    const legend = slices.map((slice, i) => {
      const color = DONUT_COLORS[i % DONUT_COLORS.length];
      return `
        <button type="button" class="donut-legend-btn ${i === ui.donutSelectedIndex ? "is-active" : ""}" data-donut-idx="${i}">
          <span class="donut-legend-left">
            <span class="donut-dot" style="background:${color}"></span>
            <span>${escapeHtml(slice.label)}</span>
          </span>
          <span class="tabular meta-text">${slice.totalMinutes}m (${slice.percent}%)</span>
        </button>
      `;
    }).join("");

    container.innerHTML = `
      <div class="donut-svg-wrap">
        <svg viewBox="0 0 156 156" role="img" aria-label="Reparto del enfoque">
          <circle cx="78" cy="78" r="${radius}" fill="none" stroke="#113740" stroke-width="18"></circle>
          ${arcs}
        </svg>
        <div class="donut-center">
          <strong>${active.percent}%</strong>
          <span>${escapeHtml(active.label)}</span>
        </div>
      </div>
      <div class="donut-legend">${legend}</div>
    `;

    container.querySelectorAll("[data-donut-idx]").forEach((el) => {
      el.addEventListener("click", () => {
        ui.donutSelectedIndex = Number(el.dataset.donutIdx);
        renderDonutChart(slices);
      });
    });
  }

  function renderTrendChart(points) {
    const container = document.getElementById("chart-trend");
    const statusEl = document.getElementById("trend-status-label");
    document.getElementById("trend-subtitle").textContent = `Últimos ${points.length} bloques · Toca un punto para ver detalle`;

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
      statusEl.style.color = "var(--enfoque)";
    } else if (diff <= -0.25) {
      statusEl.textContent = "En descenso";
      statusEl.style.color = "var(--peligro)";
    } else {
      statusEl.textContent = "Estable";
      statusEl.style.color = "var(--texto-suave)";
    }

    const w = 420;
    const h = 150;
    const padX = 24;
    const padY = 20;
    const stepX = (w - padX * 2) / Math.max(1, points.length - 1);
    const coords = points.map((p, i) => ({
      x: padX + i * stepX,
      y: padY + ((5 - p.focusQuality) / 4) * (h - padY * 2 - 12),
      p,
    }));
    const poly = coords.map((c) => `${c.x},${c.y}`).join(" ");

    container.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Tendencia de calidad">
        ${[1, 3, 5].map((q) => {
          const y = padY + ((5 - q) / 4) * (h - padY * 2 - 12);
          return `<line x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}" stroke="rgba(28,75,86,0.65)" stroke-dasharray="3 4"></line>
                  <text x="6" y="${y + 4}" fill="#94B3B8" font-size="10">${q}★</text>`;
        }).join("")}
        <polyline fill="none" stroke="#2DD4BF" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${poly}"></polyline>
        ${coords.map((c, i) => `
          <circle cx="${c.x}" cy="${c.y}" r="${ui.selectedTrendIndex === i ? 7 : 4.5}" fill="${ui.selectedTrendIndex === i ? "#E6F4F1" : "#FBBF77"}" stroke="#03191E" stroke-width="1.5" data-trend-idx="${i}" style="cursor:pointer"></circle>
        `).join("")}
      </svg>
    `;
    container.querySelectorAll("[data-trend-idx]").forEach((el) => {
      el.addEventListener("click", () => {
        ui.selectedTrendIndex = Number(el.dataset.trendIdx);
        const pt = points[ui.selectedTrendIndex];
        document.getElementById("chart-trend-detail").textContent =
          `${pt.indexLabel} · ${pt.taskTitle} (${pt.location}) · ${pt.focusMinutes}m · ★ ${pt.focusQuality}/5 · ${pt.stage.shortLabel}`;
        renderTrendChart(points);
      });
    });
  }

  function renderHourlyChart(buckets) {
    const maxMin = Math.max(10, ...buckets.map((b) => b.totalMinutes));
    const w = 420;
    const h = 156;
    const step = (w - 32) / buckets.length;
    const barW = 30;

    const bars = buckets.map((b, i) => {
      const x = 16 + i * step + (step - barW) / 2;
      const barH = (b.totalMinutes / maxMin) * 96;
      const y = 122 - barH;
      return `
        <g data-hourly-idx="${i}" style="cursor:pointer">
          <rect x="${x}" y="26" width="${barW}" height="96" rx="6" fill="rgba(255,255,255,0.03)"></rect>
          ${barH > 0 ? `<rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="5" fill="#2DD4BF"></rect>` : ""}
          <text x="${x + barW / 2}" y="142" text-anchor="middle" fill="#94B3B8" font-size="10.5">${b.label}</text>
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
      ? `<polyline fill="none" stroke="#FBBF77" stroke-width="2" points="${pts.map((p) => `${p.x},${p.y}`).join(" ")}"></polyline>`
      : "";
    const dots = pts.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#FBBF77"></circle>`).join("");

    const container = document.getElementById("chart-hourly");
    container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Ritmo por bloques horarios">${bars}${line}${dots}</svg>`;
    container.querySelectorAll("[data-hourly-idx]").forEach((el) => {
      const show = () => {
        const b = buckets[Number(el.dataset.hourlyIdx)];
        document.getElementById("chart-hourly-detail").textContent = b.sessionCount
          ? `${b.label} (${b.rangeLabel}): ${b.totalMinutes}m · ★ ${b.avgQuality.toFixed(1)} · ${b.sessionCount} ses.`
          : `${b.label} (${b.rangeLabel}): Sin sesiones`;
      };
      el.addEventListener("mouseenter", show);
      el.addEventListener("click", show);
    });
  }

  function renderLocationsCard(insights) {
    document.querySelectorAll("#location-metric-bar [data-loc-metric]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.locMetric === ui.locationMetric);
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
  function renderHistoryView() {
    document.getElementById("history-count-label").textContent =
      `${sessions.length} ${sessions.length === 1 ? "bloque guardado" : "bloques guardados"} en este dispositivo`;

    document.querySelectorAll("#history-filter-bar [data-filter]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.filter === ui.historyFilter);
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
        <div class="panel empty-state">
          <p class="empty-desc">No hay sesiones que coincidan con el filtro.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map((s) => {
      const catLabel = getCategory(s.category).label;
      const locText = (s.location || "").trim() ? ` · ${escapeHtml(s.location.trim())}` : "";
      const pausedSecs = Number(s.pausedSeconds) || 0;
      const breakText = s.actualBreakSeconds > 0
        ? (pausedSecs > 0
            ? `Desc. ${formatDurationHuman(s.actualBreakSeconds)} (pausa ${formatDurationHuman(pausedSecs)})`
            : `Desc. ${formatDurationHuman(s.actualBreakSeconds)}`)
        : "Sin descanso";
      const manualTag = s.isManualEntry ? " · Manual" : "";
      return `
        <article class="session-card">
          <div class="session-card-top">
            <div>
              <h2 class="session-title">${escapeHtml(s.taskTitle)}</h2>
              <div class="session-meta">${formatDateTimeShort(s.endedAtMillis)} · ${catLabel} · ${escapeHtml(s.subTag)}${locText}${manualTag}</div>
            </div>
            <button type="button" class="btn-delete-icon" data-delete-id="${escapeHtml(s.id)}" aria-label="Eliminar sesión ${escapeHtml(s.taskTitle)}">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
                <path d="M9 6V4h6v2" />
              </svg>
            </button>
          </div>
          <div class="session-metrics">
            <strong class="accent-blue">Flujo ${formatDurationHuman(s.focusSeconds)}</strong>
            <span aria-hidden="true">·</span>
            <span>${breakText}</span>
            <span aria-hidden="true">·</span>
            <span class="accent-ice">★ ${s.focusQuality}/5</span>
            <span aria-hidden="true">·</span>
            <span>${s.distractionCount} dist.</span>
          </div>
          ${s.notes ? `<p class="session-notes">${escapeHtml(s.notes)}</p>` : ""}
        </article>
      `;
    }).join("");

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
          <span>${mins} min de flujo</span>
          <strong>${rest} min de descanso</strong>
        </div>
      `;
    }).join("");
  }

  /* =========================================================
   * 16. RENDER: AJUSTES Y ANIMACIONES
   * ========================================================= */
  function renderSettingsModal() {
    document.querySelectorAll("#settings-ratio-options [data-divisor]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.divisor) === prefs.breakRatioDivisor);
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

  function renderAnimationPicker() {
    const grid = document.getElementById("animation-picker-grid");
    grid.innerHTML = ANIMATIONS.map((a) => `
      <button type="button" class="animation-option ${prefs.timerAnimation === a.id ? "is-active" : ""}" data-pick-anim="${a.id}">
        <strong>${escapeHtml(a.title)}</strong>
        <span>${escapeHtml(a.subtitle)}</span>
      </button>
    `).join("");
    grid.querySelectorAll("[data-pick-anim]").forEach((btn) => {
      btn.addEventListener("click", () => {
        prefs.timerAnimation = btn.dataset.pickAnim;
        persistPrefs();
        renderAnimationPicker();
        renderTimerView();
      });
    });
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
      ui.focusOverlayMinimized = true;
      renderActiveSessionSurface();
      ensureCanvasLoop();
    });
    document.getElementById("focus-animation-btn").addEventListener("click", () => {
      renderAnimationPicker();
      openModal("modal-animation");
    });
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
    document.getElementById("open-animation-picker-btn").addEventListener("click", () => {
      renderAnimationPicker();
      openModal("modal-animation");
    });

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
        "Se eliminará permanentemente tu historial, etiquetas, lugares, estado del temporizador y ajustes guardados en este navegador.",
        "Sí, borrar todo",
        () => {
          Object.values(STORAGE_KEYS).forEach((k) => {
            try { window.localStorage.removeItem(k); } catch {}
          });
          prefs = defaultPrefs();
          sessions = [];
          timer = defaultTimerState();
          ui.focusOverlayMinimized = false;
          stopTitleBlink();
          document.getElementById("break-alert-banner").hidden = true;
          document.title = ui.defaultTitle;
          switchTab("timer");
          showToast("Todos los datos locales fueron eliminados.");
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
      document.getElementById("manual-cat-study").classList.add("is-active");
      document.getElementById("manual-cat-work").classList.remove("is-active");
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
      document.getElementById("manual-cat-study").classList.add("is-active");
      document.getElementById("manual-cat-work").classList.remove("is-active");
      populateManualTags();
    });
    document.getElementById("manual-cat-work").addEventListener("click", () => {
      ui.manualCategory = "WORK";
      document.getElementById("manual-cat-work").classList.add("is-active");
      document.getElementById("manual-cat-study").classList.remove("is-active");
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
      if (e.key !== "Escape") return;
      if (!document.getElementById("modal-backdrop").hidden) {
        closeAllModals();
      } else if (isFocusOverlayVisible()) {
        ui.focusOverlayMinimized = true;
        renderActiveSessionSurface();
        ensureCanvasLoop();
      }
    });
    window.addEventListener("resize", () => {
      if (isFocusOverlayVisible() && prefersReducedMotion) {
        drawFlowAnimation(performance.now());
      }
    });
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
   * 19. INICIALIZACIÓN
   * ========================================================= */
  bindEvents();
  renderTimerView();
  renderMethodView();
  ensureCanvasLoop();

  // Ticker de refresco visual (el tiempo REAL siempre sale de Date.now())
  window.setInterval(() => {
    if (timer.phase === "FLOWING" || timer.phase === "PAUSED" || timer.phase === "BREAK") {
      renderTimerTickOnly();
    }
  }, 250);
})();
