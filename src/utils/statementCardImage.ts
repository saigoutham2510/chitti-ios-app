import type { Member, MoneyLoan, PersonChit } from '../types';
import {
  formatCompactINR,
  formatINR,
  getCalendarMonthLabel,
  getChitDisplayName,
  getChitLifetimeSummary,
  getChitMonthState,
  getChitPaymentsForMonth,
  getMonthPayout,
} from './chitMath';
import { getLoanLiveSummary } from './interestMath';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export interface StatementImageInput {
  member: Member;
  chits: PersonChit[];
  loans?: MoneyLoan[];
  includeInterest?: boolean;
}

export async function renderMemberStatementBlob({
  member,
  chits,
  loans = [],
  includeInterest = false,
}: StatementImageInput): Promise<Blob> {
  const activeChits = chits.filter((c) => c.status === 'active');
  const displayChits = activeChits.length > 0 ? activeChits : chits;
  const activeLoans = includeInterest ? loans.filter((l) => l.status === 'active') : [];

  let totalDue = 0;
  let totalPaid = 0;
  for (const c of displayChits) {
    const life = getChitLifetimeSummary(c);
    totalDue += life.overdueTillCurrent;
    totalPaid += life.totalPaid;
  }
  for (const l of activeLoans) {
    const sum = getLoanLiveSummary(l);
    totalDue += sum.interestBalanceDue;
    totalPaid += sum.interestPaid;
  }

  const W = 720;
  const pad = 26;
  const gap = 14;
  const headerH = 166;
  const cols = 5;
  const cellH = 52;
  const cellGap = 7;

  const chitHeights = displayChits.map((c) => {
    const rows = Math.ceil(c.durationMonths / cols);
    return 104 + rows * cellH + Math.max(0, rows - 1) * cellGap + 18;
  });

  const loanBlockH = activeLoans.length > 0 ? 44 + activeLoans.length * 64 + 10 : 0;
  const footerH = 42;

  const H =
    pad +
    headerH +
    displayChits.reduce((sum, _, idx) => sum + gap + chitHeights[idx], 0) +
    (loanBlockH > 0 ? gap + loanBlockH : 0) +
    gap +
    footerH +
    pad;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(scale, scale);

  const fontSans = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  // Background
  ctx.fillStyle = '#f4f7f5';
  ctx.fillRect(0, 0, W, H);

  let y = pad;

  // 1. Header Card
  const grad = ctx.createLinearGradient(pad, y, W - pad, y + headerH);
  grad.addColorStop(0, '#0e4d3a');
  grad.addColorStop(1, '#072d22');
  drawRoundedRect(ctx, pad, y, W - pad * 2, headerH, 20);
  ctx.fillStyle = grad;
  ctx.fill();

  const todayStr = new Date().toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  ctx.fillStyle = '#f5dfa2';
  ctx.font = `700 12px ${fontSans}`;
  ctx.fillText('PAYMENT STATEMENT', pad + 20, y + 30);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `600 12px ${fontSans}`;
  const dateW = ctx.measureText(todayStr).width;
  ctx.fillText(todayStr, W - pad - 20 - dateW, y + 30);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 26px ${fontSans}`;
  ctx.fillText(member.name, pad + 20, y + 64);

  // 3 Header Metrics
  const mTop = y + 84;
  const mGap = 10;
  const mW = (W - pad * 2 - 40 - mGap * 2) / 3;
  const metrics = [
    {
      label: totalDue > 0 ? 'PENDING DUE' : 'STATUS',
      val: totalDue > 0 ? formatINR(totalDue) : 'All Paid Up ✓',
      color: totalDue > 0 ? '#fecaca' : '#a7f3d0',
    },
    {
      label: 'TOTAL PAID',
      val: formatINR(totalPaid),
      color: '#ffffff',
    },
    {
      label: 'ACTIVE SLOTS',
      val:
        activeLoans.length > 0
          ? `${displayChits.length} Chit • ${activeLoans.length} Int`
          : `${displayChits.length} ${displayChits.length === 1 ? 'Chit' : 'Chits'}`,
      color: '#f5dfa2',
    },
  ];

  metrics.forEach((m, idx) => {
    const mx = pad + 20 + idx * (mW + mGap);
    drawRoundedRect(ctx, mx, mTop, mW, 62, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = `700 10.5px ${fontSans}`;
    ctx.fillText(m.label, mx + 12, mTop + 21);
    ctx.fillStyle = m.color;
    ctx.font = `800 17px ${fontSans}`;
    ctx.fillText(m.val, mx + 12, mTop + 46);
  });

  y += headerH;

  // 2. Each Chit Card with Visual Month Grid
  displayChits.forEach((c, idx) => {
    y += gap;
    const chH = chitHeights[idx];
    drawRoundedRect(ctx, pad, y, W - pad * 2, chH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#dde6e1';
    ctx.lineWidth = 1;
    ctx.stroke();

    const isFixed = c.durationMonths === 25 || c.postLiftExtra <= 0;
    const title = getChitDisplayName(c);
    ctx.fillStyle = '#111827';
    ctx.font = `800 16px ${fontSans}`;
    ctx.fillText(title, pad + 18, y + 29);

    const statusBadge =
      c.liftMonth !== null
        ? `Lifted M${c.liftMonth} (${formatCompactINR(getMonthPayout(c, c.liftMonth))})`
        : 'Not Lifted Yet';
    ctx.font = `700 11.5px ${fontSans}`;
    const sbW = ctx.measureText(statusBadge).width + 18;
    drawRoundedRect(ctx, W - pad - 18 - sbW, y + 12, sbW, 24, 12);
    ctx.fillStyle = c.liftMonth !== null ? '#fef3c7' : '#e7f3ee';
    ctx.fill();
    ctx.fillStyle = c.liftMonth !== null ? '#92400e' : '#0e4d3a';
    ctx.fillText(statusBadge, W - pad - 18 - sbW + 9, y + 28);

    const startMonthLabel = getCalendarMonthLabel(c.startMonth, 1);
    const endMonthLabel = getCalendarMonthLabel(c.startMonth, c.durationMonths);
    ctx.fillStyle = '#0e4d3a';
    ctx.font = `700 12.5px ${fontSans}`;
    ctx.fillText(
      `Start: ${startMonthLabel}   •   End: ${endMonthLabel}   (${c.durationMonths} Months)`,
      pad + 18,
      y + 49
    );

    const rateInfo = isFixed
      ? `${formatINR(c.baseInstallment)}/mo Fixed • Running M${c.currentMonth}/${c.durationMonths} (${getCalendarMonthLabel(c.startMonth, c.currentMonth)})`
      : `Pre ${formatINR(c.baseInstallment)}/mo • Post ${formatINR(c.baseInstallment + c.postLiftExtra)}/mo • Running M${c.currentMonth}/${c.durationMonths}`;
    ctx.fillStyle = '#4b5563';
    ctx.font = `600 11.8px ${fontSans}`;
    ctx.fillText(rateInfo, pad + 18, y + 68);

    // Legend line
    ctx.fillStyle = '#6b7280';
    ctx.font = `600 11px ${fontSans}`;
    ctx.fillText('Green = Paid (with mode)   •   Red = Due   •   Grey = Upcoming', pad + 18, y + 87);

    // Month Grid
    const gridX = pad + 18;
    const gridY = y + 100;
    const cellW = (W - pad * 2 - 36 - cellGap * (cols - 1)) / cols;

    for (let m = 1; m <= c.durationMonths; m++) {
      const r = Math.floor((m - 1) / cols);
      const col = (m - 1) % cols;
      const cx = gridX + col * (cellW + cellGap);
      const cy = gridY + r * (cellH + cellGap);

      const st = getChitMonthState(c, m);
      const entries = getChitPaymentsForMonth(c, m);
      const modes = Array.from(new Set(entries.map((e) => e.mode))).join('+');
      const moShort = getCalendarMonthLabel(c.startMonth, m).replace(/\s+\d{4}$/, '');

      let bg = '#f3f4f6';
      let border = '#e5e7eb';
      let titleColor = '#6b7280';
      let subColor = '#9ca3af';
      let subText = moShort;

      if (st.status === 'paid') {
        bg = '#ecfdf5';
        border = '#a7f3d0';
        titleColor = '#065f46';
        subColor = '#047857';
        subText = modes ? `✓ ${modes}` : 'Paid ✓';
      } else if (st.status === 'partial') {
        bg = '#fffbeb';
        border = '#fde68a';
        titleColor = '#92400e';
        subColor = '#b45309';
        subText = `Bal ${formatCompactINR(st.remaining)}`;
      } else if (m <= c.currentMonth) {
        bg = '#fef2f2';
        border = '#fecaca';
        titleColor = '#991b1b';
        subColor = '#dc2626';
        subText = `Due ${formatCompactINR(st.remaining)}`;
      }

      drawRoundedRect(ctx, cx, cy, cellW, cellH, 9);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = titleColor;
      ctx.font = `800 12px ${fontSans}`;
      ctx.fillText(`M${m} ${moShort}`, cx + 8, cy + 20);

      ctx.fillStyle = subColor;
      ctx.font = `700 11px ${fontSans}`;
      ctx.fillText(subText, cx + 8, cy + 39);
    }

    y += chH;
  });

  // 3. Optional Active Money Interest Section
  if (activeLoans.length > 0) {
    y += gap;
    drawRoundedRect(ctx, pad, y, W - pad * 2, loanBlockH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#dde6e1';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#92400e';
    ctx.font = `800 13.5px ${fontSans}`;
    ctx.fillText('MONEY ON INTEREST', pad + 18, y + 28);

    activeLoans.forEach((l, i) => {
      const sum = getLoanLiveSummary(l);
      const ly = y + 40 + i * 64;
      drawRoundedRect(ctx, pad + 18, ly, W - pad * 2 - 36, 54, 10);
      ctx.fillStyle = '#fffbeb';
      ctx.fill();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#111827';
      ctx.font = `800 14px ${fontSans}`;
      ctx.fillText(
        `Principal ${formatINR(sum.principalRemaining)} • ${formatINR(sum.monthlyInterestOnRemaining)}/mo`,
        pad + 30,
        ly + 23
      );

      ctx.fillStyle = sum.interestBalanceDue > 0 ? '#dc2626' : '#047857';
      ctx.font = `700 12.5px ${fontSans}`;
      ctx.fillText(
        sum.interestBalanceDue > 0
          ? `Interest Pending: ${formatINR(sum.interestBalanceDue)}`
          : `Interest Paid Up ✓ (Total paid: ${formatINR(sum.interestPaid)})`,
        pad + 30,
        ly + 43
      );
    });

    y += loanBlockH;
  }

  // 4. Footer
  y += gap;
  drawRoundedRect(ctx, pad, y, W - pad * 2, footerH, 12);
  ctx.fillStyle = '#eaf2ee';
  ctx.fill();
  ctx.fillStyle = '#0e4d3a';
  ctx.font = `700 12.5px ${fontSans}`;
  const footerText = 'Monthly payment window: 1st–10th  •  Pay via UPI, Bank Transfer, or Cash';
  const fw = ctx.measureText(footerText).width;
  ctx.fillText(footerText, (W - fw) / 2, y + 26);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not generate statement image'));
      },
      'image/png',
      1.0
    );
  });
}

export async function shareOrDownloadMemberStatementImage(
  input: StatementImageInput
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await renderMemberStatementBlob(input);
  const safeName = input.member.name
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30) || 'Member';
  const filename = `Jade-Statement-${safeName}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: `${input.member.name} Statement`,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
