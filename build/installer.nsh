; VerseLuma installer pages: a branded welcome page, and a finish page that offers to start VerseLuma and to put a
; shortcut on the desktop (ticked by default).

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to VerseLuma"
  !define MUI_WELCOMEPAGE_TEXT "Beautiful Scripture, songs and slides for your church - on the projector, the stage screen and your livestream.$\r$\n$\r$\nThis will install VerseLuma ${VERSION} on this computer. It works offline, and your songs and services stay on this computer.$\r$\n$\r$\nClick Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function CreateDesktopShortcut
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
  FunctionEnd

  !define MUI_FINISHPAGE_TITLE "VerseLuma is ready"
  !define MUI_FINISHPAGE_TEXT "VerseLuma has been installed. Connect your projector, open VerseLuma and press Open projector.$\r$\n$\r$\nUser manual and free backgrounds: verseluma.com"
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_TEXT "Start VerseLuma now"
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_FINISHPAGE_SHOWREADME
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "Create a desktop shortcut"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION "CreateDesktopShortcut"
  !define MUI_FINISHPAGE_LINK "Visit verseluma.com"
  !define MUI_FINISHPAGE_LINK_LOCATION "https://verseluma.com"
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnInstall
  Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
!macroend
