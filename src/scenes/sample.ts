/** A made-up app screenshot (no brand) drawn on a canvas, for the lab and tests in the browser. */
export function makeSampleScreenshot(w = 1200, h = 780): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  const rr = (X: number, Y: number, W: number, H: number, r: number, fill: string) => {
    x.fillStyle = fill;
    x.beginPath();
    x.roundRect(X, Y, W, H, r);
    x.fill();
  };
  // window
  x.fillStyle = '#f6f5f2';
  x.fillRect(0, 0, w, h);
  rr(0, 0, 240, h, 0, '#1b1c20');
  ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => rr(20 + i * 20, 18, 12, 12, 6, col));
  for (let i = 0; i < 9; i++) rr(24, 70 + i * 44, i === 2 ? 190 : 120 + ((i * 37) % 60), 14, 7, i === 2 ? '#6b7cff' : '#3a3b42');
  // header
  rr(280, 36, 360, 30, 8, '#1b1c20');
  rr(w - 200, 36, 160, 30, 15, '#e3e1db');
  // KPI cards
  const kc = ['#ff7a59', '#6b7cff', '#2bb673'];
  for (let i = 0; i < 3; i++) {
    const X = 280 + i * 300;
    rr(X, 100, 270, 130, 16, '#ffffff');
    rr(X + 22, 124, 90, 12, 6, '#c9c6bf');
    rr(X + 22, 152, 150, 34, 8, '#1b1c20');
    rr(X + 22, 200, 60, 10, 5, kc[i]);
  }
  // chart card
  rr(280, 260, 570, 470, 18, '#ffffff');
  const g = x.createLinearGradient(0, 360, 0, 700);
  g.addColorStop(0, 'rgba(107,124,255,0.45)');
  g.addColorStop(1, 'rgba(107,124,255,0)');
  x.beginPath();
  x.moveTo(310, 690);
  for (let i = 0; i <= 20; i++) x.lineTo(310 + i * 25.5, 560 - Math.sin(i * 0.55) * 90 - i * 7);
  x.lineTo(820, 690);
  x.closePath();
  x.fillStyle = g;
  x.fill();
  x.beginPath();
  for (let i = 0; i <= 20; i++) x.lineTo(310 + i * 25.5, 560 - Math.sin(i * 0.55) * 90 - i * 7);
  x.strokeStyle = '#4b5cf0';
  x.lineWidth = 4;
  x.stroke();
  // list card
  rr(880, 260, 290, 470, 18, '#1b1c20');
  for (let i = 0; i < 7; i++) {
    rr(904, 290 + i * 62, 36, 36, 18, kc[i % 3]);
    rr(956, 296 + i * 62, 150, 10, 5, '#5a5b63');
    rr(956, 314 + i * 62, 90, 8, 4, '#3a3b42');
  }
  return c;
}
