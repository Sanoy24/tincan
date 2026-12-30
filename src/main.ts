import "@fontsource-variable/rubik";
import { Call } from "./call/call";
import { createLink, formatLink, parseLink } from "./call/link";
import { toCaption } from "./call/protocol";
import { LANGUAGES, findLanguage, preferredLanguage, type Language } from "./languages";
import { Transcriber } from "./speech/transcriber";
import type { Utterance } from "./speech/utterances";
import { CaptionTranslator } from "./translate/translator";
import { CaptionView, TranscriptView } from "./ui/captions";
import { Crossing } from "./ui/crossing";
import { setIcon } from "./ui/icons";
import { drawLevel } from "./ui/level";

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

const LANGUAGE_KEY = "tincan.language";
const captions = new CaptionView($("captions"));
const transcript = new TranscriptView($("transcript-lines"), $("transcript-empty"));

const invited = parseLink(location.hash);
const link = invited ?? createLink();
const languageSelect = $<HTMLSelectElement>("language");
const joinButton = $<HTMLButtonElement>("join-button");

function setUpLobby(): void {
  const saved = findLanguage(localStorage.getItem(LANGUAGE_KEY) ?? "");
  const selected = saved ?? preferredLanguage(navigator.languages);
  for (const language of LANGUAGES) {
    const label = language.name === language.english ? language.name : `${language.name} (${language.english})`;
    languageSelect.add(new Option(label, language.code, false, language === selected));
  }
  if (invited) {
    $("join-title").textContent = "Someone is waiting to talk to you";
    joinButton.textContent = "Join the call";
  }
  const crossing = new Crossing($("phrase-you"), $("phrase-them"), selected);
  languageSelect.addEventListener("change", () => crossing.setLanguage(findLanguage(languageSelect.value)!));

  $<HTMLFormElement>("join").addEventListener("submit", async (event) => {
    event.preventDefault();
    const language = findLanguage(languageSelect.value)!;
    localStorage.setItem(LANGUAGE_KEY, language.code);
    joinButton.disabled = true;
    $("join-error").hidden = true;
    try {
      const stream = await openCamera();
      crossing.stop();
      startCall(language, stream);
    } catch (error) {
      $("join-error").textContent = mediaError(error);
      $("join-error").hidden = false;
      joinButton.disabled = false;
    }
  });
}

/** Camera and microphone, or just the microphone when there is no camera. */
async function openCamera(): Promise<MediaStream> {
  const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: { width: 1280, height: 720 } });
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") throw error;
    return navigator.mediaDevices.getUserMedia({ audio });
  }
}

function mediaError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "Tincan needs your microphone and camera. Allow them in the address bar, then try again.";
  if (name === "NotFoundError") return "No microphone found. Plug one in, then try again.";
  if (name === "NotReadableError") return "Another app is using your microphone. Close it, then try again.";
  return "Could not open your microphone.";
}

function startCall(language: Language, stream: MediaStream): void {
  $("lobby").hidden = true;
  $("call").hidden = false;
  history.replaceState(null, "", formatLink(link));

  const status = createStatus();
  $<HTMLVideoElement>("self").srcObject = stream;
  $<HTMLInputElement>("link").value = location.href;
  if (invited) $("waiting-title").textContent = "Connecting. If they left, send them this link again";
  let stopLevel = drawLevel($<SVGPathElement>("level"), stream);
  const setWaiting = (waiting: boolean) => {
    $("call").dataset.state = waiting ? "waiting" : "talking";
    $("waiting").hidden = !waiting;
    stopLevel();
    if (waiting) stopLevel = drawLevel($<SVGPathElement>("level"), stream);
  };

  let translator: CaptionTranslator | undefined;
  let theirs: Language | undefined;

  const call = new Call(link, { lang: language.code }, stream, {
    onJoin() {
      setWaiting(false);
      status.set("call", "");
    },
    onHello({ lang }) {
      theirs = findLanguage(lang)!;
      captions.reset(theirs.code, language.code);
      translator?.close();
      translator = createTranslator(theirs, language, status);
    },
    onStream(remote) {
      $<HTMLVideoElement>("remote").srcObject = remote;
    },
    onCaption(caption) {
      captions.show(caption);
      if (caption.final) transcript.addRemote(caption.id, caption.text, theirs?.code ?? "");
      translator?.translate(caption);
    },
    onLeave() {
      translator?.close();
      translator = undefined;
      captions.reset();
      transcript.forgetPeer();
      $<HTMLVideoElement>("remote").srcObject = null;
      $("enable-translation").hidden = true;
      $("waiting-title").textContent = "They left. This link still works if they want to come back";
      setWaiting(true);
      status.set("translation", "");
    },
    onBusy() {
      $("waiting-title").textContent = "This call already has two people. You'll join if one leaves";
      setWaiting(true);
    },
    onError: (message) => status.set("call", message),
  });

  const speech = startSpeech(language, stream, status, (utterance) => {
    showOwnCaption(utterance.text);
    if (utterance.final) transcript.addOwn(utterance.text, language.code);
    call.sendCaption(toCaption(utterance));
  });
  setUpControls(stream, call, speech);
}

interface Speech {
  setListening(on: boolean): void;
}

function startSpeech(
  language: Language,
  stream: MediaStream,
  status: Status,
  onUtterance: (utterance: Utterance) => void,
): Speech {
  let transcriber: Transcriber | undefined;
  let listening = true;
  const loading = `Getting ${language.english} captions ready`;
  status.set("speech", `${loading}…`);

  Transcriber.load(language, (loaded, total) => {
    status.set("speech", `${loading}, ${Math.round((loaded / total) * 100)}%`);
  })
    .then(async (loaded) => {
      loaded.onUtterance = onUtterance;
      loaded.onError = () => status.set("speech", "Captions stopped working. Reload the page to bring them back.");
      await loaded.listen(stream);
      transcriber = loaded;
      if (!listening) loaded.pause();
      status.set("speech", "");
    })
    .catch((error: unknown) => {
      console.error(error);
      status.set("speech", "Your captions could not start. The call still works; reload to try again.");
    });

  return {
    setListening(on) {
      listening = on;
      if (on) transcriber?.resume();
      else transcriber?.pause();
    },
  };
}

function createTranslator(from: Language, to: Language, status: Status): CaptionTranslator {
  const translator = new CaptionTranslator(from.code, to.code);
  const button = $<HTMLButtonElement>("enable-translation");
  translator.onTranslated = (id, text, final) => {
    captions.translate(id, text);
    if (final) transcript.translate(id, text, to.code);
  };
  translator.onStatus = (state, progress = 0) => {
    button.hidden = state !== "needs-click";
    const messages = {
      "same-language": "",
      ready: "",
      "needs-click": "",
      downloading: `Getting ${from.english} to ${to.english} translation, ${Math.round(progress * 100)}%`,
      unsupported: `This browser can't translate ${from.english}, so captions stay as spoken. Desktop Chrome can.`,
    };
    status.set("translation", messages[state]);
  };
  button.textContent = `Translate ${from.english} to ${to.english}`;
  button.onclick = () => void translator.start();
  void translator.start();
  return translator;
}

type StatusSlot = "call" | "speech" | "translation";
interface Status {
  set(slot: StatusSlot, message: string): void;
}

function createStatus(): Status {
  const slots: Record<StatusSlot, string> = { call: "", speech: "", translation: "" };
  return {
    set(slot, message) {
      slots[slot] = message;
      $("status").textContent = slots.call || slots.speech || slots.translation;
    },
  };
}

let ownCaptionTimer: ReturnType<typeof setTimeout> | undefined;

function showOwnCaption(text: string): void {
  $("own-caption").textContent = text;
  clearTimeout(ownCaptionTimer);
  ownCaptionTimer = setTimeout(() => ($("own-caption").textContent = ""), 5_000);
}

function setUpControls(stream: MediaStream, call: Call, speech: Speech): void {
  type Look = [icon: Parameters<typeof setIcon>[1], label: string];
  const toggle = (id: string, tracks: MediaStreamTrack[], on: Look, off: Look, after?: (on: boolean) => void) => {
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
      for (const track of tracks) track.enabled = active;
      show();
      after?.(active);
    };
  };
  toggle("mic", stream.getAudioTracks(), ["mic", "Mute"], ["micOff", "Unmute"], (on) => speech.setListening(on));
  toggle("camera", stream.getVideoTracks(), ["camera", "Turn camera off"], ["cameraOff", "Turn camera on"]);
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
    await call.leave();
    location.assign(location.pathname);
  };
}

setUpLobby();
