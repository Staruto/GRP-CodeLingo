"use client";

import { useEffect, useState } from "react";

export function CopyMarkdownButton({ markdown }: { markdown: string }) {
  const [feedback, setFeedback] = useState<{ message: string; autoDismiss: boolean } | null>(null);

  useEffect(() => {
    if (!feedback?.autoDismiss) return;
    const timeout = window.setTimeout(() => setFeedback(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  async function copyMarkdown() {
    setFeedback(null);
    try {
      await navigator.clipboard.writeText(markdown);
      setFeedback({ message: "Markdown copied.", autoDismiss: true });
    } catch {
      setFeedback({
        message: "Could not copy Markdown. Check your browser's clipboard permissions and try again.",
        autoDismiss: false,
      });
    }
  }

  return (
    <>
      <button type="button" onClick={copyMarkdown} className="button-link button-link-secondary cursor-pointer">
        Copy Markdown
      </button>
      <p role="status" className="col-span-full text-right text-sm text-muted not-empty:mt-1">
        {feedback?.message}
      </p>
    </>
  );
}
