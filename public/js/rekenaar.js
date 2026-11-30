// Praat met de worker; valt terug op rekenen in de hoofdthread als module-workers ontbreken.
import { Rekenkern } from './rekenkern.js'

export function maakRekenaar() {
  let worker = null
  let kern = null
  let laadArg = null
  let teller = 0
  const wacht = new Map()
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
      // Worker kan niet starten (bijv. oude browser): voortaan in de hoofdthread.
      console.warn('Worker niet beschikbaar, reken in de hoofdthread', e.message)
      worker = null
      kern = new Rekenkern()
      if (laadArg) kern.laad(laadArg)
      for (const w of wacht.values()) w.nok(new Error('worker-fout'))
      wacht.clear()
    }
  } catch {
    kern = new Rekenkern()
  }
  const aanroep = (type, arg) =>
    new Promise((ok, nok) => {
      if (kern) {
        try { queueMicrotask(() => { try { ok(kern[type](arg)) } catch (e) { nok(e) } }) } catch (e) { nok(e) }
        return
      }
      const id = ++teller
      wacht.set(id, { ok, nok })
      worker.postMessage({ id, type, arg })
    })
  return {
    laad: (arg) => { laadArg = arg; return aanroep('laad', arg) },
    heropen: () => (laadArg ? aanroep('laad', laadArg) : null),
    graden: (a) => { if (laadArg) laadArg.graden = a; return aanroep('graden', a) },
    netwerk: (a) => aanroep('netwerk', a),
    bereik: (a) => aanroep('bereik', a),
    dagtochten: (a) => aanroep('dagtochten', a),
    genereer: (a) => aanroep('genereer', a),
  }
}
