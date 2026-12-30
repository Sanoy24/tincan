export interface Language {
  /** BCP 47 code. The translator takes it as is. */
  code: string;
  /** The language's name for itself. */
  name: string;
  english: string;
  /** "Can you hear me?" */
  hello: string;
  /** TinyASR model pack that recognizes it. */
  pack: string;
  /** TinyASR's own code, where it differs from `code`. */
  asr?: string;
}

/** Languages covered by both TinyASR and Chrome's Translator API. */
export const LANGUAGES: readonly Language[] = [
  { code: "ar", name: "العربية", english: "Arabic", hello: "هل تسمعني؟", pack: "ar" },
  { code: "bg", name: "Български", english: "Bulgarian", hello: "Чуваш ли ме?", pack: "bg-sr-hr-bs-sl-mk" },
  { code: "bn", name: "বাংলা", english: "Bengali", hello: "আমাকে শুনতে পাচ্ছ?", pack: "bn" },
  { code: "cs", name: "Čeština", english: "Czech", hello: "Slyšíš mě?", pack: "pl-cs-sk" },
  { code: "da", name: "Dansk", english: "Danish", hello: "Kan du høre mig?", pack: "nl-sv-no-da-is-af" },
  { code: "de", name: "Deutsch", english: "German", hello: "Hörst du mich?", pack: "fr-de" },
  { code: "el", name: "Ελληνικά", english: "Greek", hello: "Με ακούς;", pack: "el" },
  { code: "en", name: "English", english: "English", hello: "Can you hear me?", pack: "en-ru-uk" },
  { code: "es", name: "Español", english: "Spanish", hello: "¿Me oyes?", pack: "en-es-it-pt" },
  { code: "fi", name: "Suomi", english: "Finnish", hello: "Kuuletko minua?", pack: "hu-fi-et" },
  { code: "fr", name: "Français", english: "French", hello: "Tu m’entends ?", pack: "fr-de" },
  { code: "he", name: "עברית", english: "Hebrew", hello: "שומעים אותי?", pack: "he" },
  { code: "hi", name: "हिन्दी", english: "Hindi", hello: "मेरी आवाज़ आ रही है?", pack: "hi-mr-ur" },
  { code: "hr", name: "Hrvatski", english: "Croatian", hello: "Čuješ li me?", pack: "bg-sr-hr-bs-sl-mk" },
  { code: "hu", name: "Magyar", english: "Hungarian", hello: "Hallasz engem?", pack: "hu-fi-et" },
  { code: "id", name: "Bahasa Indonesia", english: "Indonesian", hello: "Kamu dengar aku?", pack: "id-ms" },
  { code: "it", name: "Italiano", english: "Italian", hello: "Mi senti?", pack: "en-es-it-pt" },
  { code: "ja", name: "日本語", english: "Japanese", hello: "聞こえる？", pack: "ja" },
  { code: "kn", name: "ಕನ್ನಡ", english: "Kannada", hello: "ನನ್ನ ಮಾತು ಕೇಳಿಸುತ್ತಿದೆಯಾ?", pack: "ta-te-kn-ml" },
  { code: "ko", name: "한국어", english: "Korean", hello: "내 말 들려?", pack: "ko" },
  { code: "lt", name: "Lietuvių", english: "Lithuanian", hello: "Ar girdi mane?", pack: "lt-lv" },
  { code: "mr", name: "मराठी", english: "Marathi", hello: "माझा आवाज येतोय का?", pack: "hi-mr-ur" },
  { code: "nl", name: "Nederlands", english: "Dutch", hello: "Hoor je me?", pack: "nl-sv-no-da-is-af" },
  {
    code: "no",
    name: "Norsk",
    english: "Norwegian",
    hello: "Hører du meg?",
    pack: "nl-sv-no-da-is-af",
    asr: "no-Bokmål",
  },
  { code: "pl", name: "Polski", english: "Polish", hello: "Słyszysz mnie?", pack: "pl-cs-sk" },
  { code: "pt", name: "Português", english: "Portuguese", hello: "Você me ouve?", pack: "en-es-it-pt" },
  { code: "ro", name: "Română", english: "Romanian", hello: "Mă auzi?", pack: "ro-sq" },
  { code: "ru", name: "Русский", english: "Russian", hello: "Ты меня слышишь?", pack: "en-ru-uk" },
  { code: "sk", name: "Slovenčina", english: "Slovak", hello: "Počuješ ma?", pack: "pl-cs-sk" },
  { code: "sl", name: "Slovenščina", english: "Slovenian", hello: "Me slišiš?", pack: "bg-sr-hr-bs-sl-mk" },
  { code: "sv", name: "Svenska", english: "Swedish", hello: "Hör du mig?", pack: "nl-sv-no-da-is-af" },
  { code: "ta", name: "தமிழ்", english: "Tamil", hello: "நான் பேசுவது கேட்கிறதா?", pack: "ta-te-kn-ml" },
  { code: "te", name: "తెలుగు", english: "Telugu", hello: "నా మాట వినిపిస్తోందా?", pack: "ta-te-kn-ml" },
  { code: "th", name: "ไทย", english: "Thai", hello: "ได้ยินฉันไหม?", pack: "th-lo" },
  { code: "tr", name: "Türkçe", english: "Turkish", hello: "Beni duyuyor musun?", pack: "tr-az" },
  { code: "uk", name: "Українська", english: "Ukrainian", hello: "Ти мене чуєш?", pack: "en-ru-uk" },
  { code: "vi", name: "Tiếng Việt", english: "Vietnamese", hello: "Bạn có nghe tôi không?", pack: "vi" },
  { code: "zh", name: "中文", english: "Chinese", hello: "听得到吗？", pack: "zh", asr: "zh-Hans" },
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
