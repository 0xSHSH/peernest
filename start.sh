#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p target/classes
javac --release 17 -d target/classes src/main/java/p2p/App.java
exec java -cp target/classes p2p.App
