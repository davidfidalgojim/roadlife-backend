export function readPort(
  value: string | undefined,
  fallback: number,
  variable: string,
): number {
  const port = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${variable} must be an integer from 1 to 65535.`);
  }
  return port;
}
