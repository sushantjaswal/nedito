// "Did Nedito do what you needed?" — a small card in the bottom-right corner, where the export
// reminder sits, that asks once just after someone finished something (feedbackPrompt.ts says
// when) or whenever they choose Send feedback. It never takes the keyboard focus and never covers
// the canvas controls.
//
// Yes → thanks, and the one place the app ever asks for support unprompted: only to someone who
// just said it helped. Not quite → what got in the way, from a fixed list, with an optional short
// line. Each answer goes the moment it is given (app/usage.ts); closing sends nothing.
import { useEffect, useState } from "react";
import { BRAND, SPONSOR_URL } from "../app/brand";
import { showSupport } from "../app/helpActions";
import { sendFeedback, sendReason } from "../app/usage";
import { FEEDBACK_TEXT_MAX, type FeedbackReason } from "../app/usageEvents";
import { useDocStore } from "../model/store";
import { noteFeedbackClosed, noteFeedbackNever, REASON_LABELS, THANKS_MS } from "./feedbackPrompt";
import styles from "./FeedbackToast.module.css";

const Thumb = ({ down }: { down?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    {down ? (
      <>
        <path d="M17 14V2" />
        <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
      </>
    ) : (
      <>
        <path d="M7 10v12" />
        <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
      </>
    )}
  </svg>
);

export function FeedbackToast() {
  const step = useDocStore((s) => s.ui.feedbackStep);
  const setStep = useDocStore((s) => s.setFeedbackStep);
  const viewerMode = useDocStore((s) => s.ui.viewerMode);
  const [reason, setReason] = useState<FeedbackReason | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    if (step === "ask") {
      setReason(null);
      setText("");
    }
    if (step !== "sent") return;
    const timer = window.setTimeout(() => setStep("closed"), THANKS_MS);
    return () => window.clearTimeout(timer);
  }, [step, setStep]);

  if (step === "closed" || viewerMode) return null;

  const close = () => {
    if (step === "ask") noteFeedbackClosed();
    setStep("closed");
  };

  return (
    <section className={styles.toast} role="status" aria-live="polite" aria-label="Feedback" data-testid="nd-feedback">
      <button type="button" className={styles.close} onClick={close} aria-label="Close" data-testid="nd-feedback-close">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>

      {step === "ask" && (
        <>
          <h2 className={styles.title}>Did {BRAND.name} do what you needed?</h2>
          <p className={styles.body}>One tap. Nothing about your diagram is sent.</p>
          <div className={styles.pair}>
            <button
              type="button"
              className={styles.answer}
              onClick={() => {
                sendFeedback("yes");
                setStep("up");
              }}
              data-testid="nd-feedback-yes"
            >
              <Thumb />
              Yes
            </button>
            <button
              type="button"
              className={styles.answer}
              onClick={() => {
                sendFeedback("no");
                setStep("down");
              }}
              data-testid="nd-feedback-no"
            >
              <Thumb down />
              Not quite
            </button>
          </div>
          <button
            type="button"
            className={styles.quiet}
            onClick={() => {
              noteFeedbackNever();
              setStep("closed");
            }}
            data-testid="nd-feedback-never"
          >
            Don&apos;t ask again
          </button>
        </>
      )}

      {step === "down" && (
        <>
          <h2 className={styles.title} id="nd-feedback-why">
            What got in the way?
          </h2>
          <div className={styles.chips} role="group" aria-labelledby="nd-feedback-why">
            {(Object.keys(REASON_LABELS) as FeedbackReason[]).map((key) => (
              <button
                key={key}
                type="button"
                className={key === reason ? styles.chipOn : styles.chip}
                aria-pressed={key === reason}
                onClick={() => setReason(key)}
                data-testid={`nd-feedback-reason-${key}`}
              >
                {REASON_LABELS[key]}
              </button>
            ))}
          </div>
          <label className={styles.label} htmlFor="nd-feedback-text">
            Anything to add? (optional)
          </label>
          <input
            id="nd-feedback-text"
            className={styles.input}
            type="text"
            maxLength={FEEDBACK_TEXT_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Please leave out names and contact details"
            autoComplete="off"
            data-testid="nd-feedback-text"
          />
          <div className={styles.foot}>
            <span className={styles.count} aria-hidden="true">
              {[...text].length} / {FEEDBACK_TEXT_MAX}
            </span>
            <div className={styles.actions}>
              <button type="button" className={styles.secondary} onClick={() => setStep("closed")} data-testid="nd-feedback-skip">
                Skip
              </button>
              <button
                type="button"
                className={styles.primary}
                disabled={reason === null}
                onClick={() => {
                  if (!reason) return;
                  sendReason(reason, text);
                  setStep("sent");
                }}
                data-testid="nd-feedback-send"
              >
                Send
              </button>
            </div>
          </div>
        </>
      )}

      {step === "up" && (
        <>
          <h2 className={styles.title}>Glad it helped.</h2>
          <p className={styles.body}>
            {BRAND.name} is free and open source, made by two people. If it saved you some time, you can help keep it going.
          </p>
          <div className={styles.pair}>
            {SPONSOR_URL ? (
              <a className={styles.primaryLink} href={SPONSOR_URL} target="_blank" rel="noopener noreferrer" data-testid="nd-feedback-sponsor">
                Sponsor
              </a>
            ) : null}
            <a
              className={SPONSOR_URL ? styles.secondaryLink : styles.primaryLink}
              href={BRAND.repository}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="nd-feedback-star"
            >
              Star on GitHub
            </a>
            {SPONSOR_URL ? null : (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => {
                  setStep("closed");
                  showSupport();
                }}
                data-testid="nd-feedback-ways"
              >
                Other ways to help
              </button>
            )}
          </div>
          <button type="button" className={styles.quiet} onClick={() => setStep("closed")} data-testid="nd-feedback-later">
            Maybe later
          </button>
        </>
      )}

      {step === "sent" && (
        <>
          <h2 className={styles.title}>Thanks, that helps.</h2>
          <p className={styles.bodyLast}>Most of what gets built next comes from answers like this one.</p>
        </>
      )}
    </section>
  );
}
