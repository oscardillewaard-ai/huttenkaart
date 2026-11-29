// Web Worker: zware berekeningen buiten de hoofdthread (module-worker).
import { Rekenkern } from './rekenkern.js'

const kern = new Rekenkern()
self.onmessage = ({ data }) => {
  const { id, type, arg } = data
  try {
    self.postMessage({ id, ok: true, res: kern[type](arg) })
  } catch (e) {
    self.postMessage({ id, ok: false, fout: String(e?.message || e) })
  }
}
