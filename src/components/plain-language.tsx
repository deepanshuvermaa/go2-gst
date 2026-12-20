"use client";

import { useEffect, useState } from "react";

export type PlainLang = "en" | "hi";

export function usePlainLang() {
  const [lang, setLang] = useState<PlainLang>("en");
  useEffect(() => {
    const read = () => setLang(localStorage.getItem("go2gst:lang") === "hi" ? "hi" : "en");
    read();
    window.addEventListener("go2gst:lang", read);
    return () => window.removeEventListener("go2gst:lang", read);
  }, []);
  return lang;
}

export function setPlainLang(lang: PlainLang) {
  localStorage.setItem("go2gst:lang", lang);
  window.dispatchEvent(new Event("go2gst:lang"));
}

export function LanguageToggle() {
  const lang = usePlainLang();
  return (
    <div className="flex rounded-[10px] border border-[#e4e6e3] bg-white p-0.5 text-[13px]">
      {(["en", "hi"] as const).map((value) => (
        <button key={value} type="button" aria-pressed={lang === value} onClick={() => setPlainLang(value)}
          className={`rounded-[8px] px-2.5 py-1 ${lang === value ? "bg-[#121212] text-white" : "text-[#5f635e]"}`}>
          {value === "en" ? "English" : "Hinglish"}
        </button>
      ))}
    </div>
  );
}
