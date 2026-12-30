import "@fontsource-variable/rubik";
import { startCall } from "./call-screen";
import { createLink, parseLink } from "./call/link";
import { LANGUAGES, findLanguage, preferredLanguage } from "./languages";
import { mediaError, openCamera } from "./media";
import { Crossing } from "./ui/crossing";
import { $ } from "./ui/dom";

const LANGUAGE_KEY = "tincan.language";

const invited = parseLink(location.hash);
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
      startCall({ link: invited ?? createLink(), invited: invited !== undefined, language, stream });
    } catch (error) {
      $("join-error").textContent = mediaError(error);
      $("join-error").hidden = false;
      joinButton.disabled = false;
    }
  });
}

setUpLobby();
