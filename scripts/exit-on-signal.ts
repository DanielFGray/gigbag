/**
 * A signal ends a browser script whatever it is waiting for. Playwright's own handlers only ask the browser to close
 * and leave the process running, so a hung browser would outlive `timeout`; exiting takes the script's server with it
 * and makes Playwright kill the browser without waiting for it. `finally` blocks do not run on an exit, so `cleanup`
 * removes what must not stay behind.
 */
export function exitOnSignal(cleanup: () => void = () => {}): void {
  for (const [signal, code] of [
    ["SIGHUP", 129],
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const)
    process.on(signal, () => {
      cleanup()
      process.exit(code)
    })
}
