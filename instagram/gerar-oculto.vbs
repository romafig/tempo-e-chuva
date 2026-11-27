' Gera o post do Instagram do dia, sem abrir janela. Usado pela tarefa "Tempo e Chuva - Instagram" do Agendador de Tarefas.
' A saída vai para instagram\gerar.log.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
pasta = fso.GetParentFolderName(WScript.ScriptFullName)
node = "C:\Program Files\nodejs\node.exe"
cmd = "cmd /c """"" & node & """ """ & pasta & "\gerar.js"" >> """ & pasta & "\gerar-saida.log"" 2>&1"""
sh.Run cmd, 0, True
