/*
 * Cálculos puros de Flowmodoro: sin DOM ni almacenamiento, para poder probarlos con `npm test`.
 * Es un script clásico (no un módulo) para que index.html también funcione abierto con doble clic.
 */
(() => {
  "use strict";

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
    TIDE_FULL_SECONDS: 5400, // la marea se llena a los 90 min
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
    { id: "STRUGGLE", stepNumber: 1, title: "Arranque", shortLabel: "Arranque", startSeconds: 0, endSeconds: 600, range: "0–10m", color: "#234A7D", mark: "#4A7DC0" },
    { id: "WARM_UP", stepNumber: 2, title: "Calentamiento", shortLabel: "Calentamiento", startSeconds: 600, endSeconds: 1200, range: "10–20m", color: "#1F7193", mark: "#2F93BD" },
    { id: "FLOW", stepNumber: 3, title: "Flujo", shortLabel: "Flujo", startSeconds: 1200, endSeconds: 2400, range: "20–40m", color: "#259C9E", mark: "#2FB5B3" },
    { id: "DEEP_FLOW", stepNumber: 4, title: "Flujo Profundo", shortLabel: "Profundo", startSeconds: 2400, endSeconds: null, range: "40m+", color: "#63D2B4", mark: "#63D2B4" },
  ];

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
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

  function getCategory(raw) {
    return raw === "WORK" ? CATEGORIES.WORK : CATEGORIES.STUDY;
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

  // Altura de la marea de 0 a 1: cada etapa ocupa una cuarta parte.
  function computeTideLevel(elapsedSeconds) {
    const safe = Math.max(0, elapsedSeconds);
    const deepStart = FLOW_CONSTANTS.STAGE_DEEP_FLOW_START_SECONDS;
    if (safe >= deepStart) {
      return 0.75 + clamp((safe - deepStart) / (FLOW_CONSTANTS.TIDE_FULL_SECONDS - deepStart), 0, 1) * 0.25;
    }
    const { currentStage, stageProgress } = computeFlowStage(safe);
    return (currentStage.stepNumber - 1 + stageProgress) / 4;
  }

  // Un descanso olvidado cuenta, como máximo, lo programado (con sus extensiones).
  function recordedBreakSeconds(elapsedSeconds, programmedSeconds) {
    return clamp(Math.floor(elapsedSeconds), 0, Math.max(0, programmedSeconds));
  }

  function calculateEarnedBreakSeconds(focusSeconds, divisor) {
    if (focusSeconds <= 0) return 0;
    const safeDivisor = clamp(Number(divisor) || FLOW_CONSTANTS.DEFAULT_BREAK_RATIO_DIVISOR, FLOW_CONSTANTS.MIN_BREAK_RATIO_DIVISOR, FLOW_CONSTANTS.MAX_BREAK_RATIO_DIVISOR);
    return Math.max(FLOW_CONSTANTS.MIN_BREAK_SECONDS, Math.round(focusSeconds / safeDivisor));
  }

  // El historial guarda descanso y pausas juntos en `actualBreakSeconds` (formato original, también en la
  // cuenta). Las pausas son tiempo perdido, así que el descanso de verdad es lo que queda al quitarlas.
  function getLostSeconds(session) {
    return Math.max(0, Number(session.pausedSeconds) || 0);
  }

  function getRestSeconds(session) {
    return Math.max(0, (Number(session.actualBreakSeconds) || 0) - getLostSeconds(session));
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
    const totalBreakSeconds = filtered.reduce((acc, s) => acc + getRestSeconds(s), 0);
    const totalLostSeconds = filtered.reduce((acc, s) => acc + getLostSeconds(s), 0);
    const lostShare = (lost, focus) => (lost > 0 ? Math.round((lost / (lost + focus)) * 100) : 0);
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
        lostMinutes: Math.floor(daySessions.reduce((a, s) => a + getLostSeconds(s), 0) / 60),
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
      const lost = grp.reduce((a, s) => a + getLostSeconds(s), 0);
      const avg = grp.length ? total / grp.length : 0;
      return {
        slotName: sd.key,
        hoursRange: sd.range,
        avgFocusMinutes: Math.floor(avg / 60),
        totalFocusMinutes: Math.floor(total / 60),
        lostSeconds: lost,
        lostPercent: lostShare(lost, total),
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
      totalLostSeconds,
      pausedSessionCount: filtered.filter((s) => getLostSeconds(s) > 0).length,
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

  // Mismo instante (o medianoche) desplazado en días de calendario, sin desajustes por cambio de hora.
  function shiftDays(ms, days) {
    const d = new Date(ms);
    d.setDate(d.getDate() + days);
    return d.getTime();
  }

  function startOfWeekMillis(ms) {
    const start = startOfDayMillis(ms);
    return shiftDays(start, -((new Date(start).getDay() + 6) % 7)); // la semana empieza el lunes
  }

  // Compara el periodo con el anterior, cortado a la misma altura para que un día a medias no salga perdiendo.
  function computeComparison(sessions, period, nowMillis = Date.now()) {
    const days = { TODAY: 1, WEEK: 7, MONTH: 30 }[period];
    if (!days) return null;
    const start = shiftDays(startOfDayMillis(nowMillis), 1 - days);
    const summarize = (from, to) => {
      const list = sessions.filter((s) => s.endedAtMillis >= from && s.endedAtMillis <= to);
      return {
        focusSeconds: list.reduce((acc, s) => acc + s.focusSeconds, 0),
        sessionCount: list.length,
        avgQuality: list.length ? list.reduce((acc, s) => acc + s.focusQuality, 0) / list.length : 0,
        lostSeconds: list.reduce((acc, s) => acc + getLostSeconds(s), 0),
      };
    };
    return {
      current: summarize(start, nowMillis),
      previous: summarize(shiftDays(start, -days), shiftDays(nowMillis, -days)),
    };
  }

  // Progreso a largo plazo: no depende del periodo elegido.
  function computeProgress(sessions, nowMillis = Date.now()) {
    const WEEKS = 12;
    const TYPICAL_DAYS = 56;
    const byDay = new Map();
    const byWeek = new Map();
    let longest = null;
    let firstDay = Infinity;
    for (const s of sessions) {
      const day = startOfDayMillis(s.endedAtMillis);
      const week = startOfWeekMillis(day);
      byDay.set(day, (byDay.get(day) || 0) + s.focusSeconds);
      const w = byWeek.get(week) || { seconds: 0, count: 0 };
      w.seconds += s.focusSeconds;
      w.count += 1;
      byWeek.set(week, w);
      if (!longest || s.focusSeconds > longest.seconds) longest = { startMillis: day, seconds: s.focusSeconds };
      firstDay = Math.min(firstDay, day);
    }

    const today = startOfDayMillis(nowMillis);
    const thisWeek = startOfWeekMillis(nowMillis);
    const weeks = [];
    for (let i = WEEKS - 1; i >= 0; i--) {
      const startMillis = shiftDays(thisWeek, -7 * i);
      const w = byWeek.get(startMillis) || { seconds: 0, count: 0 };
      weeks.push({ startMillis, seconds: w.seconds, sessionCount: w.count, isCurrent: i === 0 });
    }
    // La media solo cuenta semanas completas desde que empezaste.
    const fullWeeks = weeks.filter((w) => !w.isCurrent && shiftDays(w.startMillis, 7) > firstDay);
    const avgWeekSeconds = fullWeeks.length
      ? Math.round(fullWeeks.reduce((acc, w) => acc + w.seconds, 0) / fullWeeks.length)
      : null;

    // Media por día de la semana, con los días vacíos incluidos y sin hoy, que aún no termina.
    const weekdays = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
      .map((label) => ({ label, seconds: 0, dayCount: 0 }));
    for (let i = 1; i <= TYPICAL_DAYS; i++) {
      const day = shiftDays(today, -i);
      if (day < firstDay) break;
      const slot = weekdays[(new Date(day).getDay() + 6) % 7];
      slot.seconds += byDay.get(day) || 0;
      slot.dayCount += 1;
    }

    const best = (entries) => entries.reduce((top, e) => (!top || e.seconds > top.seconds ? e : top), null);
    return {
      weeks,
      avgWeekSeconds,
      weekdayAverages: weekdays.map((d) => ({
        label: d.label,
        dayCount: d.dayCount,
        avgSeconds: d.dayCount ? Math.round(d.seconds / d.dayCount) : 0,
      })),
      records: {
        bestDay: best([...byDay].map(([startMillis, seconds]) => ({ startMillis, seconds }))),
        bestWeek: best([...byWeek].map(([startMillis, w]) => ({ startMillis, seconds: w.seconds }))),
        longestSession: longest,
        longestStreakDays: computeLongestStreakDays(sessions),
        totalSeconds: sessions.reduce((acc, s) => acc + s.focusSeconds, 0),
        sessionCount: sessions.length,
      },
    };
  }

  globalThis.FlowLogic = {
    FLOW_CONSTANTS,
    CATEGORIES,
    DEFAULT_LOCATIONS,
    MAX_LOCATION_LENGTH,
    MAX_TAG_LENGTH,
    STAGES,
    clamp,
    startOfDayMillis,
    formatTimer,
    formatDurationHuman,
    getCategory,
    computeFlowStage,
    computeTideLevel,
    calculateEarnedBreakSeconds,
    recordedBreakSeconds,
    getLostSeconds,
    getRestSeconds,
    computeStreakDays,
    computeLongestStreakDays,
    computeStats,
    computeComparison,
    computeProgress,
  };
})();
