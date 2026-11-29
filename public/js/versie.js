// Release-ritueel (zoals Tarapp): bij elke release APP_VERSION ophogen, `CACHE` in sw.js
// naar `huttenkaart-v<APP_VERSION>` zetten en bovenaan CHANGELOG een regel toevoegen.
// tests/versie.test.mjs bewaakt dat ze gelijk zijn.
export const APP_VERSION = 1

export const CHANGELOG = [
  { v: 1, tekst: 'Eerste versie: kaart met via ferrata\'s en bergpaden, huttennetwerk, tochtgenerator, etappes met hoogteprofiel en GPX, voor Rosengarten en Dachstein. 🏔️' },
]
