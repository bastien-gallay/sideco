/**
 * Where a request came from, as its socket says it (T545): no header can say
 * it instead. The machine is its loopback; in a container, the host and the
 * tunnel arrive from the bridge's gateway, and are the public.
 */

const peers = new WeakMap<Request, string>();

/** Notes the address the socket of `request` came from, as Bun's `requestIP` gives it. */
export function heardFrom(request: Request, address: string | undefined): void {
  if (address !== undefined) peers.set(request, address);
}

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;

/** Whether `request` came from this machine's loopback; one no socket brought (built in memory) is the machine's. */
export function fromLoopback(request: Request): boolean {
  const address = peers.get(request);
  return address === undefined || LOOPBACK.test(address);
}
