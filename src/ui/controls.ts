import { $ } from "./dom";
import { setIcon } from "./icons";

export interface ControlHandlers {
  onMicrophone(on: boolean): void;
  onLeave(): Promise<void>;
}

export function setUpControls(stream: MediaStream, handlers: ControlHandlers): void {
  type Look = [icon: Parameters<typeof setIcon>[1], label: string];
  const toggle = (id: string, tracks: MediaStreamTrack[], on: Look, off: Look, apply: (on: boolean) => void) => {
    const button = $<HTMLButtonElement>(id);
    let active = tracks.length > 0;
    const show = () => {
      setIcon(button, ...(active ? on : off));
      button.classList.toggle("off", !active);
    };
    show();
    button.disabled = !tracks.length;
    button.onclick = () => {
      active = !active;
      apply(active);
      show();
    };
  };
  toggle("mic", stream.getAudioTracks(), ["mic", "Mute"], ["micOff", "Unmute"], handlers.onMicrophone);
  toggle("camera", stream.getVideoTracks(), ["camera", "Turn camera off"], ["cameraOff", "Turn camera on"], (on) => {
    for (const track of stream.getVideoTracks()) track.enabled = on;
  });
  setIcon($("transcript-toggle"), "transcript", "Transcript");
  setIcon($("leave"), "leave", "Leave");

  $("transcript-toggle").onclick = () => {
    const panel = $("transcript");
    panel.hidden = !panel.hidden;
    $("call").classList.toggle("with-transcript", !panel.hidden);
    $("transcript-toggle").setAttribute("aria-expanded", String(!panel.hidden));
  };

  $("copy").onclick = async () => {
    const input = $<HTMLInputElement>("link");
    try {
      await navigator.clipboard.writeText(input.value);
      $("copy").textContent = "Copied";
      setTimeout(() => ($("copy").textContent = "Copy link"), 2_000);
    } catch {
      input.select();
    }
  };

  $("leave").onclick = async () => {
    for (const track of stream.getTracks()) track.stop();
    await handlers.onLeave();
    location.assign(location.pathname);
  };
}
