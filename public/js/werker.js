// Web Worker: zware berekeningen buiten de hoofdthread (module-worker). Data staat in ../data/alpen/.
import { Rekenkern } from './rekenkern.js'

const BASIS = new URL('../data/alpen/', import.meta.url)
const kern = new Rekenkern(async (pad) => {
  const res = await fetch(new URL(pad, BASIS))
  if (!res.ok) throw new Error(`${pad}: ${res.status}`)
  return res.json()
})

self.onmessage = async ({ data }) => {
  const { id, type, arg } = data
  try {
    self.postMessage({ id, ok: true, res: await kern[type](arg) })
  } catch (e) {
    self.postMessage({ id, ok: false, fout: String(e?.message || e) })
  }
}
