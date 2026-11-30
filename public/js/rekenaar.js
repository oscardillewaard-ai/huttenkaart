// Praat met de worker; valt terug op rekenen in de hoofdthread als module-workers ontbreken.
import { Rekenkern } from './rekenkern.js'

const BASIS = new URL('../data/alpen/', import.meta.url)
const haal = async (pad) => {
  const res = await fetch(new URL(pad, BASIS))
  if (!res.ok) throw new Error(`${pad}: ${res.status}`)
  return res.json()
}

export function maakRekenaar() {
  let worker = null
  let kern = null
  let teller = 0
  const wacht = new Map()
  const naarHoofdthread = () => {
    worker = null
    kern = new Rekenkern(haal)
    for (const w of wacht.values()) w.opnieuw()
    wacht.clear()
  }
  try {
    worker = new Worker(new URL('./werker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      const w = wacht.get(data.id)
      if (!w) return
      wacht.delete(data.id)
      if (data.ok) w.ok(data.res)
      else w.nok(new Error(data.fout))
    }
    worker.onerror = (e) => {
      console.warn('Worker niet beschikbaar, reken in de hoofdthread', e.message)
      naarHoofdthread()
    }
  } catch {
    kern = new Rekenkern(haal)
  }
  const aanroep = (type, arg) =>
    new Promise((ok, nok) => {
      const viaKern = () => Promise.resolve().then(() => kern[type](arg)).then(ok, nok)
      if (kern) return viaKern()
      const id = ++teller
      wacht.set(id, { ok, nok, opnieuw: viaKern })
      worker.postMessage({ id, type, arg })
    })
  return {
    start: () => aanroep('start'),
    genereer: (a) => aanroep('genereer', a),
    bereken: (a) => aanroep('bereken', a),
  }
}
