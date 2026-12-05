export function construirCsp(origenes: string[]) {
  const connectSrc = ["'self'", ...new Set(origenes.map((origen) => origen.replace(/\/+$/, '')))];
  return {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'https:'],
    fontSrc: ["'self'", 'data:'],
    connectSrc,
    upgradeInsecureRequests: [] as string[],
  };
}
