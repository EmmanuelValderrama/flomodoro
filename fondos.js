/*
 * Fondos fotográficos y sus animaciones de ambiente. Las fotos están en fondos/ (ver CREDITOS.md).
 * `anim` es la animación que se usa cuando la elección es "Automática".
 */
(() => {
  "use strict";

  // `position` es el punto de la foto que se conserva al recortarla en pantallas estrechas.
  const BACKGROUNDS = [
    { id: "aurora", title: "Aurora boreal", anim: "AURORA", position: "50% 60%" },
    { id: "noche-estrellada", title: "Noche estrellada", anim: "STARS", position: "50% 50%" },
    { id: "bosque-nevado", title: "Bosque nevado", anim: "SNOW", position: "50% 50%" },
    { id: "lago-invernal", title: "Lago invernal", anim: "SNOW", position: "60% 50%" },
    { id: "cabana", title: "Cabaña en la nieve", anim: "SNOW", position: "52% 50%" },
    { id: "cumbres", title: "Cumbres nevadas", anim: "MIST", position: "42% 50%" },
    { id: "valle-con-niebla", title: "Valle con niebla", anim: "MIST", position: "50% 40%" },
    { id: "bosque-soleado", title: "Bosque soleado", anim: "SUNRAYS", position: "50% 50%" },
    { id: "bosque-al-anochecer", title: "Bosque al anochecer", anim: "GLOW", position: "45% 50%" },
    { id: "lago-turquesa", title: "Lago turquesa", anim: "BIRDS", position: "45% 50%" },
    { id: "playa", title: "Playa al amanecer", anim: "BIRDS", position: "35% 50%" },
    { id: "embarcadero", title: "Embarcadero al ocaso", anim: "EMBERS", position: "50% 50%" },
    { id: "cascada", title: "Cascada", anim: "MIST", position: "72% 50%" },
    { id: "tierras-altas", title: "Tierras altas", anim: "RAIN", position: "60% 50%" },
    { id: "dunas", title: "Dunas", anim: "SAND", position: "32% 50%" },
    { id: "valle-rojo", title: "Valle rojo", anim: "SAND", position: "20% 50%" },
    { id: "camino-de-otono", title: "Camino de otoño", anim: "LEAVES", position: "50% 50%" },
    { id: "cerezos", title: "Cerezos en flor", anim: "PETALS", position: "30% 50%" },
    { id: "lavanda", title: "Campo de lavanda", anim: "SUNRAYS", position: "62% 50%" },
    { id: "amanecer", title: "Montañas al amanecer", anim: "BIRDS", position: "60% 50%" },
  ].map((b) => ({ ...b, file: `fondos/${b.id}.webp`, thumb: `fondos/${b.id}-mini.webp` }));

  const AMBIENTS = [
    { id: "SNOW", title: "Nevada", subtitle: "Copos que caen despacio" },
    { id: "RAIN", title: "Lluvia", subtitle: "Gotas finas y constantes" },
    { id: "MIST", title: "Niebla", subtitle: "Bancos de bruma que pasan" },
    { id: "PETALS", title: "Pétalos", subtitle: "Flores llevadas por el viento" },
    { id: "LEAVES", title: "Hojas de otoño", subtitle: "Hojas que giran al caer" },
    { id: "STARS", title: "Estrellas fugaces", subtitle: "Cielo que titila" },
    { id: "AURORA", title: "Aurora", subtitle: "Cortinas de luz" },
    { id: "BIRDS", title: "Aves", subtitle: "Una bandada en el horizonte" },
    { id: "SUNRAYS", title: "Rayos de sol", subtitle: "Luz con motas doradas" },
    { id: "SAND", title: "Viento de arena", subtitle: "Granos que cruzan el aire" },
    { id: "EMBERS", title: "Brasas", subtitle: "Chispas que ascienden" },
    { id: "GLOW", title: "Luciérnagas del bosque", subtitle: "Luces que aparecen y se apagan" },
  ];

  const TAU = Math.PI * 2;
  // Valor fijo entre 0 y 1 para cada partícula: la escena es siempre la misma y no guarda estado.
  const rnd = (i, salt) => {
    const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const wrap = (value, size) => ((value % size) + size) % size;
  const amount = (w, h, density, max) => Math.min(max, Math.round((w * h) / density));

  function flake(c, w, h, t) {
    c.fillStyle = "#FFFFFF";
    const n = amount(w, h, 7000, 170);
    for (let i = 0; i < n; i++) {
      const depth = 0.35 + rnd(i, 1) * 0.65;
      const x = wrap(rnd(i, 2) * w + Math.sin(t * 0.6 + i) * 18 * depth + t * 7 * depth, w + 20) - 10;
      const y = wrap(rnd(i, 3) * h + t * 34 * depth, h + 20) - 10;
      c.globalAlpha = 0.3 + depth * 0.5;
      c.beginPath();
      c.arc(x, y, 1 + depth * 2.2, 0, TAU);
      c.fill();
    }
  }

  function rain(c, w, h, t) {
    c.strokeStyle = "#D6E8F2";
    c.lineCap = "round";
    const n = amount(w, h, 7500, 150);
    for (let i = 0; i < n; i++) {
      const depth = 0.4 + rnd(i, 1) * 0.6;
      const length = 14 + depth * 18;
      const y = wrap(rnd(i, 3) * h + t * 620 * depth, h + 60) - 40;
      const x = wrap(rnd(i, 2) * w - y * 0.12, w + 20) - 10;
      c.globalAlpha = 0.14 + depth * 0.24;
      c.lineWidth = 0.6 + depth * 0.8;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - length * 0.12, y + length);
      c.stroke();
    }
  }

  function mist(c, w, h, t) {
    for (let i = 0; i < 6; i++) {
      const radius = Math.max(w, h) * (0.3 + rnd(i, 1) * 0.2);
      const x = wrap(rnd(i, 2) * w + t * (7 + i * 2.2), w + radius * 2) - radius;
      const y = h * (0.25 + rnd(i, 3) * 0.65);
      c.save();
      c.translate(x, y);
      c.scale(1, 0.32);
      const fog = c.createRadialGradient(0, 0, 0, 0, 0, radius);
      fog.addColorStop(0, "rgba(226, 236, 240, 0.24)");
      fog.addColorStop(1, "rgba(226, 236, 240, 0)");
      c.fillStyle = fog;
      c.fillRect(-radius, -radius, radius * 2, radius * 2);
      c.restore();
    }
  }

  // Pétalos y hojas: misma caída con balanceo, distinta forma y color.
  function falling(c, w, h, t, colors, size, speed, leaf) {
    const n = amount(w, h, 21000, 54);
    for (let i = 0; i < n; i++) {
      const depth = 0.45 + rnd(i, 1) * 0.55;
      const x = wrap(rnd(i, 2) * w + t * speed * 0.6 * depth + Math.sin(t * 0.9 + i * 2) * 26, w + 40) - 20;
      const y = wrap(rnd(i, 3) * h + t * speed * depth, h + 40) - 20;
      const s = size * depth;
      c.save();
      c.translate(x, y);
      c.rotate(t * (0.4 + rnd(i, 4)) + i);
      c.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 0.8 + i * 1.7)));
      c.globalAlpha = 0.5 + depth * 0.4;
      c.fillStyle = colors[i % colors.length];
      c.beginPath();
      c.moveTo(-s, 0);
      c.quadraticCurveTo(-s * 0.2, -s * (leaf ? 0.8 : 1.1), s, 0);
      c.quadraticCurveTo(-s * 0.2, s * (leaf ? 0.8 : 1.1), -s, 0);
      c.fill();
      c.restore();
    }
  }

  function stars(c, w, h, t) {
    c.fillStyle = "#FFFFFF";
    const n = amount(w, h, 11000, 110);
    for (let i = 0; i < n; i++) {
      c.globalAlpha = 0.15 + 0.65 * (0.5 + 0.5 * Math.sin(t * (0.7 + rnd(i, 4) * 1.6) + i * 3)) ** 2;
      c.beginPath();
      c.arc(rnd(i, 2) * w, rnd(i, 3) * h * 0.72, 0.6 + rnd(i, 1) * 1.1, 0, TAU);
      c.fill();
    }
    // Una fugaz cada 7 segundos, en un punto distinto cada vez.
    const cycle = Math.floor(t / 7);
    const progress = (t - cycle * 7) / 1.1;
    if (progress >= 1) return;
    const x = w * (0.15 + rnd(cycle, 5) * 0.6) + progress * w * 0.26;
    const y = h * (0.05 + rnd(cycle, 6) * 0.2) + progress * h * 0.16;
    const tail = c.createLinearGradient(x, y, x - w * 0.1, y - h * 0.062);
    tail.addColorStop(0, "#FFFFFF");
    tail.addColorStop(1, "rgba(255, 255, 255, 0)");
    c.globalAlpha = Math.sin(progress * Math.PI);
    c.strokeStyle = tail;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - w * 0.1, y - h * 0.062);
    c.stroke();
  }

  function aurora(c, w, h, t) {
    c.globalCompositeOperation = "screen";
    ["99, 210, 180", "120, 230, 150", "150, 130, 235"].forEach((rgb, k) => {
      const step = 14;
      for (let x = 0; x < w; x += step) {
        const base = h * (0.36 + k * 0.05) + Math.sin(x * 0.006 + t * 0.35 + k * 2) * h * 0.06;
        const height = h * (0.2 + 0.09 * Math.sin(x * 0.013 - t * 0.5 + k));
        const glow = 0.13 + 0.11 * Math.sin(x * 0.02 + t * 0.8 + k * 1.4);
        const ray = c.createLinearGradient(0, base - height, 0, base);
        ray.addColorStop(0, `rgba(${rgb}, 0)`);
        ray.addColorStop(0.75, `rgba(${rgb}, ${Math.max(0.02, glow)})`);
        ray.addColorStop(1, `rgba(${rgb}, 0)`);
        c.fillStyle = ray;
        c.fillRect(x, base - height, step, height);
      }
    });
  }

  function birds(c, w, h, t) {
    c.strokeStyle = "#14202E";
    c.lineCap = "round";
    c.lineJoin = "round";
    const lead = wrap(t * 20, w + 420) - 60;
    for (let i = 0; i < 11; i++) {
      const row = Math.ceil(i / 2);
      const side = i % 2 ? 1 : -1;
      const x = lead - row * 24 - rnd(i, 1) * 10;
      const y = h * 0.2 + side * row * 9 + Math.sin(t * 0.5 + i) * 5;
      const s = 6 + rnd(i, 2) * 2.5;
      const flap = Math.sin(t * 5.5 + i * 0.9) * s * 0.6;
      c.globalAlpha = 0.75;
      c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(x - s, y - flap);
      c.quadraticCurveTo(x - s * 0.4, y - s * 0.25, x, y);
      c.quadraticCurveTo(x + s * 0.4, y - s * 0.25, x + s, y - flap);
      c.stroke();
    }
  }

  function sunrays(c, w, h, t) {
    c.globalCompositeOperation = "screen";
    for (let i = 0; i < 6; i++) {
      const x = w * (0.02 + i * 0.17) + Math.sin(t * 0.12 + i) * 24;
      const width = 40 + rnd(i, 1) * 80;
      const light = 0.045 + 0.022 * Math.sin(t * 0.4 + i * 1.7);
      // Cuatro haces, uno dentro de otro, para que el borde quede difuso.
      for (let k = 1; k <= 4; k++) {
        const top = (width * k) / 8;
        const bottom = (width * k) / 4;
        const ray = c.createLinearGradient(0, 0, 0, h * 0.8);
        ray.addColorStop(0, `rgba(255, 226, 160, ${light})`);
        ray.addColorStop(1, "rgba(255, 226, 160, 0)");
        c.fillStyle = ray;
        c.beginPath();
        c.moveTo(x - top, 0);
        c.lineTo(x + top, 0);
        c.lineTo(x - h * 0.2 + bottom, h * 0.8);
        c.lineTo(x - h * 0.2 - bottom, h * 0.8);
        c.fill();
      }
    }
    points(c, w, h, t, "255, 232, 176", 26000, 40, -5, 1.5);
  }

  // Motas luminosas que flotan y titilan: polvo, brasas o luciérnagas.
  function points(c, w, h, t, rgb, density, max, rise, size) {
    const n = amount(w, h, density, max);
    for (let i = 0; i < n; i++) {
      const x = wrap(rnd(i, 2) * w + Math.sin(t * 0.4 + i * 1.3) * 30, w);
      const y = wrap(rnd(i, 3) * h + t * rise * (0.5 + rnd(i, 1)) + Math.cos(t * 0.5 + i) * 12, h);
      const light = (0.5 + 0.5 * Math.sin(t * (0.8 + rnd(i, 4)) + i * 2.4)) ** 2;
      const r = size * (0.6 + rnd(i, 1) * 0.8);
      c.fillStyle = `rgba(${rgb}, ${0.18 * light})`;
      c.beginPath();
      c.arc(x, y, r * 3.4, 0, TAU);
      c.fill();
      c.fillStyle = `rgba(${rgb}, ${0.2 + 0.75 * light})`;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
    }
  }

  function sand(c, w, h, t) {
    c.strokeStyle = "#F6DDB2";
    c.lineCap = "round";
    const n = amount(w, h, 8000, 120);
    for (let i = 0; i < n; i++) {
      const depth = 0.35 + rnd(i, 1) * 0.65;
      const x = wrap(rnd(i, 2) * w + t * 130 * depth, w + 60) - 30;
      const y = h * (0.25 + rnd(i, 3) * 0.75) + Math.sin(t * 0.9 + x * 0.01 + i) * 10;
      c.globalAlpha = 0.14 + depth * 0.32;
      c.lineWidth = 0.7 + depth;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - 7 - depth * 14, y + 1.5);
      c.stroke();
    }
  }

  const DRAW = {
    SNOW: flake,
    RAIN: rain,
    MIST: mist,
    PETALS: (c, w, h, t) => falling(c, w, h, t, ["#FBD3E0", "#F7B4CB", "#FFF0F4"], 10, 30, false),
    LEAVES: (c, w, h, t) => falling(c, w, h, t, ["#D9772B", "#E8A63A", "#B5432A", "#F0C24F"], 13, 36, true),
    STARS: stars,
    AURORA: aurora,
    BIRDS: birds,
    SUNRAYS: sunrays,
    SAND: sand,
    EMBERS: (c, w, h, t) => points(c, w, h, t, "255, 150, 70", 15000, 80, -26, 1.7),
    GLOW: (c, w, h, t) => points(c, w, h, t, "214, 240, 130", 20000, 56, -3, 2),
  };

  // Dibuja en el rectángulo w × h. `t` son segundos.
  function drawAmbient(c, w, h, t, id) {
    if (!DRAW[id]) return;
    c.save();
    DRAW[id](c, w, h, t);
    c.restore();
  }

  globalThis.FlowScenes = { BACKGROUNDS, AMBIENTS, drawAmbient };
})();
