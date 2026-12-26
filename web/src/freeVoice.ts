import { type Language, pickVoice, SPEECH_LANG } from "./day.ts";

// Kept here because some browsers drop an utterance that nothing refers to, and then never report its end.
let current: SpeechSynthesisUtterance | null = null;

// The voice built into the phone or browser: free, no limit, nothing is sent to our server.
// Call it directly from a tap, because iOS blocks speech that starts later.
// Resolves when it has finished speaking.
export function speakFree(text: string, language: Language): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!("speechSynthesis" in window)) {
      return reject(new Error("This browser cannot read aloud. Try Safari or Chrome."));
    }
    const voices = speechSynthesis.getVoices(); // can be empty at first; then the browser picks by language
    const voice = pickVoice(voices, language);
    if (language === "hindi" && voices.length && !voice) {
      return reject(new Error("This device has no Hindi voice. Choose English or Hinglish in Settings."));
    }
    speechSynthesis.cancel();
    current = new SpeechSynthesisUtterance(text);
    current.lang = voice?.lang ?? SPEECH_LANG[language];
    if (voice) current.voice = voice;

    const failed = () => reject(new Error("Your device could not read this aloud."));
    // Without any installed voice some browsers stay silent and report nothing. Do not rely on
    // the "start" event here: some browsers never send it, and long text would be cut off.
    const silent = setTimeout(() => {
      if (speechSynthesis.getVoices().length) return;
      speechSynthesis.cancel();
      failed();
    }, 8000);
    current.onend = () => {
      clearTimeout(silent);
      resolve();
    };
    current.onerror = () => {
      clearTimeout(silent);
      failed();
    };
    speechSynthesis.speak(current);
  });
}
