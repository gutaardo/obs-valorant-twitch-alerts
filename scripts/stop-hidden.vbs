Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

ScriptDir = FSO.GetParentFolderName(WScript.ScriptFullName)
StopBat = ScriptDir & "\stop-server.bat"

' 0 = ventana completamente oculta, False = no esperar
WshShell.Run "cmd /c """ & StopBat & """", 0, False
