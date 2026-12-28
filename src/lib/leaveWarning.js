// An AI reply is only kept once it reaches the page, so leaving while one is being made loses it. This asks the browser to
// check with the student first. iPhone Safari ignores it.
let waiting = 0
const ask = e => { e.preventDefault(); e.returnValue = '' }

/** Wraps an async function so the browser warns about leaving until it finishes. */
export const warnOnLeave = work => async (...args) => {
  if (++waiting === 1) globalThis.window?.addEventListener('beforeunload', ask)
  try {
    return await work(...args)
  } finally {
    if (--waiting === 0) globalThis.window?.removeEventListener('beforeunload', ask)
  }
}
