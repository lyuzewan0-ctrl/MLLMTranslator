; Keep electron-builder's complete language list and native MUI dialog.
; Store the choice alongside InstallLocation in the active installation scope.
!define MUI_LANGDLL_ALLLANGUAGES

!macro readSetupLanguage
  ReadRegStr $R8 HKCU "${INSTALL_REGISTRY_KEY}" "InstallerLanguage"
  ${If} $R8 == ""
    ReadRegStr $R8 HKLM "${INSTALL_REGISTRY_KEY}" "InstallerLanguage"
  ${EndIf}
  ${If} $R8 != ""
    StrCpy $LANGUAGE $R8
  ${EndIf}
!macroend

!macro preInit
  ; Wrap the stock selector so the elevated child inherits the outer choice.
  !ifdef DISPLAY_LANG_SELECTOR
    !undef DISPLAY_LANG_SELECTOR
    !ifndef BUILD_UNINSTALLER
      ${If} ${UAC_IsInnerInstance}
        !insertmacro UAC_AsUser_GetGlobalVar $LANGUAGE
      ${Else}
        SetRegView 64
        !insertmacro readSetupLanguage
        !insertmacro MUI_LANGDLL_DISPLAY
      ${EndIf}
    !endif
  !endif
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "InstallerLanguage" "$LANGUAGE"
!macroend

!macro customUnInit
  !insertmacro readSetupLanguage
!macroend
