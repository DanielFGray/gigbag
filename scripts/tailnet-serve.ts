/**
 * Puts a server on this machine on the tailnet over HTTPS until Ctrl-C: `tailscale serve` prints the address and
 * takes it down on exit.
 */
export async function serveOnTailnet(server: { readonly port: number | undefined; stop(force: boolean): unknown }) {
  const proxy = Bun.spawn(["tailscale", "serve", `--https=${server.port}`, `http://127.0.0.1:${server.port}`], {
    stdout: "inherit",
    stderr: "inherit",
  })
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => proxy.kill())
  const code = await proxy.exited
  void server.stop(true)
  // Stopping is how a session ends; only a proxy that gave up by itself is a failure.
  process.exitCode = proxy.killed ? 0 : code
}
