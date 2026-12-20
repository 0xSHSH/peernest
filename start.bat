@echo off
cd /d "%~dp0"
if not exist target\classes mkdir target\classes
javac --release 17 -d target\classes src\main\java\p2p\App.java || exit /b 1
java -cp target\classes p2p.App
