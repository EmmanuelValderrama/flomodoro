# Método Flowmodoro — Versión Web

Versión web 100% local, privada y sin dependencias externas de la app Android **Método Flowmodoro**.

## Características

- **Cronómetro de flujo preciso** con `Date.now()` (sin desfase en segundo plano).
- **Reloj grande en pantalla completa** con 10 animaciones en Canvas + modo automático y barra persistente en todas las pestañas (*Enfoque*, *Estadísticas*, *Historial* y *Método*).
- **Descansos proporcionales** configurables (`1:4`, `1:5`, `1:6`), descanso largo sugerido tras +90 min seguidos y extensión rápida (`+2m`).
- **Estadísticas e historial completos** con gráficas SVG interactivas, mapa de calor de 30 días, curva de fatiga, rendimiento por lugar y registro manual.
- **Privacidad total:** sin servidores, sin cuentas, sin cookies de terceros, sin CDNs y sin peticiones de red. Todo se guarda únicamente en `localStorage`.
- **Alertas del navegador:** notificaciones con permiso opcional, sonido suave con Web Audio API, vibración (en dispositivos compatibles) y alternativa visual si se niegan los permisos.
- **Botón para borrar todos los datos** en *Ajustes y Privacidad*.

## Archivos listos para GitHub Pages

- `index.html`
- `styles.css`
- `app.js`
- `favicon.ico`
- `.nojekyll`

También puedes abrir `index.html` directamente en tu navegador sin servidor ni instalación.

## Cómo publicar en GitHub Pages

1. Sube este repositorio a GitHub (o crea uno nuevo con los archivos listados arriba).
2. Ve a **Settings → Pages**.
3. En **Build and deployment → Source**, elige **Deploy from a branch**.
4. Selecciona la rama **`main`**, carpeta **`/ (root)`**, y pulsa **Save**.
5. En 1–2 minutos tu página estará disponible en:
   `https://<tu-usuario>.github.io/<nombre-del-repositorio>/`
