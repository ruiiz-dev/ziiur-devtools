<p align="center"><img src="docs/icon.svg" width="112" alt="Icono de Ziiur DevTools"></p>
<h1 align="center">Ziiur DevTools</h1>
<p align="center"><b>Entérate cuando Claude Code o Codex te necesitan, sin vigilar la consola.</b></p>
<p align="center"><a href="https://github.com/ruiiz-dev/ziiur-devtools/releases">Descargar para Windows</a> · <a href="README.md">English</a></p>

Ziiur es una ballena azul que vive en la esquina de tu escritorio. Te avisa cuando Claude Code o Codex piden permiso, tienen una pregunta o terminan una tarea. Todo ocurre en tu PC.

![Ziiur pidiendo un permiso, terminando una tarea y mostrando las consolas](docs/screenshot.png)

## Qué hace

- **Te avisa** cuando una consola necesita un permiso o una respuesta, y cuando termina.
- **Te lleva allí:** haz clic en el aviso para ir a la consola que espera.
- **Muestra todas tus consolas** en una lista, con lo que hace cada una.
- **Guarda lo que te perdiste** mientras no estabas.
- **Modo concentración** para cuando solo quieres saber que te necesitan.

## Instalación

Necesitas Windows 10 u 11 de 64 bits (probado en Windows 11) y Claude Code o Codex.

1. Descarga el instalador `Ziiur-Setup` más reciente desde [Releases](https://github.com/ruiiz-dev/ziiur-devtools/releases) y ejecútalo.
2. Windows mostrará "editor desconocido" porque el instalador aún no está firmado. Para seguir, elige **Más información** y **Ejecutar de todas formas**.
3. Cuando Ziiur lo pregunte, elige conectarlo con Claude Code o Codex. Puedes cambiarlo después en el menú (Conexiones).

Es una versión de prueba. Las actualizaciones son manuales: ejecuta el instalador nuevo y se conservan tus ajustes. Para quitarlo, desinstálalo desde la Configuración de Windows.

## Cómo funciona

Ziiur DevTools se conecta a Claude Code y a Codex mediante *hooks*: pequeños avisos que ellos mismos envían. El hook manda un resumen corto a `127.0.0.1:7777` y Ziiur DevTools lo muestra. Las conexiones se activan o se quitan desde el menú (Conexiones). Antes de cambiar la configuración de un programa, Ziiur DevTools guarda una copia (`.ziiur-bak`) y solo toca la sección `hooks`.

La app habla español e inglés: sigue el idioma de Windows y se puede cambiar en el menú (Idioma / Language).

## Privacidad

- Sin telemetría, sin cuentas y sin actualizaciones automáticas. El panel no tiene permiso de red.
- El aviso de versiones nuevas viene apagado. Si lo activas en el menú, Ziiur consulta en GitHub la lista de versiones una vez al día. No envía nada sobre ti ni tus consolas, aunque GitHub ve tu dirección IP, como en cualquier visita. Nunca descarga ni instala nada.
- Solo guarda en `%APPDATA%\ziiur-companion` sus ajustes (`ajustes.json`) y un registro técnico de inicios, cierres y bloqueos (`registro.log`), sin contenido de tus consolas.
- **Qué lee y qué muestra.** No lee los archivos de tu proyecto ni tus claves. Pero el hook sí lee parte de tu conversación, y por defecto Ziiur la muestra: el inicio de tu pedido (hasta 90 caracteres), la descripción corta que da una herramienta (hasta 80) y lo último que dijo Claude (hasta 170). Claude Code envía ese último mensaje; si no, el hook lee el final del archivo de la conversación de la consola en tu PC para encontrarlo. Los bloques de código se quitan y lo que parece un secreto (llaves de API, tokens, contraseñas, JWT, direcciones con usuario y clave, llaves privadas, correos) se oculta. Ese filtro reduce el riesgo pero no es perfecto. Nunca se envían comandos, contenido de archivos ni resultados de herramientas. La excepción es lo que se le pide buscar a una herramienta: el patrón o la consulta de búsqueda (hasta 80 caracteres), que cuenta como su descripción corta. Del archivo de una edición o de una lectura se muestra el nombre, nunca su ruta. El único caso en que se envía una ruta o dirección completa es algo que puedes abrir para revisar (una página, una imagen, un PDF o un archivo que acabas de crear o editar, también un html que ya existía): `hook/send.js` manda su ruta completa a Ziiur en tu PC, que la vuelve a comprobar, la guarda en memoria y solo muestra su nombre.
- **Se queda en tu PC.** Todo eso va solo a `127.0.0.1:7777`, se guarda en memoria y se pierde al cerrar Ziiur: no se escribe en disco ni en el registro, y no se envía a ningún lado. La única llamada de red es el aviso opcional de versiones nuevas, que no lleva nada de eso.
- **Cómo apagarlo.** En el menú, apaga **Mostrar detalles de las consolas**: el pedido, lo que dijo Claude, y para qué es un permiso dejan de verse en el globo y el panel, y el globo conserva solo una línea genérica («Ejecutando un comando», «Editando un archivo»), sin nombre de archivo, descripción ni búsqueda. Las otras consolas siguen saliendo en el panel con su nombre y estado; solo se oculta su detalle. Tampoco se muestra el nombre de un archivo de vista previa. El hook igual se los entrega a Ziiur en tu PC; para que ni eso ocurra, desconecta el programa en el menú (Conexiones).
- No captura la pantalla. Solo consulta qué ventana contiene la consola que avisó, para poder llevarte a ella.
- Al desinstalar, quita sus hooks de Claude Code y Codex y borra sus ajustes. Al actualizar no toca nada.
- Los avisos de sub-agentes están apagados por defecto y se activan desde el menú.

## Límites conocidos

Ziiur DevTools escucha solo en el propio equipo (`127.0.0.1`) y rechaza peticiones de páginas web y de cualquier nombre que no sea el local. Aun así:

1. **Cualquier programa que corra en tu PC puede enviar eventos a `127.0.0.1:7777`.** No hay clave entre el hook y la app. Un programa local podría mostrar avisos falsos o llenar la lista. No puede abrir nada peligroso: lo que se abre con un clic está validado (solo páginas del propio equipo, artifacts de claude.ai y archivos que solo se muestran, como html, imágenes y pdf). Un programa con acceso a tu cuenta de usuario ya puede hacer cosas peores que esto.
2. **`GET http://127.0.0.1:7777/state` responde con lo que muestra el globo, a cualquier programa de tu PC.** Incluye el inicio de tu pedido, lo que dijo Claude y para qué es un permiso, y «Mostrar detalles de las consolas» no lo oculta. No pide clave, igual que los eventos del punto 1. El servidor rechaza con un 403, antes de responder cualquier ruta, toda petición que lleve el encabezado `Origin` (es decir, cualquier página web en un navegador), toda petición cuyo encabezado `Sec-Fetch-Site` sea distinto de `same-origin` o `none`, y toda cuyo `Host` no sea `127.0.0.1`, `localhost` o `[::1]` (DNS rebinding). `none` es lo que envía un navegador cuando una persona escribe la dirección a mano, así que eso se permite. Un programa local que no envíe nada de eso sí puede leerlo.
3. **El hook no comprueba quién ocupa el puerto 7777.** Si otro programa lo toma antes que Ziiur DevTools, recibirá los eventos, también la ruta completa de las vistas previas. Aparte de esa ruta, solo verá lo que el hook ya filtra: texto corto sin código ni archivos.

Si necesitas protección frente a programas locales no confiables, no uses Ziiur DevTools en ese equipo.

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
