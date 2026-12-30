import { $ } from "./dom";

type StatusSlot = "call" | "speech" | "translation";
export interface Status {
  set(slot: StatusSlot, message: string): void;
}

export function createStatus(): Status {
  const slots: Record<StatusSlot, string> = { call: "", speech: "", translation: "" };
  return {
    set(slot, message) {
      slots[slot] = message;
      $("status").textContent = slots.call || slots.speech || slots.translation;
    },
  };
}
