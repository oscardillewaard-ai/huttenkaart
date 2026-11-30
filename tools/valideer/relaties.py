#!/usr/bin/env python3
"""Validatie: bewegwijzerde wandelroutes (route=hiking/foot) uit de PBF's, als referentie voor de router.
    python3 -I tools/valideer/relaties.py <uit.json> <pbf...>
Bewaart per relatie: id, naam, ref, network (iwn/nwn/rwn/lwn), osmc:symbol en de way-leden in volgorde.
Alleen internationale, nationale en regionale routes (iwn/nwn/rwn), plus bekende huttentochten op naam.
"""
import json
import re
import sys

import osmium

NAAM = re.compile(r'h[öo]henweg|alta via|tour du mont blanc|via alpina|adlerweg|grande randonn|\bGR ?\d|haute route|rundwanderweg|h[üu]ttentour|giro|trek', re.I)
uit = {}
for pad in sys.argv[2:]:
    for o in osmium.FileProcessor(pad, osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(('route', 'hiking'), ('route', 'foot'))):
        if o.id in uit:
            continue
        t = o.tags
        naam = t.get('name') or t.get('ref') or ''
        if t.get('network') not in ('iwn', 'nwn', 'rwn') and not NAAM.search(naam):
            continue
        uit[o.id] = {'id': o.id, 'naam': t.get('name'), 'ref': t.get('ref'), 'network': t.get('network'), 'osmc': t.get('osmc:symbol'),
                     'wegen': [m.ref for m in o.members if m.type == 'w'], 'sub': [m.ref for m in o.members if m.type == 'r']}
    print(pad, len(uit), flush=True)
json.dump(list(uit.values()), open(sys.argv[1], 'w'))
