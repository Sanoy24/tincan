import { Call } from "./call/call";
import { formatLink, type CallLink } from "./call/link";
import { toCaption } from "./call/protocol";
import { findLanguage, type Language } from "./languages";
import { Transcriber } from "./speech/transcriber";
import type { Utterance } from "./speech/utterances";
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
  setUpControls(stream, {
    onMicrophone: (on) => speech.setListening(on),
    onLeave: () => call.leave(),
  });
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

let ownCaptionTimer: ReturnType<typeof setTimeout> | undefined;

function showOwnCaption(text: string): void {
  $("own-caption").textContent = text;
  clearTimeout(ownCaptionTimer);
  ownCaptionTimer = setTimeout(() => ($("own-caption").textContent = ""), 5_000);
}
