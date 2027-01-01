// O leitor é comum ao ensaio e ao pareamento. Cada tela aceita apenas o seu formato.
export async function qrImage(text: string) {
  const qr = await import('qrcode');
  return qr.toDataURL(text, {
    width: 360,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#061537' },
  });
}
export async function readFrame() {
  const { default: decode } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return (source: CanvasImageSource, width: number, height: number) => {
    if (!width || !height) return;
    const scale = Math.min(1, 800 / Math.max(width, height));
    const w = (canvas.width = Math.max(1, Math.round(width * scale)));
    const h = (canvas.height = Math.max(1, Math.round(height * scale)));
    ctx.drawImage(source, 0, 0, w, h);
    return decode(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data;
  };
}

export async function readCamera(
  video: HTMLVideoElement,
  signal: AbortSignal,
  found: (text: string) => void,
  failed: () => void,
) {
  if (signal.aborted) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 720 } },
    audio: false,
  });
  let timer: ReturnType<typeof setInterval> | undefined;
  const release = () => {
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
  };
  if (signal.aborted) {
    release();
    return;
  }
  signal.addEventListener('abort', release, { once: true });
  try {
    video.srcObject = stream;
    await video.play();
    const read = await readFrame();
    if (signal.aborted) return;
    timer = setInterval(() => {
      if (signal.aborted || video.readyState < 2) return;
      try {
        const text = read(video, video.videoWidth, video.videoHeight);
        if (text) found(text);
      } catch {
        release();
        failed();
      }
    }, 250);
    stream.getVideoTracks()[0]?.addEventListener(
      'ended',
      () => {
        if (!signal.aborted) {
          release();
          failed();
        }
      },
      { signal },
    );
  } catch (e) {
    release();
    throw e;
  }
}
