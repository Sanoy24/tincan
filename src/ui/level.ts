/** Draws sound as a string that moves with the voice. `also` adds loudness the stream can't know about. */
export function drawLevel(path: SVGPathElement, stream: MediaStream, also = () => 0): () => void {
  const context = new AudioContext();
  const analyser = new AnalyserNode(context, { fftSize: 512 });
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let smooth = 0;
  let frame = 0;

  const draw = (now: number) => {
    analyser.getFloatTimeDomainData(samples);
    const loudness = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
    smooth += (Math.min(1, loudness * 7 + also()) - smooth) * 0.2;
    let d = "";
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      const y = 18 + Math.sin(Math.PI * t) * smooth * 15 * Math.sin(t * 34 - now / 50);
      d += `${i ? "L" : "M"}${t * 400} ${y.toFixed(1)}`;
    }
    path.setAttribute("d", d);
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);

  return () => {
    cancelAnimationFrame(frame);
    if (context.state !== "closed") void context.close();
  };
}
