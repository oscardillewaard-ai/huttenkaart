// Iconen opnieuw genereren: node scripts/gen-icons.mjs  (zoals Tarapp: via sharp)
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
const svg = await readFile(new URL('./icon.svg', import.meta.url))
for (const [naam, px] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  await sharp(svg, { density: 300 }).resize(px, px).png({ palette: true }).toFile(new URL(`../public/icons/${naam}.png`, import.meta.url).pathname)
}
console.log('iconen klaar')
