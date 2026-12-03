import { makeCanvas, roundRectPath, seeded } from './util';

/**
 * A neutral, invented app screen used by "Essayer avec un exemple" and by the
 * scene thumbnails before a capture is dropped. No real brand.
 */
export function drawSample(): HTMLCanvasElement {
  const W = 1600;
  const H = 1000;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d')!;
  const font = (w: number, s: number) => `${w} ${s}px Geist, system-ui, sans-serif`;
  const rr = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const text = (t: string, x: number, y: number, f: string, color: string, align: CanvasTextAlign = 'left') => {
    ctx.font = f;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(t, x, y);
  };

  ctx.fillStyle = '#fbfaf8';
  ctx.fillRect(0, 0, W, H);

  // sidebar
  ctx.fillStyle = '#f3f1ed';
  ctx.fillRect(0, 0, 288, H);
  ctx.fillStyle = 'rgba(0,0,0,0.07)';
  ctx.fillRect(288, 0, 1, H);
  rr(28, 30, 34, 34, 10, '#17171a');
  rr(38, 40, 14, 14, 4, '#ff6a3d');
  text('Atelier', 76, 48, font(600, 20), '#17171a');
  const nav = ['Vue d’ensemble', 'Projets', 'Calendrier', 'Équipe', 'Rapports', 'Réglages'];
  nav.forEach((n, i) => {
    const y = 118 + i * 46;
    if (i === 0) rr(16, y - 19, 256, 38, 10, '#ffffff');
    rr(30, y - 8, 16, 16, 5, i === 0 ? '#17171a' : '#c9c5bd');
    text(n, 60, y, font(i === 0 ? 600 : 500, 15.5), i === 0 ? '#17171a' : '#6f6b64');
  });
  text('PROJETS RÉCENTS', 30, 426, font(600, 11), '#a39e95');
  const dots = ['#ff6a3d', '#3f7dff', '#22b07d', '#f2b632'];
  ['Refonte du site', 'App mobile', 'Lancement juin', 'Charte visuelle'].forEach((n, i) => {
    const y = 464 + i * 40;
    ctx.beginPath();
    ctx.arc(38, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = dots[i];
    ctx.fill();
    text(n, 60, y, font(500, 15), '#56524c');
  });
  rr(16, H - 84, 256, 60, 14, '#ffffff');
  ctx.beginPath();
  ctx.arc(46, H - 54, 16, 0, Math.PI * 2);
  ctx.fillStyle = '#d9d2f7';
  ctx.fill();
  text('Camille R.', 74, H - 62, font(600, 14), '#17171a');
  text('Espace équipe', 74, H - 43, font(400, 12.5), '#8b867e');

  // header
  text('Vue d’ensemble', 328, 50, font(600, 26), '#17171a');
  text('Semaine du 12 mai', 328, 82, font(400, 14.5), '#8b867e');
  rr(W - 474, 30, 250, 40, 20, '#f1efeb');
  text('Rechercher…', W - 446, 51, font(400, 14.5), '#a39e95');
  rr(W - 206, 30, 170, 40, 20, '#17171a');
  text('Nouveau projet', W - 121, 51, font(600, 14.5), '#ffffff', 'center');

  // stat cards
  const stats: [string, string, string, string][] = [
    ['Tâches terminées', '128', '+12 %', '#22b07d'],
    ['En cours', '34', '+4', '#3f7dff'],
    ['Temps moyen', '2,4 j', '−0,6 j', '#22b07d'],
    ['Satisfaction', '96 %', '+2 pts', '#ff6a3d'],
  ];
  stats.forEach(([label, value, delta, color], i) => {
    const x = 328 + i * 310;
    rr(x, 122, 290, 132, 18, '#ffffff');
    roundRectPath(ctx, x + 0.5, 122.5, 289, 131, 18);
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();
    text(label, x + 22, 152, font(500, 14), '#8b867e');
    text(value, x + 22, 204, font(600, 40), '#17171a');
    ctx.font = font(600, 13);
    const dw = ctx.measureText(delta).width + 20;
    rr(x + 268 - dw, 139, dw, 26, 13, color + '1f');
    text(delta, x + 268 - dw / 2, 152.5, font(600, 13), color, 'center');
  });

  // chart card
  const cx = 328;
  const cy = 278;
  const cw = 910;
  const ch = 420;
  rr(cx, cy, cw, ch, 18, '#ffffff');
  roundRectPath(ctx, cx + 0.5, cy + 0.5, cw - 1, ch - 1, 18);
  ctx.strokeStyle = 'rgba(0,0,0,0.07)';
  ctx.stroke();
  text('Activité', cx + 26, cy + 38, font(600, 18), '#17171a');
  text('Tâches terminées par jour', cx + 26, cy + 64, font(400, 13.5), '#8b867e');
  ['7 j', '30 j', '90 j'].forEach((l, i) => {
    const x = cx + cw - 190 + i * 56;
    if (i === 1) rr(x - 22, cy + 24, 48, 28, 14, '#17171a');
    text(l, x + 2, cy + 38.5, font(600, 13), i === 1 ? '#fff' : '#8b867e', 'center');
  });
  const gx = cx + 30;
  const gy = cy + 100;
  const gw = cw - 60;
  const gh = ch - 150;
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(gx, gy + (gh * i) / 4 + 0.5);
    ctx.lineTo(gx + gw, gy + (gh * i) / 4 + 0.5);
    ctx.stroke();
  }
  const rnd = seeded(7);
  const pts: [number, number][] = [];
  const N = 30;
  let v = 0.35;
  for (let i = 0; i < N; i++) {
    v = Math.min(0.92, Math.max(0.12, v + (rnd() - 0.42) * 0.16));
    pts.push([gx + (gw * i) / (N - 1), gy + gh * (1 - v)]);
  }
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < N; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const mx = (x0 + x1) / 2;
      ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
    }
  };
  trace();
  ctx.lineTo(gx + gw, gy + gh);
  ctx.lineTo(gx, gy + gh);
  ctx.closePath();
  const area = ctx.createLinearGradient(0, gy, 0, gy + gh);
  area.addColorStop(0, 'rgba(255,106,61,0.26)');
  area.addColorStop(1, 'rgba(255,106,61,0)');
  ctx.fillStyle = area;
  ctx.fill();
  trace();
  ctx.strokeStyle = '#ff6a3d';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  const last = pts[N - 1];
  ctx.beginPath();
  ctx.arc(last[0], last[1], 7, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.stroke();
  ['12 avr.', '19 avr.', '26 avr.', '3 mai', '10 mai'].forEach((l, i) => {
    text(l, gx + (gw * i) / 4, gy + gh + 26, font(400, 12.5), '#a39e95', i === 0 ? 'left' : i === 4 ? 'right' : 'center');
  });

  // right column: team list
  const lx = 1258;
  rr(lx, cy, 310, ch, 18, '#ffffff');
  roundRectPath(ctx, lx + 0.5, cy + 0.5, 309, ch - 1, 18);
  ctx.strokeStyle = 'rgba(0,0,0,0.07)';
  ctx.lineWidth = 1;
  ctx.stroke();
  text('Équipe', lx + 24, cy + 38, font(600, 18), '#17171a');
  const team: [string, string, string, number][] = [
    ['Camille R.', 'Design', '#d9d2f7', 0.86],
    ['Noa L.', 'Produit', '#cfe7dc', 0.64],
    ['Sacha M.', 'Front', '#fbdccd', 0.72],
    ['Inès B.', 'Contenu', '#d3e3fb', 0.41],
    ['Malo T.', 'Données', '#f6e6b8', 0.55],
  ];
  team.forEach(([name, role, color, p], i) => {
    const y = cy + 96 + i * 64;
    ctx.beginPath();
    ctx.arc(lx + 44, y, 19, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    text(name, lx + 76, y - 9, font(600, 14.5), '#17171a');
    text(role, lx + 76, y + 11, font(400, 12.5), '#8b867e');
    rr(lx + 190, y - 3, 96, 6, 3, '#efece7');
    rr(lx + 190, y - 3, 96 * p, 6, 3, '#17171a');
  });

  // bottom: task table
  const ty = 722;
  rr(cx, ty, 1240, 250, 18, '#ffffff');
  roundRectPath(ctx, cx + 0.5, ty + 0.5, 1239, 249, 18);
  ctx.strokeStyle = 'rgba(0,0,0,0.07)';
  ctx.stroke();
  text('À faire cette semaine', cx + 26, ty + 38, font(600, 18), '#17171a');
  const tasks: [string, string, string, string][] = [
    ['Valider la page d’accueil', 'Refonte du site', 'En revue', '#3f7dff'],
    ['Préparer les visuels de lancement', 'Lancement juin', 'En cours', '#ff6a3d'],
    ['Tester le parcours d’inscription', 'App mobile', 'Terminé', '#22b07d'],
    ['Écrire la note de version', 'App mobile', 'À faire', '#8b867e'],
  ];
  tasks.forEach(([t, p, s, color], i) => {
    const y = ty + 86 + i * 42;
    ctx.fillStyle = 'rgba(0,0,0,0.05)';
    ctx.fillRect(cx + 26, y - 21, 1188, 1);
    roundRectPath(ctx, cx + 27, y - 9, 18, 18, 6);
    ctx.strokeStyle = s === 'Terminé' ? '#22b07d' : '#cfcac2';
    ctx.lineWidth = 1.6;
    if (s === 'Terminé') {
      ctx.fillStyle = '#22b07d';
      ctx.fill();
    }
    ctx.stroke();
    text(t, cx + 60, y, font(500, 15), '#17171a');
    text(p, cx + 620, y, font(400, 14), '#8b867e');
    ctx.font = font(600, 12.5);
    const sw = ctx.measureText(s).width + 22;
    rr(cx + 1214 - sw, y - 13, sw, 26, 13, color + '1f');
    text(s, cx + 1214 - sw / 2, y + 0.5, font(600, 12.5), color, 'center');
  });
  return c;
}
