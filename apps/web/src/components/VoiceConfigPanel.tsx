"use client";

import { useState, useEffect } from "react";
import { Volume2, Play, Settings2, X } from "lucide-react";
import {
  loadTtsConfig,
  saveTtsConfig,
  getBestVietnameseVoice,
  speakWithConfig,
  VoiceConfig,
  DEFAULT_TTS_CONFIG,
} from "@/lib/tts-config";

const PREVIEW_TEXT =
  "Dạ, em Mia đây ạ! Em sẵn sàng hỗ trợ anh chị bất cứ lúc nào. Chất lượng sản phẩm POLOMIMIN luôn được kiểm định nghiêm ngặt và an toàn cho làn da ạ.";

export function VoiceConfigPanel({ onClose }: { onClose?: () => void }) {
  const [cfg, setCfg] = useState<VoiceConfig>(DEFAULT_TTS_CONFIG);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [saved, setSaved] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setCfg(loadTtsConfig());
    const load = () => {
      const all = window.speechSynthesis.getVoices();
      const vi = all.filter((v) => v.lang.startsWith("vi"));
      setVoices(vi);
    };
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => { window.speechSynthesis.onvoiceschanged = null; };
  }, []);

  const handlePreview = () => {
    setPlaying(true);
    speakWithConfig(PREVIEW_TEXT, cfg, () => setPlaying(false), () => setPlaying(false));
  };

  const handleSave = () => {
    saveTtsConfig(cfg);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const update = (patch: Partial<VoiceConfig>) => setCfg((p) => ({ ...p, ...patch }));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-5 max-w-lg">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-sky-600" />
          <span className="font-black text-slate-800">Cài đặt Giọng nói AI</span>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        )}
      </div>

      <div className="text-xs text-slate-500 bg-sky-50 rounded-xl p-3 leading-relaxed">
        🎙️ <strong>Giọng nữ miền Nam Sài Gòn</strong> · Tốc độ 0.9x · Ấm áp, nhẹ nhàng. Áp dụng cho toàn bộ AI Agent và Mia tư vấn.
      </div>

      {/* Voice selection */}
      <div>
        <label className="text-xs font-bold text-slate-600 block mb-1.5">Giọng đọc tiếng Việt</label>
        {voices.length === 0 ? (
          <div className="text-xs text-amber-600 bg-amber-50 rounded-lg p-2.5">
            ⚠️ Trình duyệt của bạn chưa tải xong danh sách giọng đọc. Thử reload trang hoặc dùng Chrome/Edge để có giọng tiếng Việt tốt nhất.
          </div>
        ) : (
          <select
            value={cfg.voiceName ?? ""}
            onChange={(e) => update({ voiceName: e.target.value || null })}
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:border-sky-400 focus:outline-none"
          >
            <option value="">Tự động (chọn giọng tốt nhất)</option>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} · {v.lang}{v.localService ? " · Offline" : " · Online"}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Rate */}
      <div>
        <label className="text-xs font-bold text-slate-600 block mb-1.5">
          Tốc độ nói: <span className="text-sky-600">{cfg.rate.toFixed(2)}x</span>
          {cfg.rate <= 0.9 ? " · Chậm rãi, rõ ràng ✓" : cfg.rate <= 1.0 ? " · Bình thường" : " · Nhanh"}
        </label>
        <input
          type="range" min={0.5} max={1.5} step={0.05}
          value={cfg.rate}
          onChange={(e) => update({ rate: parseFloat(e.target.value) })}
          className="w-full accent-sky-500"
        />
        <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
          <span>0.5x (rất chậm)</span><span className="text-sky-600 font-bold">↑ Khuyến nghị: 0.90x</span><span>1.5x (nhanh)</span>
        </div>
      </div>

      {/* Pitch */}
      <div>
        <label className="text-xs font-bold text-slate-600 block mb-1.5">
          Cao độ giọng: <span className="text-sky-600">{cfg.pitch.toFixed(2)}</span>
          {cfg.pitch >= 1.0 && cfg.pitch <= 1.1 ? " · Tự nhiên ✓" : cfg.pitch < 1.0 ? " · Trầm" : " · Cao"}
        </label>
        <input
          type="range" min={0.8} max={1.4} step={0.05}
          value={cfg.pitch}
          onChange={(e) => update({ pitch: parseFloat(e.target.value) })}
          className="w-full accent-sky-500"
        />
        <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
          <span>0.8 (trầm)</span><span className="text-sky-600 font-bold">↑ Khuyến nghị: 1.05</span><span>1.4 (cao)</span>
        </div>
      </div>

      {/* Auto-read */}
      <div className="flex items-center justify-between bg-slate-50 rounded-xl p-3">
        <div>
          <div className="text-sm font-bold text-slate-800">Tự động đọc tin nhắn agent</div>
          <div className="text-xs text-slate-500">Đọc to câu trả lời ngay khi nhận được</div>
        </div>
        <button
          type="button"
          onClick={() => update({ autoRead: !cfg.autoRead })}
          className={`relative w-11 h-6 rounded-full transition-colors ${cfg.autoRead ? "bg-sky-500" : "bg-slate-300"} cursor-pointer`}
        >
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${cfg.autoRead ? "translate-x-5" : ""}`} />
        </button>
      </div>

      {/* Preview + Save */}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={handlePreview}
          disabled={playing}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-sky-200 bg-sky-50 text-sky-700 text-sm font-bold hover:bg-sky-100 cursor-pointer disabled:opacity-50"
        >
          {playing ? <Volume2 className="w-4 h-4 animate-pulse" /> : <Play className="w-4 h-4" />}
          {playing ? "Đang phát…" : "Nghe thử"}
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black py-2 text-sm cursor-pointer transition"
        >
          {saved ? "✓ Đã lưu!" : "Lưu cài đặt"}
        </button>
        <button
          type="button"
          onClick={() => { setCfg(DEFAULT_TTS_CONFIG); saveTtsConfig(DEFAULT_TTS_CONFIG); }}
          className="px-3 py-2 rounded-xl border border-slate-200 text-slate-500 text-xs hover:bg-slate-50 cursor-pointer"
          title="Đặt lại mặc định"
        >
          Reset
        </button>
      </div>

      <div className="text-[10px] text-slate-400 text-center">
        💡 Chất lượng giọng đọc phụ thuộc trình duyệt. Chrome/Edge cho giọng tiếng Việt tốt nhất.
        Microsoft Edge có giọng HoaiMy Neural (giọng nữ miền Nam tự nhiên nhất).
      </div>
    </div>
  );
}
