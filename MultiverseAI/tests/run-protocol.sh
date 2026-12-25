#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
javac -encoding UTF-8 -d "$tmp" app/src/main/java/com/multiverse/connect/MeshProtocol.java tests/MeshProtocolTest.java
java -cp "$tmp" com.multiverse.connect.MeshProtocolTest
