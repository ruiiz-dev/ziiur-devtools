!macro customUnInstall
  ; Only when the owner removes Ziiur. An update also runs this uninstaller and must keep
  ; the hooks, the start with Windows and the settings.
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quitar-todo'
  ${endIf}
!macroend
