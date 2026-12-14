import net from 'node:net';
/** Process-local safety fence, not an OS sandbox against malicious imported code.
 * This runner installs it before app imports. Only self-owned ephemeral IPv4
 * loopback HTTP listeners are allowed. Raw TCP also passes through this check.
 */
export function installNetworkFence() {
  const allowed = new Map<number, Set<string>>();
  const denied: { transport: string; reason: string }[] = [];
  const originalFetch = globalThis.fetch;
  const originalConnect = net.Socket.prototype.connect;
  const deny = (transport: string): never => { denied.push({transport,reason:'destination not owned/allowlisted by harness'}); throw new Error('Capacity harness blocked non-owned network destination'); };
  const portFor = (raw: unknown): number => {
    const options = (Array.isArray(raw) ? raw[0] : raw) as {host?:string; port?:number|string; path?:string} | undefined;
    if (!options || typeof options !== 'object' || options.host !== '127.0.0.1' || options.path) return deny('tcp');
    const port=Number(options.port); if(!allowed.has(port))return deny('tcp');return port;
  };
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    portFor(args[0]);
    return Reflect.apply(originalConnect,this,args);
  } as typeof originalConnect;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.username||url.password||url.search||!allowed.get(Number(url.port))?.has(url.pathname))return deny('fetch');
    return originalFetch(input,{...init,redirect:'error'});
  }) as typeof fetch;
  return {
    allow(port:number, paths:string[]) { if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid owned port');allowed.set(port,new Set(paths)); },
    denied,
    restore() {globalThis.fetch=originalFetch;net.Socket.prototype.connect=originalConnect;},
  };
}
