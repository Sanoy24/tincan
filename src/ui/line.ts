/** Two tin cans on a string. The string moves with the sound going into it. */

const LEFT = 78;
const RIGHT = 562;
const HEIGHT = 75;
const SVG = "http://www.w3.org/2000/svg";

const can = (x: number, flip: number) => `
  <g transform="translate(${x} ${HEIGHT}) scale(${flip} 1)">
    <path d="M-62 -38H0a11 38 0 0 1 0 76H-62a11 38 0 0 1 0-76z" fill="#aab4b2"/>
    <path d="M-48 -38h32a11 38 0 0 1 0 76h-32a11 38 0 0 0 0-76z" fill="#c62f1c"/>
    <ellipse cx="0" cy="0" rx="11" ry="38" fill="#e9eeed"/>
  </g>`;

export function drawLine(svg: SVGSVGElement, level: () => number): () => void {
  const string = document.createElementNS(SVG, "path");
  string.classList.add("string");
  svg.innerHTML = can(LEFT, 1) + can(RIGHT, -1);
  svg.append(string);

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let smooth = 0;
  let frame = 0;
  const draw = (now: number) => {
    smooth += (level() - smooth) * 0.2;
    const swing = still.matches ? 0 : Math.min(1, smooth) * 30;
    let path = "";
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const envelope = Math.sin(Math.PI * t);
      const y = HEIGHT + envelope * (10 + swing * Math.sin(t * 22 - now / 45));
      path += `${i ? "L" : "M"}${(LEFT + t * (RIGHT - LEFT)).toFixed(1)} ${y.toFixed(1)}`;
    }
    string.setAttribute("d", path);
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
