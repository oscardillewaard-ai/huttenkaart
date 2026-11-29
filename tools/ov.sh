#!/bin/bash
# gebruik: ov.sh <uitvoer> <query>
OV=${OVERPASS_URL:-https://maps.mail.ru/osm/tools/overpass/api/interpreter}
curl -s -m 280 -A "huttenkaart/0.1 (persoonlijk project)" --data-urlencode "data=$2" "$OV" -o "$1" -w "%{http_code} %{size_download}\n"
