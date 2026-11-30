#!/usr/bin/env python3
"""Hulpstap (eenmalig, lokaal): eenrichtingstags van loopbare wegen uit PBF's halen voor een al bestaande extractie.
Nieuwe extracties (extraheer.py) nemen `oneway`, `oneway:foot` en `incline` zelf mee.
    python3 -I tools/alpen/eenrichting.py <uit.json> <pbf...>
"""
import json
import sys

import osmium

uit = {}
for pad in sys.argv[2:]:
    for o in osmium.FileProcessor(pad, osmium.osm.WAY).with_filter(osmium.filter.KeyFilter('oneway', 'oneway:foot', 'incline')):
        t = o.tags
        if 'highway' not in t:
            continue
        v = {k: t[k] for k in ('oneway', 'oneway:foot', 'incline') if k in t}
        if v:
            uit[o.id] = v
    print(pad, len(uit), flush=True)
json.dump(uit, open(sys.argv[1], 'w'))
