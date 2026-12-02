#!/usr/bin/env bash
# Copia el motor de Zaperoco a la función de Supabase (que se despliega sola, sin el resto del repo).
set -euo pipefail
cd "$(dirname "$0")/.."
cp zaperoco/motor.js supabase/functions/zaperoco/motor.js
cp zaperoco/domino.js supabase/functions/zaperoco/domino.js
echo "Motores copiados a supabase/functions/zaperoco/"
