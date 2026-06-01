"use client";

import { useState, useRef, useEffect } from "react";

interface Message { role: "user" | "assistant"; content: string }

const SUGGESTIONS = [
  "Can I claim ITC on my car service bill?",
  "Should I switch to composition scheme?",
  "How to save tax on ₹12L salary?",
  "Which of my vendors are risky for ITC?",
  "What's the penalty if I file GSTR-3B late?",
  "How does Section 44AD work for my business?",
];

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async (text?: string) => {
    const msg = text || input.trim();
    if (!msg || loading) return;
    setInput("");

    const userMsg: Message = { role: "user", content: msg };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, history: messages.slice(-6) }),
      });
      const data = await res.json();
      setMessages(prev => [...prev, { role: "assistant", content: data.reply || "Sorry, I couldn't process that." }]);
    } catch {
      setMessages(prev => [...prev, { role: "assistant", content: "Connection error. Please try again." }]);
    }
    setLoading(false);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] md:h-[calc(100vh-80px)]">
      <div className="flex-shrink-0 pb-3">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Tax Assistant</h1>
        <p className="text-[11px] text-[#94a3b8]">Ask anything about GST, ITC, income tax, or your business finances</p>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-3 pb-3">
        {messages.length === 0 && (
          <div className="space-y-3 pt-4">
            <p className="text-[13px] text-[#4a5568] text-center">Ask me anything about taxes. I know your data.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {SUGGESTIONS.map((s, i) => (
                <button key={i} onClick={() => send(s)} className="text-left bg-[#eef2fb] hover:bg-[#d6e4ff] rounded-[10px] p-3 text-[12px] text-[#3b5bdb] transition-colors">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-[12px] px-3 py-2 text-[13px] leading-relaxed ${
              msg.role === "user" ? "bg-[#3b5bdb] text-white" : "bg-[#eef2fb] text-[#1a1a2e]"
            }`}>
              <p className="whitespace-pre-wrap">{msg.content}</p>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-[#eef2fb] rounded-[12px] px-4 py-3">
              <div className="flex gap-1">
                <span className="w-2 h-2 bg-[#94a3b8] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                <span className="w-2 h-2 bg-[#94a3b8] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                <span className="w-2 h-2 bg-[#94a3b8] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 border-t border-[#e2e8f0] pt-3">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
            placeholder="Ask about GST, ITC, tax saving..."
            className="flex-1 h-[40px] px-3 border border-[#e2e8f0] rounded-[10px] text-[13px] bg-[#fcfcfc] focus:border-[#3b5bdb] focus:outline-none"
          />
          <button onClick={() => send()} disabled={loading || !input.trim()} className="h-[40px] px-4 bg-[#3b5bdb] text-white text-[13px] font-medium rounded-[10px] disabled:opacity-40">
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
