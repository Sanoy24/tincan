/** A call lives in the URL fragment, which browsers never send to a server: `#<room>.<key>`. */
export interface CallLink {
  room: string;
  /** Encrypts the handshake that passes through public relays. */
  key: string;
}

const PATTERN = /^#([\w-]{11})\.([\w-]{22})$/;

function randomToken(bytes: number): string {
  const binary = String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export const createLink = (): CallLink => ({ room: randomToken(8), key: randomToken(16) });

export function parseLink(hash: string): CallLink | undefined {
  const match = PATTERN.exec(hash);
  return match ? { room: match[1]!, key: match[2]! } : undefined;
}

export const formatLink = ({ room, key }: CallLink): string => `#${room}.${key}`;
