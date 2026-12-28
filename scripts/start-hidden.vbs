Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

ScriptDir = FSO.GetParentFolderName(WScript.ScriptFullName)
ProjectDir = FSO.GetParentFolderName(ScriptDir)

' Pequena espera para evitar colision con stop-hidden.vbs al pulsar Recargar en OBS
WScript.Sleep 800

WshShell.CurrentDirectory = ProjectDir
' 0 = ventana completamente oculta, False = no esperar a que termine
WshShell.Run "cmd /c node server.js >> server.log 2>&1", 0, False
