import { useState, useRef } from "react";
import { Sheet, f7 } from "framework7-react";
import {
  Languages,
  Sparkles,
  EyeOff,
  Eye,
  X,
  ChevronRight,
} from "lucide-react";
import { Title, name, year, image } from "./api";

type Mode = "safe" | "full";
type Lang = "en" | "fa";
type Result = { key: string; text?: string; error?: string; cached?: boolean };
declare global {
  interface Window {
    onSummary?: (result: Result) => void;
  }
}
const pending = new Map<string, Promise<Result>>();
const callbacks = new Map<string, (result: Result) => void>();
window.onSummary = (result) => callbacks.get(result.key)?.(result);

function load(movie: Title, overview: string, mode: Mode, lang: Lang) {
  const key = [movie.id, mode, lang].join(":");
  const current = pending.get(key);
  if (current) return current;
  const task = new Promise<Result>((resolve) => {
    callbacks.set(key, resolve);
    try {
      if (!window.Android?.summary) throw Error();
      window.Android.summary(
        JSON.stringify({
          id: movie.id,
          title: name(movie)?.slice(0, 260),
          year: year(movie),
          overview: overview?.slice(0, 3000),
          mode,
          lang,
        }),
      );
    } catch {
      resolve({
        key,
        error:
          "AI summaries require CineTrack 1.0.4 or newer with Rava on Android.",
      });
    }
  }).finally(() => {
    callbacks.delete(key);
    pending.delete(key);
  });
  pending.set(key, task);
  return task;
}

export function closeSummary() {
  const el = document.querySelector<HTMLElement>(".summarySheet.modal-in");
  if (!el) return false;
  f7.sheet.close(el);
  return true;
}

export function MovieSummary({
  movie,
  overview,
}: {
  movie: Title;
  overview: string;
}) {
  const [opened, setOpen] = useState(false);
  const [tone, setTone] = useState("");
  const [mode, select] = useState<Mode>();
  const [lang, language] = useState<Lang>("en");
  const [loading, busy] = useState<Lang>();
  const [error, fail] = useState("");
  const [saved, save] = useState<Record<string, Result>>({});
  const lock = useRef(false);
  async function show(next: Mode, to: Lang) {
    if (lock.current) return;
    select(next);
    fail("");
    const key = next + to;
    if (saved[key]) {
      language(to);
      return;
    }
    lock.current = true;
    busy(to);
    language("en");
    const result = await load(movie, overview, next, to);
    if (result.text) {
      save((prev) => ({ ...prev, [key]: result }));
      language(to);
    } else fail(result.error || "Please try again.");
    busy(undefined);
    lock.current = false;
  }
  const result = mode && saved[mode + lang];
  return (
    <>
      <button
        className="summaryTrigger"
        aria-label="AI summary"
        aria-haspopup="dialog"
        aria-expanded={opened}
        onClick={(e) => {
          setTone(
            getComputedStyle(e.currentTarget).getPropertyValue("--accent"),
          );
          setOpen(true);
        }}
      >
        <Sparkles size={20} />
        AI
      </button>
      <Sheet
        className="summarySheet"
        containerEl=".shell"
        opened={opened}
        backdrop
        closeByBackdropClick
        swipeToClose
        swipeHandler=".summaryGrip"
        onSheetClose={() => setOpen(false)}
        onSheetClosed={() => {
          if (!lock.current) {
            select(undefined);
            language("en");
            fail("");
          }
        }}
      >
        <section
          className="summaryBody"
          role="dialog"
          aria-modal="true"
          aria-label="AI summary"
          style={{ "--tone": tone } as React.CSSProperties}
        >
          <div className="summaryGrip">
            <div className="summaryIntro">
              <img src={image(movie)} alt="" />
              <div>
                <small>
                  <Sparkles size={14} /> AI SUMMARY
                </small>
                <strong>{name(movie)}</strong>
              </div>
              <button aria-label="Close summary" onClick={() => setOpen(false)}>
                <X size={20} />
              </button>
            </div>
          </div>
          <div className="summaryScroll">
            {!mode ? (
              <>
                <h3>Want to avoid spoilers?</h3>
                {(["safe", "full"] as const).map((m) => (
                  <button
                    className="summaryOption"
                    key={m}
                    onClick={() => show(m, "en")}
                  >
                    {m === "safe" ? <EyeOff /> : <Eye />}
                    <span>
                      {m === "safe" ? "No spoilers" : "With spoilers"}
                      <small>
                        {m === "safe"
                          ? "Just the premise and main characters"
                          : "Includes plot twists and the ending"}
                      </small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </>
            ) : (
              <>
                <div className="summaryMode">
                  {mode === "safe" ? "No spoilers" : "With spoilers"}
                  <button
                    disabled={!!loading}
                    onClick={() => {
                      select(undefined);
                      fail("");
                    }}
                  >
                    Change
                  </button>
                </div>
                <div aria-live="polite">
                  {result && (
                    <p lang={lang} dir={lang === "fa" ? "rtl" : "ltr"}>
                      {result.text}
                    </p>
                  )}
                  {loading && (
                    <div className="ravaStatus" role="status">
                      <span />
                      {loading === "fa" ? "Translating…" : "Preparing summary…"}
                    </div>
                  )}
                  {error && <div role="alert">{error}</div>}
                </div>
              </>
            )}
          </div>
          {mode && !loading && (result || error) && (
            <button
              className="summaryAction"
              onClick={() => show(mode, result && lang === "en" ? "fa" : "en")}
            >
              {result && <Languages size={18} />}
              {!result
                ? "Try again"
                : lang === "en"
                  ? "Translate to Persian"
                  : "Show English"}
            </button>
          )}
        </section>
      </Sheet>
    </>
  );
}
