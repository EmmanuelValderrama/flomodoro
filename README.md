# Método Flowmodoro: versión web

Versión web de la app Android **Método Flowmodoro**. Es HTML, CSS y JavaScript sin librerías.

## Características

- **La marea:** el agua sube una capa por cada etapa de concentración (0, 10, 20 y 40 min) y baja durante las pausas y el descanso. El reloj flota sobre ella.
- **Pausas = tiempo perdido:** no cuentan como descanso; aparecen en violeta en el reloj, el historial y las estadísticas.
- **Cronómetro preciso** con `Date.now()`, sin desfase en segundo plano, y pantalla completa.
- **Fondos y animaciones:** 20 paisajes o la marea nocturna, combinables con 22 animaciones desde "Fondo y animación".
- **Descansos proporcionales** (`1:4`, `1:5`, `1:6`), descanso largo sugerido tras 90 min y extensión de 2 min. Si olvidas terminar un descanso, solo se registra lo programado.
- **Estadísticas e historial** con gráficas, calendario de 30 días, curva de fatiga, rendimiento por lugar, comparación con el periodo anterior, evolución de 12 semanas, semana típica, récords y registro manual.
- **Accesible:** se usa entera con teclado, funciona con lectores de pantalla y respeta la preferencia de movimiento reducido.
- **Cuenta opcional:** sin cuenta, todo se queda en `localStorage`. Al iniciar sesión, el historial, las etiquetas, los lugares y los ajustes de descanso se guardan también en el servidor.
- **Privacidad:** sin rastreadores ni CDN; las fuentes van incluidas. Sin cuenta no se hace ninguna petición externa.

## Archivos

| Archivo | Contenido |
|---|---|
| `index.html` | Estructura de la página |
| `styles.css` | Estilos y paleta |
| `logic.js` | Cálculos puros: etapas, descansos, rachas y estadísticas |
| `cuenta.js` | Llamadas a la API, validaciones y formato de los datos de la cuenta |
| `fondos.js` | Lista de fondos y animaciones de paisaje |
| `fondos/` | Fotos y miniaturas (origen y licencia en `CREDITOS.md`) |
| `app.js` | Interfaz, cronómetro y dibujo de la marea |
| `fonts/` | Red Hat Display y Red Hat Text (licencia en `OFL.txt`) |
| `tests/` | Pruebas de `logic.js` y `cuenta.js` |

Los colores de las etapas están en dos sitios que deben coincidir: `:root` en `styles.css` y `STAGES` en `logic.js`.

## Cuenta y sincronización

- La dirección de la API está en `API_URL` (`cuenta.js`). La API solo acepta peticiones desde los orígenes que tenga permitidos: hoy, `https://emmanuelvalderrama.github.io`. Para probar el login en local o en AI Studio hay que añadir ese origen en la API.
- `PUT /piano/progreso` guarda un único objeto de hasta 100 KB. Flowmodoro usa solo la clave `flowmodoro` y conserva las demás.
- Al crear la cuenta se sube el historial de este navegador. Al entrar en una cuenta existente se pregunta antes de añadirlo.
- Si otro dispositivo guardó antes, la app pregunta si unir los datos o con cuáles quedarse.
- El token se guarda en `localStorage`; la contraseña, nunca.

## Trabajar en el proyecto

- **Sin instalar nada:** abre `index.html` con doble clic.
- **Google AI Studio:** usa `package.json`, `vite.config.ts` y `metadata.json`. No los borres.
- **En local:** `npm install` y `npm run dev` (puerto 3000).
- **Pruebas:** `npm test`, no necesita instalar dependencias.

## Añadir un fondo

1. Guarda en `fondos/` la foto (`nombre.webp`, unos 1900 px de ancho y menos de 400 KB) y su miniatura (`nombre-mini.webp`, 320 × 200).
2. Añade una línea en `BACKGROUNDS` (`fondos.js`) con su título y la animación que le corresponde.
3. Anota el origen y la licencia en `fondos/CREDITOS.md`.

## Publicar en GitHub Pages

Cada cambio en `main` se publica solo mediante `.github/workflows/static.yml`. La primera vez, elige **GitHub Actions** en **Settings → Pages → Source**.
