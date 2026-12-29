# Método Flowmodoro: versión web

Versión web 100% local y privada de la app Android **Método Flowmodoro**. Es HTML, CSS y JavaScript sin librerías.

## Características

- **La marea:** el agua sube una capa por cada etapa de concentración (0, 10, 20 y 40 min) y baja durante el descanso. El reloj flota sobre ella.
- **Cronómetro preciso** con `Date.now()`, sin desfase en segundo plano, y pantalla completa con 10 animaciones.
- **Descansos proporcionales** (`1:4`, `1:5`, `1:6`), descanso largo sugerido tras 90 min y extensión de 2 min. Si olvidas terminar un descanso, solo se registra lo programado.
- **Estadísticas e historial** con gráficas, calendario de 30 días, curva de fatiga, rendimiento por lugar y registro manual.
- **Accesible:** se usa entera con teclado, funciona con lectores de pantalla y respeta la preferencia de movimiento reducido.
- **Privacidad total:** sin servidores, cuentas, rastreadores ni CDN. Todo se guarda en `localStorage` y las fuentes van incluidas.

## Archivos

| Archivo | Contenido |
|---|---|
| `index.html` | Estructura de la página |
| `styles.css` | Estilos y paleta |
| `logic.js` | Cálculos puros: etapas, descansos, rachas y estadísticas |
| `app.js` | Interfaz, cronómetro y dibujo de la marea |
| `fonts/` | Red Hat Display y Red Hat Text (licencia en `OFL.txt`) |
| `tests/` | Pruebas de `logic.js` |

Los colores de las etapas están en dos sitios que deben coincidir: `:root` en `styles.css` y `STAGES` en `logic.js`.

## Trabajar en el proyecto

- **Sin instalar nada:** abre `index.html` con doble clic.
- **Google AI Studio:** usa `package.json`, `vite.config.ts` y `metadata.json`. No los borres.
- **En local:** `npm install` y `npm run dev` (puerto 3000).
- **Pruebas:** `npm test`, no necesita instalar dependencias.

## Publicar en GitHub Pages

Cada cambio en `main` se publica solo mediante `.github/workflows/static.yml`. La primera vez, elige **GitHub Actions** en **Settings → Pages → Source**.
