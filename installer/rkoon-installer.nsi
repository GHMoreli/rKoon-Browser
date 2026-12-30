; rKoon & DarKoon Browser — Official NSIS Installer Script (Windows x64)
; Build with: makensis installer/rkoon-installer.nsi

!define APP_NAME "rKoon Browser"
!define APP_VERSION "1.2.1"
!define APP_PUBLISHER "rKoon Project"
!define INSTALL_SUBDIR "rKoon Browser"
!define ICON_PATH "..\assets\rkoon.ico"
!define PB_ICON_PATH "..\assets\pbmode.ico"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "..\dist\rKoon-NSIS-Setup-v${APP_VERSION}-x64.exe"
InstallDir "$LOCALAPPDATA\${INSTALL_SUBDIR}"
RequestExecutionLevel user
SetCompressor /SOLID lzma

Icon "${ICON_PATH}"
UninstallIcon "${ICON_PATH}"

Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section "rKoon Browser Core" SecCore
  SectionIn RO
  SetOutPath "$INSTDIR"
  File "..\dist\launchers\rKoonLauncher.exe"
  File "..\dist\launchers\DarKoonLauncher.exe"

  SetOutPath "$INSTDIR\assets"
  File "..\assets\rkoon.ico"
  File "..\assets\pbmode.ico"

  SetOutPath "$INSTDIR\scripts"
  File "..\scripts\vault_crypto.py"
  File "..\scripts\launch_darkoon.py"

  SetOutPath "$INSTDIR\docs"
  File /r "..\docs\*.*"

  CreateShortcut "$DESKTOP\rKoon.lnk" "$INSTDIR\rKoonLauncher.exe" "" "$INSTDIR\assets\rkoon.ico" 0
  CreateShortcut "$SMPROGRAMS\rKoon.lnk" "$INSTDIR\rKoonLauncher.exe" "" "$INSTDIR\assets\rkoon.ico" 0
  CreateShortcut "$DESKTOP\DarKoon.lnk" "$INSTDIR\DarKoonLauncher.exe" "" "$INSTDIR\assets\pbmode.ico" 0
  CreateShortcut "$SMPROGRAMS\DarKoon.lnk" "$INSTDIR\DarKoonLauncher.exe" "" "$INSTDIR\assets\pbmode.ico" 0

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\rKoonBrowser" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\rKoonBrowser" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\rKoonBrowser" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\rKoonBrowser" "DisplayIcon" "$INSTDIR\assets\rkoon.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\rKoonBrowser" "UninstallString" "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\rKoon.lnk"
  Delete "$DESKTOP\DarKoon.lnk"
  Delete "$SMPROGRAMS\rKoon.lnk"
  Delete "$SMPROGRAMS\DarKoon.lnk"
  Delete "$INSTDIR\rKoonLauncher.exe"
  Delete "$INSTDIR\DarKoonLauncher.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\scripts"
  RMDir /r "$INSTDIR\assets"
  RMDir /r "$INSTDIR\docs"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\rKoonBrowser"
SectionEnd
