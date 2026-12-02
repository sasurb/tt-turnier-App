@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\bin\java.exe" (
  echo Java-Laufzeit fehlt. Bitte das gesamte ZIP entpacken.
  pause
  exit /b 1
)
if not exist "www\index.html" (
  echo Web-App fehlt. Bitte das gesamte ZIP entpacken.
  pause
  exit /b 1
)
echo TT-GPT-Zentrale - lokaler Turnierserver
echo Nur in einem vertrauenswuerdigen privaten WLAN starten.
echo Die ausgegebene Adresse "Am Geraet selbst oeffnen" am Laptop im Browser aufrufen.
echo Beenden mit Strg+C. Daten bleiben im Ordner gpt-zentrale-daten.
"runtime\bin\java.exe" -jar "kern.jar" --app "www" --daten "gpt-zentrale-daten" --port 8080
pause
