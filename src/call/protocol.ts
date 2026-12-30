import { findLanguage } from "../languages";
import type { Utterance } from "../speech/utterances";
import type { Signal } from "./signal";

export type Hello = { lang: string };
export type Caption = { id: number; text: string; final: boolean };

const MAX_TEXT = 2_000;

/** Everything from the other side is untrusted, so check its shape before use. */
export function parseHello(data: unknown): Hello | undefined {
  if (!isRecord(data) || typeof data.lang !== "string" || !findLanguage(data.lang)) return undefined;
  return { lang: data.lang };
}

export function parseCaption(data: unknown): Caption | undefined {
  if (!isRecord(data)) return undefined;
  const { id, text, final } = data;
  if (!Number.isSafeInteger(id) || typeof text !== "string" || typeof final !== "boolean") return undefined;
  return { id: id as number, text: text.slice(0, MAX_TEXT), final };
}

export function parseSignal(data: unknown): Signal | undefined {
  return data === "full" || data === "voice" || data === "text" ? data : undefined;
}

export function parseCount(data: unknown): number | undefined {
  return Number.isSafeInteger(data) && (data as number) >= 0 ? (data as number) : undefined;
}

export const toCaption = ({ id, text, final }: Utterance): Caption => ({ id, text, final });

const isRecord = (data: unknown): data is Record<string, unknown> => typeof data === "object" && data !== null;
