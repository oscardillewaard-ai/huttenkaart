// Boeken: per hut het boekingssysteem, de juiste link en de reserveringstijdlijn. Puur (geen DOM, geen netwerk).
// Bronnen, in deze volgorde: (1) de eigen bijgehouden lijst public/data/boeking.json (handmatig, met
// "laatst gecheckt"), (2) de maandelijkse automatische verrijking uit open bronnen (OSM-contact en
// `reservation`-tag, Wikidata-clubpagina's), (3) niets: dan zeggen we eerlijk dat het onbekend is.
// Nooit gescrapete gegevens van hut-reservation.org of andere gesloten bronnen.

const CLUBPAGINA = {
  dav: (id) => `https://www.alpenvereinaktiv.com/de/wd/${encodeURIComponent(id)}`,
  oeav: (id) => `https://www.alpenverein.at/huetten/index.php?huette_nr=${encodeURIComponent(id)}`,
  sac: (id) => `https://sac-cas.ch/de/huetten-und-touren/tourenportal/${encodeURIComponent(id)}/`,
  rf: (id) => `https://www.refuges.info/point/${encodeURIComponent(id)}`,
}

const RESERVERING = { required: 'reserveren verplicht', recommended: 'reserveren aangeraden', yes: 'reserveren mogelijk', no: 'niet te reserveren', only: 'alleen met reservering' }

/**
 * @param {object} hut      record uit hutten.json
 * @param {object} lijst    public/data/boeking.json
 * @param {string} gebouwd  datum van de data (voor "laatst gecheckt" bij automatische gegevens)
 */
export function boekingInfo(hut, lijst, gebouwd) {
  const eigen = lijst?.hutten?.[hut.id] || (hut.wikidata && lijst?.hutten?.[hut.wikidata]) || null
  const links = []
  let systeem = null
  if (eigen?.systeem) {
    const s = lijst.systemen?.[eigen.systeem]
    systeem = s?.naam || eigen.systeem
    if (eigen.systeem === 'hut-reservation' && eigen.hrId && s?.deeplink) links.push({ tekst: 'Boek op hut-reservation.org', url: s.deeplink.replace('{hrId}', encodeURIComponent(eigen.hrId)), soort: 'boek' })
    else if (s?.url && !eigen.url) links.push({ tekst: s.naam, url: s.url, soort: 'boek' })
  }
  if (eigen?.url) links.push({ tekst: 'Boekingspagina', url: eigen.url, soort: 'boek' })
  const c = hut.contact || {}
  if (c.web) links.push({ tekst: 'Website van de hut', url: c.web.startsWith('http') ? c.web : `https://${c.web}`, soort: 'web' })
  if (hut.avId?.dav) links.push({ tekst: 'Alpenverein-hutpagina', url: CLUBPAGINA.dav(hut.avId.dav), soort: 'club' })
  else if (hut.avId?.oeav) links.push({ tekst: 'ÖAV-hutpagina', url: CLUBPAGINA.oeav(hut.avId.oeav), soort: 'club' })
  if (hut.sacId) links.push({ tekst: 'SAC-hutpagina', url: CLUBPAGINA.sac(hut.sacId), soort: 'club' })
  if (hut.refugesInfo) links.push({ tekst: 'refuges.info', url: CLUBPAGINA.rf(hut.refugesInfo), soort: 'club' })
  if (!systeem) {
    if (['SAC', 'DAV', 'ÖAV', 'AVS'].includes(hut.club)) systeem = 'Waarschijnlijk hut-reservation.org of de hutwebsite (clubhut; niet bevestigd)'
    else if (hut.club === 'FFCAM') systeem = 'Waarschijnlijk de FFCAM-centrale (niet bevestigd)'
    else if (c.web) systeem = 'Website van de hut'
    else if (c.tel || c.mail) systeem = 'Telefonisch of per e-mail'
  }
  return {
    systeem: systeem || 'onbekend',
    links,
    tel: c.tel || null,
    mail: c.mail || null,
    reservering: hut.reservering ? RESERVERING[hut.reservering] || hut.reservering : null,
    boekingVanaf: eigen?.boekingVanaf || null,
    prijsHP: eigen?.prijsHP ?? null,
    prijsHPLid: eigen?.prijsHPLid ?? null,
    valuta: eigen?.valuta || (hut.land === 'CH' ? 'CHF' : 'EUR'),
    opmerking: eigen?.opmerking || null,
    bron: eigen ? { soort: 'eigen lijst', laatstGecheckt: eigen.laatstGecheckt || null, waar: eigen.bron || null } : { soort: 'open bronnen (OSM, Wikidata)', laatstGecheckt: gebouwd },
    zoek: `https://duckduckgo.com/?q=${encodeURIComponent(`${hut.naam} reservierung`)}`,
  }
}

const dagen = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

/**
 * Reserveringstijdlijn voor een tocht: per nacht de hut, de datum, wanneer boeken kan (als bekend) en een
 * advies. Het advies is een ERVARINGSREGEL (geen data): populaire hutten in juli–begin september zijn
 * maanden vooraf vol; boek zodra het kan.
 */
export function tijdlijn(hutten, lijst, startDatum, gebouwd, vandaag = new Date().toISOString().slice(0, 10)) {
  const rijen = hutten.map((h, i) => {
    const info = boekingInfo(h, lijst, gebouwd)
    const nacht = startDatum ? dagen(startDatum, i) : null
    const maand = nacht ? Number(nacht.slice(5, 7)) : null
    const hoogseizoen = maand && maand >= 7 && maand <= 9
    const adviesDatum = nacht ? dagen(nacht, hoogseizoen ? -150 : -60) : null
    return {
      hut: h, nacht, info,
      boekVanaf: info.boekingVanaf,
      advies: nacht ? (adviesDatum < vandaag ? 'Zo snel mogelijk boeken' : `Uiterlijk rond ${adviesDatum} boeken`) : 'Kies een periode voor een tijdlijn',
      adviesSoort: 'ervaringsregel',
    }
  })
  return rijen
}
