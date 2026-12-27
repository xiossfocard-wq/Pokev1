import { useCallback, useEffect, useRef, useState } from "react";

const DEVICE_KEY = "berry.camera";

export type CameraState = "starting" | "on" | "refused" | "absent";

// Absentes de lib.dom : la lampe et la mise au point ne sont pas partout.
type Extras = { torch?: boolean; focusMode?: string[] };

/**
 * Caméra arrière, dans la balise <video ref={video}>. `wanted` à faux, ou
 * l'app en arrière-plan : la caméra s'éteint vraiment.
 */
export function useCamera(wanted: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>("starting");
  const [visible, setVisible] = useState(true);
  const [device, setDevice] = useState<string | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const look = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);

  useEffect(() => {
    if (!wanted || !visible) return;
    let current = true;
    setState("starting");
    setTorch(null);
    const size = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    const open = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotFoundError");
      const chosen = device ?? localStorage.getItem(DEVICE_KEY);
      if (chosen) {
        // L'identifiant change quand on efface les données du site : dans ce
        // cas, on revient à la caméra arrière par défaut.
        const same = await navigator.mediaDevices
          .getUserMedia({ video: { ...size, deviceId: { exact: chosen } }, audio: false })
          .catch(() => null);
        if (same) return same;
      }
      return navigator.mediaDevices.getUserMedia({
        video: { ...size, facingMode: { ideal: "environment" } }, audio: false,
      });
    };
    open()
      .then(async (opened) => {
        if (!current || !video.current) return opened.getTracks().forEach((track) => track.stop());
        stream.current = opened;
        video.current.srcObject = opened;
        await video.current.play().catch(() => {});
        const [track] = opened.getVideoTracks();
        const extras = (track.getCapabilities?.() ?? {}) as Extras;
        if (extras.focusMode?.includes("continuous"))
          track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!current) return;
        setTorch(extras.torch ? false : null);
        setDevices(all.filter((d) => d.kind === "videoinput" && d.deviceId).map((d) => d.deviceId));
        setState("on");
      })
      .catch((err: DOMException) => {
        if (current) setState(err.name === "NotAllowedError" ? "refused" : "absent");
      });
    return () => {
      current = false;
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
    };
  }, [wanted, visible, device, attempt]);

  /** Certains téléphones ont trois objectifs au dos : passe au suivant. */
  const next = useCallback(() => {
    const now = stream.current?.getVideoTracks()[0]?.getSettings().deviceId;
    const chosen = devices[(devices.indexOf(now ?? "") + 1) % devices.length];
    localStorage.setItem(DEVICE_KEY, chosen);
    setDevice(chosen);
  }, [devices]);

  const light = useCallback(async () => {
    const [track] = stream.current?.getVideoTracks() ?? [];
    if (!track) return;
    const on = !torch;
    await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).then(() => setTorch(on), () => {});
  }, [torch]);

  return {
    video, state, torch, light, retry: () => setAttempt((n) => n + 1),
    next: devices.length > 1 ? next : null,
  };
}
