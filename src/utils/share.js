// Shareable leaderboard card.
//
// Renders the toppers list onto a canvas as a poster-shaped image and offers
// it through the native share sheet, a direct download, or a link out to the
// usual social apps. Everything here is dependency-free and draws with the
// plain 2D context — the app ships no chart/image libraries and this is not
// worth adding one for.
//
// Only rank, name, points and progress ever reach the card. Contact details
// are deliberately left out: the leaderboard is shareable, a student's phone
// number is not.

import { showModal, showToast, getInitials } from './ui.js';

const CARD_W = 1080;
const CARD_H = 1350;
const MAX_ROWS = 10;

// ============================================================
// CANVAS HELPERS
// ============================================================

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  // Safari < 16 has no roundRect — trace it by hand.
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// Trim to fit a pixel width, adding an ellipsis. Long names are common and an
// overflowing one would run straight through the points column.
function fitText(ctx, text, maxWidth) {
  const str = String(text ?? '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(str.slice(0, mid) + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return str.slice(0, lo).trimEnd() + '…';
}

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const font = (weight, size) => `${weight} ${size}px ${FONT}`;

// Gold / silver / bronze accents for the top three rows.
const MEDALS = [
  { ring: '#ffd76a', glow: 'rgba(255,199,64,0.45)'  },
  { ring: '#cfd8e6', glow: 'rgba(198,212,232,0.35)' },
  { ring: '#e0a06a', glow: 'rgba(214,146,84,0.35)'  },
];

// A stable, pleasant avatar colour per name — same input, same colour, so a
// student recognises themselves across two different cards.
function avatarColor(name) {
  const str = String(name || '');
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  return `hsl(${hue}, 62%, 58%)`;
}

// ============================================================
// CARD RENDERER
// ============================================================

/**
 * Draw the leaderboard poster.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} opts
 * @param {string} opts.title      Headline, e.g. "Top Performers".
 * @param {string} opts.subtitle   Course or subject name.
 * @param {Array}  opts.toppers    [{ name, points, max, progress }]
 * @param {string} [opts.footnote] Small print under the list.
 */
export function drawTopperCard(canvas, { title, subtitle, toppers, footnote }) {
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const rows = (toppers || []).slice(0, MAX_ROWS);

  // ── Background: deep navy wash with two coloured glows ──
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, '#0a1730');
  bg.addColorStop(0.55, '#071326');
  bg.addColorStop(1, '#0d1a34');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glowA = ctx.createRadialGradient(CARD_W * 0.15, 120, 0, CARD_W * 0.15, 120, 620);
  glowA.addColorStop(0, 'rgba(79,70,229,0.42)');
  glowA.addColorStop(1, 'rgba(79,70,229,0)');
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  const glowB = ctx.createRadialGradient(CARD_W * 0.9, CARD_H * 0.92, 0, CARD_W * 0.9, CARD_H * 0.92, 560);
  glowB.addColorStop(0, 'rgba(251,220,47,0.20)');
  glowB.addColorStop(1, 'rgba(251,220,47,0)');
  ctx.fillStyle = glowB;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // ── Header ──
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fbdc2f';
  ctx.font = font(700, 26);
  ctx.letterSpacing = '6px';
  ctx.fillText('EXAMPREPTOOL · MENTORSHIP', 72, 116);
  ctx.letterSpacing = '0px';

  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 76);
  ctx.fillText(fitText(ctx, title || 'Top Performers', CARD_W - 144), 72, 208);

  ctx.fillStyle = '#c3c0ff';
  ctx.font = font(600, 34);
  ctx.fillText(fitText(ctx, subtitle || '', CARD_W - 144), 72, 262);

  // Divider
  const rule = ctx.createLinearGradient(72, 0, CARD_W - 72, 0);
  rule.addColorStop(0, 'rgba(195,192,255,0.55)');
  rule.addColorStop(1, 'rgba(195,192,255,0)');
  ctx.fillStyle = rule;
  ctx.fillRect(72, 296, CARD_W - 144, 3);

  // ── Rows ──
  // Fit the list into the space between the header rule and the footer. A
  // fixed row height overflowed onto the footer at ten rows and left the card
  // half empty at three, so size the rows from what is actually available.
  const LIST_TOP = 344;
  const LIST_BOTTOM = CARD_H - 120;
  const avail = LIST_BOTTOM - LIST_TOP;
  const count = Math.max(rows.length, 1);
  const gap = rows.length > 6 ? 10 : 18;
  const maxRowH = rows.length <= 5 ? 132 : 100;
  const rowH = Math.max(56, Math.min(maxRowH, Math.floor((avail - gap * (count - 1)) / count)));
  const listHeight = count * rowH + gap * (count - 1);
  // Short lists sit centred in the space rather than clinging to the header.
  const listTop = LIST_TOP + Math.max(0, Math.floor((avail - listHeight) / 2));

  if (rows.length === 0) {
    ctx.fillStyle = 'rgba(215,227,253,0.6)';
    ctx.font = font(500, 34);
    ctx.fillText('No ranked students yet.', 72, LIST_TOP + 60);
  }

  rows.forEach((row, i) => {
    const y = listTop + i * (rowH + gap);
    const medal = MEDALS[i];

    // Row plate — the top three get a brighter plate and a coloured edge.
    ctx.save();
    if (medal) {
      ctx.shadowColor = medal.glow;
      ctx.shadowBlur = 34;
    }
    roundRect(ctx, 72, y, CARD_W - 144, rowH, 22);
    ctx.fillStyle = medal ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.045)';
    ctx.fill();
    ctx.restore();

    roundRect(ctx, 72, y, CARD_W - 144, rowH, 22);
    ctx.strokeStyle = medal ? medal.ring : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = medal ? 2.5 : 1.5;
    ctx.stroke();

    // Rank chip
    const chipCx = 128;
    const chipCy = y + rowH / 2;
    ctx.beginPath();
    ctx.arc(chipCx, chipCy, 30, 0, Math.PI * 2);
    ctx.fillStyle = medal ? medal.ring : 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.fillStyle = medal ? '#0a1730' : '#d7e3fd';
    ctx.font = font(800, 30);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), chipCx, chipCy + 1);

    // Avatar
    const avCx = 202;
    ctx.beginPath();
    ctx.arc(avCx, chipCy, 30, 0, Math.PI * 2);
    ctx.fillStyle = avatarColor(row.name);
    ctx.fill();
    ctx.fillStyle = '#0a1730';
    ctx.font = font(700, 24);
    ctx.fillText(getInitials(row.name || ''), avCx, chipCy + 1);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Baseline of the name sits just above the middle; the progress bar goes
    // just below it. Both scale with the row so tall and short rows both
    // stay balanced.
    const nameLift = Math.round(rowH * 0.05) + 1;
    const barDrop  = Math.round(rowH * 0.18);

    // Name + points
    const nameX = 254;
    const pointsText = row.max
      ? `${Number(row.points) || 0} / ${Number(row.max) || 0} pts`
      : `${Number(row.points) || 0} pts`;
    ctx.font = font(700, 30);
    const pointsW = ctx.measureText(pointsText).width;
    const nameMax = CARD_W - 144 - (nameX - 72) - pointsW - 56;

    ctx.fillStyle = '#ffffff';
    ctx.font = font(650, 34);
    ctx.fillText(fitText(ctx, row.name || 'Student', nameMax), nameX, chipCy - nameLift);

    // Progress bar under the name
    const barW = nameMax;
    const barY = chipCy + barDrop;
    const pct = Math.max(0, Math.min(Number(row.progress) || 0, 100));
    roundRect(ctx, nameX, barY, barW, 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    if (pct > 0) {
      const fill = ctx.createLinearGradient(nameX, 0, nameX + barW, 0);
      fill.addColorStop(0, medal ? medal.ring : '#7c74ff');
      fill.addColorStop(1, '#c3c0ff');
      roundRect(ctx, nameX, barY, Math.max(barW * (pct / 100), 8), 8, 4);
      ctx.fillStyle = fill;
      ctx.fill();
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = medal ? medal.ring : '#c3c0ff';
    ctx.font = font(700, 30);
    ctx.fillText(pointsText, CARD_W - 104, chipCy - nameLift);

    ctx.fillStyle = 'rgba(215,227,253,0.55)';
    ctx.font = font(600, 22);
    ctx.fillText(`${pct}%`, CARD_W - 104, barY + 10);
    ctx.textAlign = 'left';
  });

  // ── Footer ──
  ctx.fillStyle = 'rgba(215,227,253,0.55)';
  ctx.font = font(500, 26);
  ctx.fillText(fitText(ctx, footnote || '', CARD_W - 300), 72, CARD_H - 68);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#fbdc2f';
  ctx.font = font(700, 28);
  ctx.fillText('exampreptool.com', CARD_W - 72, CARD_H - 68);
  ctx.textAlign = 'left';
}

// ============================================================
// SHARE PLUMBING
// ============================================================

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not render the image'))), 'image/png');
  });
}

/** Plain-text version, for apps that take text but not an image. */
export function buildShareText({ title, subtitle, toppers, shareUrl }) {
  const lines = [`🏆 ${title}${subtitle ? ` — ${subtitle}` : ''}`, ''];
  (toppers || []).slice(0, MAX_ROWS).forEach((t, i) => {
    const medal = ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
    lines.push(`${medal} ${t.name || 'Student'} — ${Number(t.points) || 0}${t.max ? `/${t.max}` : ''} pts`);
  });
  lines.push('', 'Track your prep on ExamPrepTool Mentorship 📚');
  if (shareUrl) lines.push(shareUrl);
  return lines.join('\n');
}

const SHARE_URL = 'https://exampreptool.com/';

const NETWORKS = [
  { id: 'whatsapp', label: 'WhatsApp', icon: '💬', color: '#25D366',
    href: (t, u) => `https://wa.me/?text=${encodeURIComponent(`${t}\n${u}`)}` },
  { id: 'telegram', label: 'Telegram', icon: '✈️', color: '#29A9EB',
    href: (t, u) => `https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(t)}` },
  { id: 'x', label: 'X', icon: '𝕏', color: '#1d1d1f',
    href: (t, u) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(t)}&url=${encodeURIComponent(u)}` },
  { id: 'linkedin', label: 'LinkedIn', icon: '💼', color: '#0A66C2',
    href: (_t, u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}` },
  { id: 'facebook', label: 'Facebook', icon: '📘', color: '#1877F2',
    href: (t, u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}&quote=${encodeURIComponent(t)}` },
];

function slugForFile(text) {
  return String(text || 'toppers').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'toppers';
}

/**
 * Open the share sheet for a toppers list.
 *
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.subtitle
 * @param {Array}  opts.toppers   [{ name, points, max, progress }]
 * @param {string} [opts.footnote]
 */
export function shareToppers({ title, subtitle, toppers, footnote }) {
  const rows = (toppers || []).slice(0, MAX_ROWS);
  const stamp = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const note = footnote || `Leaderboard as of ${stamp}`;
  const text = buildShareText({ title, subtitle, toppers: rows, shareUrl: '' });
  const fileName = `${slugForFile(subtitle || title)}-toppers.png`;

  const content = `
    <div class="share-sheet">
      <div class="share-preview">
        <canvas id="share-canvas" aria-label="Leaderboard image preview"></canvas>
      </div>
      <div class="share-actions">
        <button class="btn btn-primary share-primary-btn" id="share-native-btn">📤 Share image</button>
        <button class="btn btn-secondary" id="share-download-btn">⬇️ Download PNG</button>
        <button class="btn btn-secondary" id="share-copy-btn">📋 Copy text</button>
      </div>
      <div class="share-networks">
        ${NETWORKS.map(n => `
          <button class="share-network" data-network="${n.id}" style="--net-color:${n.color}" title="Share on ${n.label}">
            <span class="share-network-icon">${n.icon}</span>
            <span class="share-network-label">${n.label}</span>
          </button>
        `).join('')}
      </div>
      <p class="share-hint">
        Social apps can't attach the image from a link — download it first, then
        pick it in the app after the caption opens.
      </p>
    </div>
  `;

  const overlay = showModal('Share the leaderboard', content);
  const canvas = overlay.querySelector('#share-canvas');
  if (!canvas) return overlay;

  try {
    drawTopperCard(canvas, { title, subtitle, toppers: rows, footnote: note });
  } catch (err) {
    console.error('Could not draw the share card:', err);
    showToast('Could not render the image', 'error');
  }

  const nativeBtn = overlay.querySelector('#share-native-btn');
  // navigator.share exists on desktop Chrome but rejects files — feature-detect
  // the file path specifically, or the button silently does nothing there.
  const canShareFiles = typeof navigator !== 'undefined'
    && typeof navigator.canShare === 'function'
    && typeof File === 'function';

  if (!canShareFiles && nativeBtn) {
    nativeBtn.textContent = '⬇️ Save image';
  }

  const downloadImage = async () => {
    const blob = await canvasToBlob(canvas);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  nativeBtn?.addEventListener('click', async () => {
    try {
      const blob = await canvasToBlob(canvas);
      if (canShareFiles) {
        const file = new File([blob], fileName, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title, text });
          return;
        }
      }
      await downloadImage();
      showToast('Image saved — attach it in your app of choice', 'success');
    } catch (err) {
      // A user dismissing the OS share sheet lands here; that is not an error.
      if (err?.name === 'AbortError') return;
      console.error('Share failed:', err);
      showToast('Could not share the image', 'error');
    }
  });

  overlay.querySelector('#share-download-btn')?.addEventListener('click', async () => {
    try {
      await downloadImage();
      showToast('Image downloaded', 'success');
    } catch (err) {
      console.error('Download failed:', err);
      showToast('Could not download the image', 'error');
    }
  });

  overlay.querySelector('#share-copy-btn')?.addEventListener('click', async () => {
    const full = buildShareText({ title, subtitle, toppers: rows, shareUrl: SHARE_URL });
    try {
      await navigator.clipboard.writeText(full);
      showToast('Copied to clipboard', 'success');
    } catch {
      showToast('Clipboard blocked — select the text manually', 'warning');
    }
  });

  overlay.querySelectorAll('.share-network').forEach(btn => {
    btn.addEventListener('click', () => {
      const net = NETWORKS.find(n => n.id === btn.dataset.network);
      if (!net) return;
      window.open(net.href(text, SHARE_URL), '_blank', 'noopener,noreferrer');
    });
  });

  return overlay;
}

/** Map a ranking row (course or subject scoped) onto the card's row shape. */
export function toTopperRows(rankings, { pointsKey = 'totalPoints', maxKey = 'courseMax' } = {}) {
  return (rankings || []).slice(0, MAX_ROWS).map(r => {
    const points = Number(r[pointsKey]) || 0;
    const max = Number(r[maxKey]) || 0;
    const progress = r.progress != null
      ? Number(r.progress) || 0
      : (max > 0 ? Math.round((points / max) * 100) : 0);
    return { name: r.name || 'Student', points, max, progress };
  });
}
