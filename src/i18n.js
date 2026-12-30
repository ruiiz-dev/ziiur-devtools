// Every text Ziiur shows, in Spanish and English. Used by the main process (require) and by the
// page (a plain script). What Claude, Codex or the owner write is never translated.
(() => {
  const LANGS = ['es', 'en'];

  // key: [Spanish, English]. {0} and {1} are filled in.
  const TEXTS = {
    // titles of the bubble
    'title.thinking': ['Pensando…', 'Thinking…'],
    'title.working': ['Trabajando', 'Working'],
    'title.needs-you': ['Te necesito', 'I need you'],
    'title.done': ['Terminé', 'All done'],
    'title.review': ['Para revisar', 'Ready to review'],
    'title.sessions': ['{0} ({1} sesiones)', '{0} ({1} sessions)'],

    // what a console is doing
    'do.edit': ['Editando {0}', 'Editing {0}'],
    'do.editAny': ['Editando un archivo', 'Editing a file'],
    'do.read': ['Leyendo {0}', 'Reading {0}'],
    'do.readAny': ['Leyendo archivos', 'Reading files'],
    'do.search': ['Buscando «{0}»', 'Searching for “{0}”'],
    'do.shell': ['Ejecutando un comando', 'Running a command'],
    'do.helper': ['Ayudante: {0}', 'Helper: {0}'],
    'do.helperAny': ['Un ayudante está trabajando', 'A helper is working'],
    'do.web': ['Buscando en la web: {0}', 'Searching the web: {0}'],
    'do.webAny': ['Buscando en la web', 'Searching the web'],
    'do.mcp': ['Consultando {0}', 'Checking {0}'],
    'do.tool': ['Usando {0}', 'Using {0}'],
    'do.any': ['Trabajando', 'Working'],
    'do.failed': ['Falló: {0}', 'Failed: {0}'],
    'do.prompt': ['Leyendo tu pedido', 'Reading your request'],
    'do.done': ['Ya puedes revisar', 'You can take a look'],
    'went.gone': ['No pude abrirlo: la consola ya no está abierta o el archivo ya no existe.', 'I could not open it: the console is no longer open or the file no longer exists.'],
    'went.window': ['Abrí la ventana, pero no pude elegir su pestaña.', 'I opened the window, but could not pick its tab.'],
    'went.flash': ['Windows la dejó detrás: mírala en la barra de tareas.', 'Windows kept it behind: look for it in the taskbar.'],
    'aTool': ['una herramienta', 'a tool'],

    // what it needs
    'ask.question': ['Tengo una pregunta para ti', 'I have a question for you'],
    'ask.tool': ['Necesito tu permiso para usar {0}', 'I need your permission to use {0}'],
    'ask.why': ['Para: {0}', 'For: {0}'],
    'ask.any': ['Necesito tu permiso', 'I need your permission'],
    'ask.answer': ['Necesito que respondas en Claude', 'I need your answer in Claude'],
    'sub.name': ['Sub-agente {0}', 'Sub-agent {0}'],
    'sub.nameAny': ['Sub-agente', 'Sub-agent'],
    'sub.start': ['Empezando', 'Starting'],
    'sub.end': ['Terminó', 'Finished'],
    'sub.question': ['{0} tiene una pregunta para ti', '{0} has a question for you'],
    'sub.tool': ['{0} necesita tu permiso para usar {1}', '{0} needs your permission to use {1}'],
    'sub.any': ['{0} necesita tu permiso', '{0} needs your permission'],
    'artifact': ['artifact de claude.ai', 'claude.ai artifact'],

    // the bubble
    'project': ['Proyecto: {0}', 'Project: {0}'],
    'task': ['Tarea: {0}', 'Task: {0}'],
    'time.waiting': ['esperándote {0}', 'waiting for you {0}'],
    'time.busy': ['lleva {0}', 'for {0}'],
    'time.done': ['listo', 'done'],
    'otherConsole': ['Otra consola', 'Another console'],
    'hint.go': ['Clic para ir a la consola →', 'Click to go to the console →'],
    'hint.see': ['Hay una preview: {0} · clic para revisar →', 'Preview ready: {0} · click to review →'],
    'hint.seeAny': ['Hay una preview · clic para revisar →', 'Preview ready · click to review →'],
    'ziiur.tip': ['Arrastra para moverme. Clic derecho: opciones.', 'Drag to move me. Right click: options.'],

    // the panel
    'panel.name': ['Mis consolas', 'My consoles'],
    'panel.focus': ['Modo concentración activo · Mis consolas', 'Focus mode is on · My consoles'],
    'panel.consoles': ['Consolas ({0})', 'Consoles ({0})'],
    'panel.news': ['Mientras no estabas', 'While you were away'],
    'panel.newsCount': ['Mientras no estabas ({0})', 'While you were away ({0})'],
    'panel.missed': ['Mientras no estabas: {0}', 'While you were away: {0}'],
    'panel.new1': ['{0} nueva', '{0} new'],
    'panel.newN': ['{0} nuevas', '{0} new'],
    'panel.close': ['Cerrar', 'Close'],
    'panel.memory': ['Solo en memoria: se borra al cerrar.', 'Only in memory: gone when closed.'],
    'panel.clear': ['Borrar historial', 'Clear history'],
    'panel.noNews': ['Nada nuevo por ahora.', 'Nothing new for now.'],
    'panel.noConsoles': ['Ninguna ha avisado todavía.', 'None has reported yet.'],
    'console': ['Consola', 'Console'],
    'row.go': ['Clic para ir a esta consola', 'Click to go to this console'],
    'row.lost': ['No sé dónde está esta consola', 'I don’t know where this console is'],
    'row.see': ['Clic para revisarla', 'Click to review it'],
    'row.helper': ['Sub-agente de esta consola', 'Sub-agent of this console'],
    'row.ago': ['{0} · hace {1}', '{0} · {1} ago'],
    'state.needs-you': ['Te necesita', 'Needs you'],
    'state.thinking': ['Pensando', 'Thinking'],
    'state.working': ['Trabajando', 'Working'],
    'state.done': ['Terminó', 'Finished'],
    'state.quiet': ['Sin señales', 'No signal'],
    'state.idle': ['Sin actividad', 'Idle'],
    'state.asking': ['Te necesita', 'Needs you'],
    'state.ended': ['Terminó', 'Finished'],
    'news.answered': ['Te necesitó', 'Needed you'],
    'news.ask': ['Te espera', 'Waiting for you'],
    'news.done': ['Terminó', 'Finished'],
    'news.fail1': ['Un fallo', 'One failure'],
    'news.failN': ['{0} fallos', '{0} failures'],
    'news.preview': ['Preview por revisar', 'Preview to review'],

    // the tray menu
    'menu.focus': ['Modo concentración', 'Focus mode'],
    'menu.mute': ['Silenciar', 'Mute'],
    'menu.helpers': ['Ver sub-agentes', 'Show sub-agents'],
    'menu.details': ['Mostrar detalles de las consolas', 'Show console details'],
    'menu.gravity': ['Caer al soltarlo', 'Fall when dropped'],
    'menu.connections': ['Conexiones', 'Connections'],
    'menu.connect': ['Conectar con {0}', 'Connect to {0}'],
    'menu.notFound': ['{0} (no encontrado)', '{0} (not found)'],
    'menu.start': ['Abrir con Windows', 'Open with Windows'],
    'menu.updates': ['Avisar de versiones nuevas (consulta GitHub)', 'Tell me about new versions (asks GitHub)'],
    'updates.get': ['Descargar la versión {0}', 'Get version {0}'],
    'updates.title': ['Hay una versión nueva: {0}', 'New version: {0}'],
    'updates.detail': ['Haz clic para abrir su página de descarga.', 'Click to open its download page.'],
    'updates.none': ['Ya tienes la versión más reciente. Te avisaré cuando haya otra.', 'You have the latest version. I will tell you when there is a new one.'],
    'updates.failed': ['No pude consultar las versiones ahora. Lo intentaré más tarde.', 'I could not check for versions now. I will try again later.'],
    'menu.auto': ['Automático', 'Automatic'],
    'menu.hide': ['Ocultar o mostrar', 'Hide or show'],
    'menu.corner': ['Volver a la esquina', 'Back to the corner'],
    'menu.quit': ['Salir', 'Quit'],

    // dialogs and start-up errors
    'connect.failed': ['No pude cambiar {0}', 'I could not change {0}'],
    'connect.unreadable': ['Su archivo de ajustes no se puede leer, así que no lo toqué.', 'Its settings file cannot be read, so I left it alone.'],
    'connect.notSaved': ['No se guardó el cambio.', 'The change was not saved.'],
    'connect.codex': ['Codex conectado', 'Codex connected'],
    'connect.codexStep': ['Falta un paso tuyo: abre Codex, escribe /hooks y confía en los de Ziiur DevTools.', 'One step left for you: open Codex, type /hooks and trust the ones from Ziiur DevTools.'],
    'subs.title': ['Para ver sub-agentes', 'To show sub-agents'],
    'subs.detail': ['Ziiur DevTools necesita agregar 2 avisos más a Claude Code (cuando empieza y cuando termina un sub-agente). Se guarda una copia antes, y solo se toca la sección de hooks.', 'Ziiur DevTools needs to add 2 more hooks to Claude Code (when a sub-agent starts and when it ends). A copy is saved first, and only the hooks section is touched.'],
    'subs.add': ['Agregar', 'Add'],
    'notNow': ['Ahora no', 'Not now'],
    'welcome.title': ['Bienvenido a Ziiur DevTools', 'Welcome to Ziiur DevTools'],
    'welcome.detail': ['Para avisarte, Ziiur DevTools necesita conectarse con {0}. Solo agrega sus avisos a la sección de hooks (guarda una copia antes) y se puede quitar desde el menú. Nada sale de tu PC.', 'To let you know when you are needed, Ziiur DevTools has to connect to {0}. It only adds its own hooks to the hooks section (saving a copy first), and you can remove them from the menu. Nothing leaves your PC.'],
    'welcome.connect': ['Conectar', 'Connect'],
    'welcome.start': ['Abrir Ziiur DevTools cuando inicie Windows', 'Open Ziiur DevTools when Windows starts'],
    'and': ['{0} y {1}', '{0} and {1}'],
    'start.title': ['¿Abrir Ziiur DevTools cuando inicie Windows?', 'Open Ziiur DevTools when Windows starts?'],
    'start.detail': ['Si el PC se apaga o se reinicia, Ziiur no vuelve por su cuenta. Puedes cambiarlo cuando quieras en el menú.', 'If the PC shuts down or restarts, Ziiur does not come back on its own. You can change this any time in the menu.'],
    'start.yes': ['Sí, abrirlo', 'Yes, open it'],
    'boot.title': ['No pude arrancar', 'I could not start'],
    'boot.port': ['El puerto {0} está ocupado; reintento solo', 'Port {0} is in use; I will keep trying'],
    'boot.server': ['Falló el servidor local; reintento solo', 'The local server failed; I will keep trying'],
  };

  let lang = 'es';

  // The owner's choice, or the language of Windows: Spanish if it is Spanish, English otherwise.
  function pickLang(choice, system = []) {
    if (LANGS.includes(choice)) return choice;
    return /^es\b/i.test(String(system[0] || '')) ? 'es' : 'en';
  }

  function setLang(next) {
    if (LANGS.includes(next)) lang = next;
  }

  function tr(key, ...values) {
    const text = TEXTS[key]?.[LANGS.indexOf(lang)] ?? '';
    return text.replace(/\{(\d)\}/g, (_m, i) => String(values[i] ?? ''));
  }

  const api = { TEXTS, LANGS, pickLang, setLang, tr };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.ZiiurTexts = api;
})();
