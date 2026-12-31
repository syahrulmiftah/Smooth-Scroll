; Closes the app before its files are replaced or removed.
;
; This takes the place of electron-builder's own check, which doesn't notice the app when
; exactly one process of it runs. That is the case when an AI app is connected and the
; window is closed: the update then failed, because the files were in use.

; $R0 is 0 when the app is running for this user.
!macro findApp
  nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FI "USERNAME eq %USERNAME%" /FO CSV /NH | "$SYSDIR\find.exe" /I "${APP_EXECUTABLE_FILENAME}"`
  Pop $R0
!macroend

!macro customCheckAppRunning
  !insertmacro findApp
  ${if} $R0 == 0
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK closeApp
    Quit

    closeApp:
    DetailPrint "$(appClosing)"
    StrCpy $R1 0

    closeAgain:
    IntOp $R1 $R1 + 1
    ; With everything it started, such as a recording. Unfinished videos stay in the queue.
    nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}" /FI "USERNAME eq %USERNAME%"`
    Pop $R0
    Sleep 700
    !insertmacro findApp
    ${if} $R0 == 0
      IntCmp $R1 5 0 closeAgain
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY closeAgain
      Quit
    ${endIf}
  ${endIf}
!macroend
