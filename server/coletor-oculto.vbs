' Roda o coletor uma vez, sem abrir janela. Usado pela tarefa "Alerta de Chuva - Coletor" do Agendador de Tarefas.
' A saída vai para data\avisos\coletor.log.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
pasta = fso.GetParentFolderName(WScript.ScriptFullName)
raiz = fso.GetParentFolderName(pasta)
If Not fso.FolderExists(raiz & "\data\avisos") Then fso.CreateFolder(raiz & "\data\avisos")
node = "C:\Program Files\nodejs\node.exe"
cmd = "cmd /c """"" & node & """ """ & pasta & "\coletor.js"" --uma-vez >> """ & raiz & "\data\avisos\coletor.log"" 2>&1"""
sh.Run cmd, 0, True
