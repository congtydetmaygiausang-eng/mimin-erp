// TTS Config — MIMIN ERP Voice AI System
// Giọng nữ miền Nam Sài Gòn, ấm áp, tốc độ 0.9x
// Áp dụng cho tất cả AI Agent và Mia tư vấn

export interface VoiceConfig {
  voiceName: string | null; // null = auto-detect best Vietnamese voice
  rate: number;             // 0.9 = chậm rãi, rõ ràng (0.5–2.0)
  pitch: number;            // 1.0 = tự nhiên (0.0–2.0)
  volume: number;           // 1.0 = âm lượng bình thường
  lang: string;             // "vi-VN"
  autoRead: boolean;        // tự đọc tin nhắn agent ngay khi nhận
}

const LS_KEY = "mimin_tts_config_v2";

export const DEFAULT_TTS_CONFIG: VoiceConfig = {
  voiceName: null,
  rate: 0.9,
  pitch: 1.05,
  volume: 1.0,
  lang: "vi-VN",
  autoRead: false,
};

export function loadTtsConfig(): VoiceConfig {
  if (typeof window === "undefined") return DEFAULT_TTS_CONFIG;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return DEFAULT_TTS_CONFIG;
    return { ...DEFAULT_TTS_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_TTS_CONFIG;
  }
}

export function saveTtsConfig(cfg: Partial<VoiceConfig>) {
  if (typeof window === "undefined") return;
  const current = loadTtsConfig();
  localStorage.setItem(LS_KEY, JSON.stringify({ ...current, ...cfg }));
}

// Female voice keywords to prefer (browser/OS dependent)
const FEMALE_VOICE_KEYWORDS = [
  "hoaimy", "hoài my", "linh", "lan", "nguyen", "female", "woman",
  "hoa", "trang", "thu", "mai", "phuong", "phương",
];

// High-quality Vietnamese voice providers in order of preference
const PREFERRED_PROVIDERS = [
  "microsoft hoaimy",  // Edge Neural TTS - best quality
  "google",            // Google Chrome TTS - good quality
  "apple",             // macOS/iOS - good quality
];

export function getBestVietnameseVoice(
  voices: SpeechSynthesisVoice[],
  preferredName?: string | null
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  // 1. Use saved voice name if available
  if (preferredName) {
    const saved = voices.find((v) => v.name === preferredName);
    if (saved) return saved;
  }

  // 2. Filter to Vietnamese voices
  const viVoices = voices.filter((v) => v.lang.startsWith("vi"));

  if (viVoices.length === 0) return null;

  // 3. Try to find female voice by keyword in name
  const femaleVi = viVoices.filter((v) => {
    const name = v.name.toLowerCase();
    return FEMALE_VOICE_KEYWORDS.some((kw) => name.includes(kw));
  });

  // 4. Among female candidates, prefer high-quality providers
  for (const provider of PREFERRED_PROVIDERS) {
    const match = femaleVi.find((v) => v.name.toLowerCase().includes(provider));
    if (match) return match;
    const anyMatch = viVoices.find((v) => v.name.toLowerCase().includes(provider));
    if (anyMatch) return anyMatch;
  }

  // 5. Return first female vi-VN voice
  if (femaleVi.length > 0) return femaleVi[0];

  // 6. Return first vi-VN voice
  return viVoices[0];
}

export function getAllVietnameseVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("vi"));
}

// Strips markdown/emoji/symbols for clean reading
export function stripForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, "")       // code blocks
    .replace(/`[^`]+`/g, "")              // inline code
    .replace(/#{1,6}\s/g, "")             // headings
    .replace(/\*{1,2}([^*]+)\*{1,2}/g, "$1") // bold/italic
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // links
    .replace(/[🔥⚡💡🎯📊🛒✅❌⚠️🔔]/gu, "") // common emoji
    .replace(/>\s.+/g, "")               // blockquotes
    .replace(/[-*+]\s/g, "")             // list bullets
    .replace(/\n{2,}/g, ". ")            // paragraph breaks
    .replace(/\n/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Main speak function — use this everywhere instead of raw speechSynthesis
export function speakWithConfig(
  text: string,
  config?: Partial<VoiceConfig>,
  onEnd?: () => void,
  onError?: () => void
): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;

  const cfg = { ...loadTtsConfig(), ...config };
  const cleaned = stripForSpeech(text);
  if (!cleaned.trim()) return;

  window.speechSynthesis.cancel();

  const utter = new SpeechSynthesisUtterance(cleaned);
  utter.lang = cfg.lang;
  utter.rate = cfg.rate;
  utter.pitch = cfg.pitch;
  utter.volume = cfg.volume;

  const voices = window.speechSynthesis.getVoices();
  const bestVoice = getBestVietnameseVoice(voices, cfg.voiceName);
  if (bestVoice) utter.voice = bestVoice;

  utter.onend = () => onEnd?.();
  utter.onerror = () => onError?.();

  window.speechSynthesis.speak(utter);
}
