import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Mic, MicOff, Play, Send, Volume2 } from "lucide-react";
import { askDadi, getRecipe, listRecipes } from "../api";
import VideoCard from "../components/VideoCard";
import { formatTime } from "../utils";

const LANGUAGES = [
  { code: "hinglish", label: "Hinglish", speech: "hi-IN" },
  { code: "hi", label: "Hindi (हिन्दी)", speech: "hi-IN" },
  { code: "bn", label: "Bengali (বাংলা)", speech: "bn-IN" },
  { code: "en", label: "English", speech: "en-IN" },
];

const SUGGESTED = {
  hinglish: [
    "Sabse important cooking tip kya hai?",
    "Kaun se ingredients andaaz se hain?",
    "Masale ya elaichi kab daalni hai?",
  ],
  hi: [
    "सबसे ज़रूरी कुकिंग टिप क्या है?",
    "कौन सी सामग्री अंदाज़ से बताई गई है?",
    "मसाले या इलायची कब डालनी है?",
  ],
  bn: [
    "সবচেয়ে গুরুত্বপূর্ণ রান্নার টিপ কী?",
    "কোন উপকরণগুলো আন্দাজমতো বলা হয়েছে?",
    "মশলা বা এলাচ কখন দিতে হবে?",
  ],
  en: [
    "What is the most important cooking tip in this video?",
    "Which ingredient amounts were approximate or andaaz?",
    "When should I add the spices or flavoring?",
  ],
};

export default function AskDadi() {
  const { id } = useParams();
  const [recipe, setRecipe] = useState(null);
  const [language, setLanguage] = useState("hinglish");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [activeSeek, setActiveSeek] = useState(null);
  const [seekVersion, setSeekVersion] = useState(0);
  const [messages, setMessages] = useState([]);

  const speechLocale = LANGUAGES.find((l) => l.code === language)?.speech || "hi-IN";

  const jumpTo = (sec) => {
    setActiveSeek(Number(sec) || 0);
    setSeekVersion((v) => v + 1);
  };

  const speakText = (text) => {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = speechLocale;
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    if (id) {
      getRecipe(id).then(setRecipe).catch(() => {});
      return;
    }
    listRecipes()
      .then((list) => {
        const pick = list.find((r) => r.status === "READY") || list.find((r) => r.status === "REVIEW");
        if (pick) return getRecipe(pick.recipeId).then(setRecipe);
        return null;
      })
      .catch(() => {});
  }, [id]);

  const sendQuestion = async (raw) => {
    const q = (raw || "").trim();
    if (!q || !recipe || busy) return;
    setQuestion("");
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setBusy(true);
    try {
      const res = await askDadi(recipe, q, language);
      setMessages((prev) => [
        ...prev,
        { role: "dadi", text: res.answer, timestamps: res.timestamps || [], confidence: res.confidence },
      ]);
      if (autoSpeak) speakText(res.answer);
    } catch (err) {
      setMessages((prev) => [...prev, { role: "dadi", text: err.message, timestamps: [], confidence: "low" }]);
    } finally {
      setBusy(false);
    }
  };

  const toggleMic = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (listening) {
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = speechLocale;
    rec.onresult = (event) => {
      const spoken = event.results[0][0].transcript;
      setQuestion(spoken);
      sendQuestion(spoken);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const submit = (e) => {
    e.preventDefault();
    sendQuestion(question);
  };

  return (
    <div className="page stack" style={{ gap: 14 }}>
      <div className="between" style={{ alignItems: "flex-start" }}>
        <div>
          <h2 className="serif" style={{ margin: "0 0 4px", fontSize: 25 }}>Ask Dadi AI</h2>
          <p className="muted small" style={{ margin: 0 }}>
            {recipe ? recipe.title : "Loading recipe..."} · grounded in the transcript
          </p>
        </div>
        <button
          type="button"
          className={`chip-ts`}
          style={autoSpeak ? { background: "var(--plum)", color: "#fff" } : undefined}
          onClick={() => setAutoSpeak((v) => !v)}
          aria-label="Toggle auto-speak replies"
        >
          <Volume2 size={12} /> {autoSpeak ? "Voice On" : "Muted"}
        </button>
      </div>

      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            className="chip-ts"
            style={language === l.code ? { background: "var(--plum)", color: "#fff" } : undefined}
            onClick={() => setLanguage(l.code)}
          >
            {l.label}
          </button>
        ))}
      </div>

      {activeSeek !== null && recipe && (
        <VideoCard recipe={recipe} seekTo={activeSeek} seekVersion={seekVersion} label={`Jumped to ${formatTime(activeSeek)}`} compact />
      )}

      {messages.length === 0 ? (
        <div className="card card-lavender stack" style={{ gap: 10 }}>
          <div className="small" style={{ fontWeight: 700 }}>Try asking or tap the mic:</div>
          {(SUGGESTED[language] || SUGGESTED.en).map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="btn btn-outline"
              style={{ justifyContent: "flex-start", textAlign: "left", borderRadius: 12, padding: "10px 12px", fontSize: 13 }}
              disabled={!recipe || busy}
              onClick={() => sendQuestion(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          {messages.map((m, idx) =>
            m.role === "user" ? (
              <div key={idx} className="chat-user">{m.text}</div>
            ) : (
              <div key={idx} className="chat-dadi stack" style={{ gap: 8 }}>
                <div className="between" style={{ alignItems: "flex-start", gap: 8 }}>
                  <div style={{ flex: 1 }}>{m.text}</div>
                  <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => speakText(m.text)} aria-label="Read answer aloud">
                    <Volume2 size={15} color="var(--plum)" />
                  </button>
                </div>
                {m.timestamps?.length > 0 && (
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    {m.timestamps.map((t, i) => (
                      <button key={i} type="button" className="chip-ts" onClick={() => jumpTo(t.sec)}>
                        <Play size={10} fill="currentColor" /> {formatTime(t.sec)} · {t.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          )}
          {busy && <div className="chat-dadi small muted">Checking Dadi&apos;s transcript...</div>}
        </div>
      )}

      <form onSubmit={submit} className="row" style={{ marginTop: 6 }}>
        <button
          type="button"
          className="btn btn-outline"
          style={{ width: 46, height: 46, padding: 0, flexShrink: 0, ...(listening ? { background: "#fdecec", color: "#b42318", borderColor: "#f7c7c7" } : {}) }}
          disabled={!recipe || busy}
          onClick={toggleMic}
          aria-label="Speak your question"
        >
          {listening ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
        <input
          className="field"
          placeholder={listening ? "Listening..." : "Type or speak your question..."}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" style={{ width: 46, height: 46, padding: 0, flexShrink: 0 }} disabled={busy || !recipe}>
          <Send size={17} />
        </button>
      </form>
    </div>
  );
}
