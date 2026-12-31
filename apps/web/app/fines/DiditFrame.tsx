import { useEffect, useRef, useState } from "react";

import { useHydrated } from "../ui/useHydrated";
import { frameEvent, frameUrl } from "./didit-frame";

/**
 * Didit's check, shown inside /fines/confirm-id. Sizes follow Didit's guide: a
 * fixed card on a computer, the content's height on a tablet, the full screen
 * on a phone. Only the camera is lent to it; no microphone or location.
 */
export function DiditFrame({
  sessionUrl,
  onDone,
  onLeave,
}: {
  sessionUrl: string;
  onDone: () => void;
  onLeave: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const hydrated = useHydrated();
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const message = frameEvent(event.origin, event.data);
      if (message?.kind === "done") onDone();
      if (message?.kind === "left") onLeave();
      if (message?.kind === "height") setHeight(message.height);
    };
    window.addEventListener("message", listen);
    return () => {
      window.removeEventListener("message", listen);
    };
  }, [onDone, onLeave]);

  return (
    <div className="cx-idframe">
      <div className="cx-idframe-bar">
        <p className="cx-small">
          Didit, our verification partner, runs this check.
        </p>
        <button type="button" className="cx-btn outlined" onClick={onLeave}>
          Close
        </button>
      </div>
      <iframe
        ref={frame}
        // Loaded once the page listens, so no message from Didit is missed.
        src={hydrated ? frameUrl(sessionUrl) : undefined}
        title="ID check by Didit"
        allow="camera; fullscreen; autoplay; clipboard-write"
        referrerPolicy="no-referrer"
        style={
          height === null
            ? undefined
            : ({
                "--cx-idframe-h": `${String(height)}px`,
              } as React.CSSProperties)
        }
      />
      <p className="cx-small">
        Camera not working?{" "}
        <a href={sessionUrl} target="_blank" rel="noopener noreferrer">
          Open the check in a new tab
        </a>
        . This page updates when you finish.
      </p>
    </div>
  );
}
