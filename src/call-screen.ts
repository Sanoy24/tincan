import { Call } from "./call/call";
import { formatLink, type CallLink } from "./call/link";
import { toCaption } from "./call/protocol";
import { findLanguage, type Language } from "./languages";
import type { Signal } from "./call/signal";
import { Transcriber } from "./speech/transcriber";
import type { Utterance } from "./speech/utterances";
import { Voice } from "./speech/voice";
import { CaptionTranslator } from "./translate/translator";
import { CaptionView, TranscriptView } from "./ui/captions";
import { setUpControls } from "./ui/controls";
import { $ } from "./ui/dom";
import { drawLevel } from "./ui/level";
import { createStatus, type Status } from "./ui/status";

const captions = new CaptionView($("captions"));
const transcript = new TranscriptView($("transcript-lines"), $("transcript-empty"));

export interface CallOptions {
  link: CallLink;
  /** True for the person who opened someone else's link. */
  invited: boolean;
  language: Language;
  stream: MediaStream;
}

export function startCall({ link, invited, language, stream }: CallOptions): void {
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
  let translates = false;
  let theirs: Language | undefined;

  const microphone = createMicrophone(stream);
  const voice = new Voice();
  voice.onSpeaking = (speaking) => microphone.set({ hushed: speaking });
  const signals: Record<"own" | "their", Signal> = { own: "full", their: "full" };
  let stopTheirLevel = () => {};
  const showSignals = () => {
    $("call").dataset.signal = signals.their;
    status.set(
      "signal",
      signalMessage(signals.own, signals.their, voice.can(translates ? language.code : (theirs?.code ?? ""))),
    );
  };

  const call = new Call(link, { lang: language.code }, stream, {
    onJoin() {
      setWaiting(false);
      status.set("call", "");
    },
    onHello({ lang }) {
      theirs = findLanguage(lang)!;
      captions.reset(theirs.code, language.code);
      translator?.close();
      translates = false;
      translator = createTranslator(theirs, language, status, {
        onReady: () => (translates = true),
        onFinal: (text) => {
          if (signals.their === "text") voice.say(text, language.code);
        },
      });
    },
    onStream(remote) {
      $<HTMLVideoElement>("remote").srcObject = remote;
    },
    onCaption(caption) {
      captions.show(caption);
      if (caption.final) transcript.addRemote(caption.id, caption.text, theirs?.code ?? "");
      translator?.translate(caption);
      if (caption.final && !translates && signals.their === "text") voice.say(caption.text, theirs?.code ?? "");
    },
    onTheirSignal(signal) {
      signals.their = signal;
      stopTheirLevel();
      stopTheirLevel = () => {};
      const remote = $<HTMLVideoElement>("remote").srcObject;
      if (signal !== "full" && remote instanceof MediaStream && remote.getAudioTracks().length) {
        stopTheirLevel = drawLevel($<SVGPathElement>("their-level"), remote, () => (voice.speaking ? 0.7 : 0));
      }
      if (signal !== "text") voice.stop();
      showSignals();
    },
    onOwnSignal(signal) {
      signals.own = signal;
      showSignals();
    },
    onLeave() {
      translator?.close();
      translator = undefined;
      captions.reset();
      transcript.forgetPeer();
      voice.stop();
      stopTheirLevel();
      signals.own = signals.their = "full";
      showSignals();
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
    voice.hold(utterance.final);
    if (utterance.final) transcript.addOwn(utterance.text, language.code);
    call.sendCaption(toCaption(utterance));
  });
  setUpControls(stream, {
    onMicrophone(on) {
      microphone.set({ on });
      speech.setListening(on);
    },
    onLeave() {
      voice.stop();
      return call.leave();
    },
  });
}

/** The microphone is live when the person wants it to be and no synthetic voice is playing into it. */
function createMicrophone(stream: MediaStream) {
  const state = { on: true, hushed: false };
  return {
    set(change: Partial<typeof state>) {
      Object.assign(state, change);
      for (const track of stream.getAudioTracks()) track.enabled = state.on && !state.hushed;
    },
  };
}

function signalMessage(own: Signal, their: Signal, voiced: boolean): string {
  if (their === "text" && own === "text") return "Very weak connection. You're both talking through captions.";
  if (their === "text") return `Very weak connection. Their words arrive as text${voiced ? ", read out for you" : ""}.`;
  if (own === "text") return "Very weak connection. They get your words as text.";
  if (their === "voice") return "Weak connection. Their video is paused to keep the sound clear.";
  if (own === "voice") return "Weak connection. Your video is paused to keep your sound clear.";
  return "";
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

interface TranslatorHandlers {
  onReady(): void;
  onFinal(text: string): void;
}

function createTranslator(
  from: Language,
  to: Language,
  status: Status,
  handlers: TranslatorHandlers,
): CaptionTranslator {
  const translator = new CaptionTranslator(from.code, to.code);
  const button = $<HTMLButtonElement>("enable-translation");
  translator.onTranslated = (id, text, final) => {
    captions.translate(id, text);
    if (!final) return;
    transcript.translate(id, text, to.code);
    handlers.onFinal(text);
  };
  translator.onStatus = (state, progress = 0) => {
    button.hidden = state !== "needs-click";
    if (state === "ready") handlers.onReady();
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

let ownCaptionTimer: ReturnType<typeof setTimeout> | undefined;

function showOwnCaption(text: string): void {
  $("own-caption").textContent = text;
  clearTimeout(ownCaptionTimer);
  ownCaptionTimer = setTimeout(() => ($("own-caption").textContent = ""), 5_000);
}
