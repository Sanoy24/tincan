export interface Language {
  /** BCP 47 code. The translator takes it as is. */
  code: string;
  /** The language's name for itself. */
  name: string;
  english: string;
  /** TinyASR model pack that recognizes it. */
  pack: string;
  /** TinyASR's own code, where it differs from `code`. */
  asr?: string;
}

/** Languages covered by both TinyASR and Chrome's Translator API. */
export const LANGUAGES: readonly Language[] = [
  { code: "ar", name: "العربية", english: "Arabic", pack: "ar" },
  { code: "bg", name: "Български", english: "Bulgarian", pack: "bg-sr-hr-bs-sl-mk" },
  { code: "bn", name: "বাংলা", english: "Bengali", pack: "bn" },
  { code: "cs", name: "Čeština", english: "Czech", pack: "pl-cs-sk" },
  { code: "da", name: "Dansk", english: "Danish", pack: "nl-sv-no-da-is-af" },
  { code: "de", name: "Deutsch", english: "German", pack: "fr-de" },
  { code: "el", name: "Ελληνικά", english: "Greek", pack: "el" },
  { code: "en", name: "English", english: "English", pack: "en-ru-uk" },
  { code: "es", name: "Español", english: "Spanish", pack: "en-es-it-pt" },
  { code: "fi", name: "Suomi", english: "Finnish", pack: "hu-fi-et" },
  { code: "fr", name: "Français", english: "French", pack: "fr-de" },
  { code: "he", name: "עברית", english: "Hebrew", pack: "he" },
  { code: "hi", name: "हिन्दी", english: "Hindi", pack: "hi-mr-ur" },
  { code: "hr", name: "Hrvatski", english: "Croatian", pack: "bg-sr-hr-bs-sl-mk" },
  { code: "hu", name: "Magyar", english: "Hungarian", pack: "hu-fi-et" },
  { code: "id", name: "Bahasa Indonesia", english: "Indonesian", pack: "id-ms" },
  { code: "it", name: "Italiano", english: "Italian", pack: "en-es-it-pt" },
  { code: "ja", name: "日本語", english: "Japanese", pack: "ja" },
  { code: "kn", name: "ಕನ್ನಡ", english: "Kannada", pack: "ta-te-kn-ml" },
  { code: "ko", name: "한국어", english: "Korean", pack: "ko" },
  { code: "lt", name: "Lietuvių", english: "Lithuanian", pack: "lt-lv" },
  { code: "mr", name: "मराठी", english: "Marathi", pack: "hi-mr-ur" },
  { code: "nl", name: "Nederlands", english: "Dutch", pack: "nl-sv-no-da-is-af" },
  { code: "no", name: "Norsk", english: "Norwegian", pack: "nl-sv-no-da-is-af", asr: "no-Bokmål" },
  { code: "pl", name: "Polski", english: "Polish", pack: "pl-cs-sk" },
  { code: "pt", name: "Português", english: "Portuguese", pack: "en-es-it-pt" },
  { code: "ro", name: "Română", english: "Romanian", pack: "ro-sq" },
  { code: "ru", name: "Русский", english: "Russian", pack: "en-ru-uk" },
  { code: "sk", name: "Slovenčina", english: "Slovak", pack: "pl-cs-sk" },
  { code: "sl", name: "Slovenščina", english: "Slovenian", pack: "bg-sr-hr-bs-sl-mk" },
  { code: "sv", name: "Svenska", english: "Swedish", pack: "nl-sv-no-da-is-af" },
  { code: "ta", name: "தமிழ்", english: "Tamil", pack: "ta-te-kn-ml" },
  { code: "te", name: "తెలుగు", english: "Telugu", pack: "ta-te-kn-ml" },
  { code: "th", name: "ไทย", english: "Thai", pack: "th-lo" },
  { code: "tr", name: "Türkçe", english: "Turkish", pack: "tr-az" },
  { code: "uk", name: "Українська", english: "Ukrainian", pack: "en-ru-uk" },
  { code: "vi", name: "Tiếng Việt", english: "Vietnamese", pack: "vi" },
  { code: "zh", name: "中文", english: "Chinese", pack: "zh", asr: "zh-Hans" },
];

const byCode = new Map(LANGUAGES.map((language) => [language.code, language]));

export const findLanguage = (code: string): Language | undefined => byCode.get(code);

/** Best match for the browser's preferred languages, or English. */
export function preferredLanguage(tags: readonly string[]): Language {
  for (const tag of tags) {
    const base = tag.toLowerCase().split("-")[0]!;
    const match = byCode.get(base === "nb" || base === "nn" ? "no" : base);
    if (match) return match;
  }
  return byCode.get("en")!;
}
