"use client";

import { useEffect, useRef, useState } from "react";

export function BackgroundVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (motion.matches) video.pause();
      else void video.play().catch(() => undefined);
    };

    sync();
    motion.addEventListener("change", sync);
    return () => motion.removeEventListener("change", sync);
  }, []);

  return (
    <div className="ai-video-bg" aria-hidden="true">
      <video
        ref={videoRef}
        className={ready ? "ai-video is-ready" : "ai-video"}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        onCanPlay={() => setReady(true)}
      >
        <source src="/ai-background.mp4" type="video/mp4" />
      </video>
      <div className="ai-video-veil" />
    </div>
  );
}
