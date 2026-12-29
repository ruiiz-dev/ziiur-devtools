# Ziiur DevTools

[English](README.md)

Ziiur es una ballena azul de escritorio que te avisa cuando Claude Code o Codex te necesitan (permiso, pregunta o tarea terminada). Todo ocurre en tu PC.

![Ziiur pidiendo un permiso, terminando una tarea y mostrando las consolas](docs/screenshot.png)

## Cómo funciona

Ziiur DevTools se conecta a Claude Code y a Codex mediante *hooks*: pequeños avisos que ellos mismos envían. El hook manda un resumen corto a `127.0.0.1:7777` y Ziiur DevTools lo muestra. Las conexiones se activan o se quitan desde el menú (Conexiones). Antes de cambiar la configuración de un programa, Ziiur DevTools guarda una copia (`.ziiur-bak`) y solo toca la sección `hooks`.

La app habla español e inglés: sigue el idioma de Windows y se puede cambiar en el menú (Idioma / Language).

## Privacidad

- Sin telemetría, sin cuentas y sin actualizaciones automáticas. El panel no tiene permiso de red.
- Solo guarda en `%APPDATA%\ziiur-companion` sus ajustes (`ajustes.json`) y un registro técnico de inicios, cierres y bloqueos (`registro.log`), sin contenido de tus consolas.
- No lee tus archivos ni tus claves, y no muestra el contenido de tus conversaciones. Del texto que envía el hook solo conserva una línea corta, sin código, y oculta lo que parece una clave (llaves de API, tokens, contraseñas, JWT, direcciones con usuario y clave, llaves privadas). Ese filtro reduce el riesgo pero no es perfecto.
- No captura la pantalla. Solo consulta qué ventana contiene la consola que avisó, para poder llevarte a ella.
- Al desinstalar, quita sus hooks de Claude Code y Codex y borra sus ajustes. Al actualizar no toca nada.
- Los avisos de sub-agentes están apagados por defecto y se activan desde el menú.

## Límites conocidos

Ziiur DevTools escucha solo en el propio equipo (`127.0.0.1`) y rechaza peticiones de páginas web y de cualquier nombre que no sea el local. Aun así:

1. **Cualquier programa que corra en tu PC puede enviar eventos a `127.0.0.1:7777`.** No hay clave entre el hook y la app. Un programa local podría mostrar avisos falsos o llenar la lista. No puede abrir nada peligroso: lo que se abre con un clic está validado (solo páginas del propio equipo, artifacts de claude.ai y archivos que solo se muestran, como html, imágenes y pdf). Un programa con acceso a tu cuenta de usuario ya puede hacer cosas peores que esto.
2. **El hook no comprueba quién ocupa el puerto 7777.** Si otro programa lo toma antes que Ziiur DevTools, recibirá los eventos. Solo verá lo que el hook ya filtra: texto corto sin código ni archivos.

Si necesitas protección frente a programas locales no confiables, no uses Ziiur DevTools en ese equipo.

## Instalación

Descarga el instalador `Ziiur-Setup` más reciente desde [Releases](https://github.com/ruiiz-dev/ziiur-devtools/releases) y ejecútalo. Windows mostrará "editor desconocido" porque el instalador aún no está firmado. Las actualizaciones son manuales.

## Desde el código

Necesitas Node.js y Windows.

```
npm install
npm test        # las pruebas automáticas
npm start       # abre Ziiur DevTools sin instalar
npm run dist    # arma el instalador en dist/
```

## Licencia

El código es MIT y parte se basa en claude-code-companion (MIT). El personaje Ziiur y sus imágenes no: todos los derechos reservados, ver [LICENSE-ARTWORK.md](LICENSE-ARTWORK.md).

¿Encontraste un fallo? Mira [CONTRIBUTING.md](CONTRIBUTING.md).

Ziiur DevTools es un proyecto independiente, sin relación con Anthropic ni OpenAI.
