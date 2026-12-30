/**
 * A signal ends a browser script or browser test whatever it is waiting for. Playwright's own handlers only ask the
 * browser to close and leave the process running, so a hung browser would outlive `timeout`; exiting takes the
 * process's server with it and makes Playwright kill the browser without waiting for it. `finally` blocks do not run
 * on an exit, so `cleanup` removes what must not stay behind. A test calls the returned function when it ends: the
 * test files after it share its process.
 */
export function exitOnSignal(cleanup: () => void = () => {}): () => void {
  const removers = (
    [
      ["SIGHUP", 129],
      ["SIGINT", 130],
      ["SIGTERM", 143],
    ] as const
  ).map(([signal, code]) => {
    const listener = () => {
      cleanup()
      process.exit(code)
    }
    process.on(signal, listener)
    return () => process.off(signal, listener)
  })
  return () => removers.forEach((remove) => remove())
}
