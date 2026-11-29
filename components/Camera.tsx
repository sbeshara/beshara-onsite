"use client";

import { useEffect, useRef, useState } from "react";

// The in-app camera: a live view from the back camera with a shutter, so
// photos are taken right here instead of picked from the camera roll. Takes
// as many as you like; Done hands them back. Where a live camera isn't
// available (no permission, older browsers), the phone's own camera opens
// instead.
export default function Camera({ onDone, onClose }: { onDone: (photos: Blob[]) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [shots, setShots] = useState<{ blob: Blob; url: string }[]>([]);
  const [failed, setFailed] = useState(false);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    let s: MediaStream | null = null;
    let cancelled = false;
    (async () => {
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        setStream(s);
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); }
      } catch {
        setFailed(true);
      }
    })();
    return () => { cancelled = true; s?.getTracks().forEach((t) => t.stop()); };
  }, []);
  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  function snap() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 2000 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob((b) => b && setShots((all) => [...all, { blob: b, url: URL.createObjectURL(b) }]), "image/jpeg", 0.85);
    setFlash(true);
    setTimeout(() => setFlash(false), 120);
  }
  const finish = () => { stream?.getTracks().forEach((t) => t.stop()); onDone(shots.map((s) => s.blob)); };

  return (
    <div className="cam" role="dialog" aria-modal="true" aria-label="Camera">
      {failed ? (
        <div className="cam-fail">
          <p>The live camera isn&apos;t available here (allow camera access in your browser settings to use it).</p>
          <button className="btn" onClick={() => fallback.current?.click()}>Open the phone camera</button>
          <input ref={fallback} type="file" accept="image/*" capture="environment" multiple hidden
            onChange={(e) => { const files = [...(e.target.files ?? [])]; if (files.length) onDone(files); }} />
          <button className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      ) : (
        <>
          <video ref={video} className={`cam-view ${flash ? "flash" : ""}`} playsInline muted />
          <div className="cam-strip">
            {shots.map((s, i) => (
              <button key={s.url} className="cam-thumb" onClick={() => setShots((all) => all.filter((_, n) => n !== i))} aria-label="Remove this photo" title="Tap to remove">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.url} alt="" />
              </button>
            ))}
          </div>
          <div className="cam-bar">
            <button className="cam-text" onClick={() => { stream?.getTracks().forEach((t) => t.stop()); onClose(); }}>Cancel</button>
            <button className="cam-shutter" onClick={snap} aria-label="Take photo" disabled={!stream} />
            <button className="cam-text" onClick={finish} disabled={!shots.length}>Done{shots.length ? ` (${shots.length})` : ""}</button>
          </div>
        </>
      )}
    </div>
  );
}
