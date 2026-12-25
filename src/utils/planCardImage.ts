import { formatINR, getMonthPayout, simulateLift } from './chitMath';

export interface ShareableChitPlan {
  chitValue: number;
  durationMonths: number;
  baseInstallment: number;
  postLiftExtra: number;
  month1Payout: number;
  monthlyIncrement: number;
  customPayouts?: Record<number, number>;
}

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

export async function renderChitPlanCardBlob(plan: ShareableChitPlan): Promise<Blob> {
  const duration = Math.max(2, plan.durationMonths);
  const isFixed = plan.postLiftExtra === 0;
  const postLiftMonthly = plan.baseInstallment + plan.postLiftExtra;
  const sims = Array.from({ length: duration }, (_, i) => simulateLift(plan, i + 1));

  const earlySim = sims[0];
  const breakEvenSim = sims.find((s) => s.netDifference >= 0) ?? null;
  const finalSim = sims[sims.length - 1];

  const rowsPerCol = Math.ceil(duration / 2);
  const rowH = 34;

  const W = 720;
  const pad = 28;
  const headerH = 178;
  const stepsH = 114;
  const cardsH = 112;
  const tableHeaderH = 44;
  const tableBodyH = rowsPerCol * rowH + 16;
  const footerH = 46;
  const gap = 16;

  const H =
    pad +
    headerH +
    gap +
    stepsH +
    gap +
    cardsH +
    gap +
    tableHeaderH +
    tableBodyH +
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

  // 1. Emerald Hero Header Card
  const grad = ctx.createLinearGradient(pad, y, W - pad, y + headerH);
  grad.addColorStop(0, '#0e4d3a');
  grad.addColorStop(1, '#072d22');
  drawRoundedRect(ctx, pad, y, W - pad * 2, headerH, 20);
  ctx.fillStyle = grad;
  ctx.fill();

  // Title & Badge
  ctx.fillStyle = '#f5dfa2';
  ctx.font = `700 13px ${fontSans}`;
  ctx.fillText('CHIT PLAN OVERVIEW', pad + 22, y + 32);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 30px ${fontSans}`;
  ctx.fillText(`${formatINR(plan.chitValue)} Chit Plan`, pad + 22, y + 68);

  const badgeText = `${duration} Months • ${isFixed ? 'Fixed' : 'Regular'}`;
  ctx.font = `700 13px ${fontSans}`;
  const badgeW = ctx.measureText(badgeText).width + 24;
  drawRoundedRect(ctx, W - pad - 22 - badgeW, y + 24, badgeW, 28, 14);
  ctx.fillStyle = 'rgba(245, 223, 162, 0.2)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 223, 162, 0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#f5dfa2';
  ctx.fillText(badgeText, W - pad - 22 - badgeW + 12, y + 43);

  // 3 Header Metrics
  const mTop = y + 92;
  const mGap = 10;
  const mW = (W - pad * 2 - 44 - mGap * 2) / 3;
  const headerMetrics = [
    {
      label: isFixed ? 'FIXED MONTHLY' : 'BEFORE LIFT',
      val: `${formatINR(plan.baseInstallment)}/mo`,
      color: '#ffffff',
    },
    {
      label: 'AFTER LIFT',
      val: isFixed ? 'Same (No Extra)' : `${formatINR(postLiftMonthly)}/mo`,
      color: '#f5dfa2',
    },
    {
      label: 'DUE WINDOW',
      val: '1st – 10th • UPI/Bank/Cash',
      color: '#a7f3d0',
    },
  ];

  headerMetrics.forEach((m, idx) => {
    const mx = pad + 22 + idx * (mW + mGap);
    drawRoundedRect(ctx, mx, mTop, mW, 64, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = `700 10.5px ${fontSans}`;
    ctx.fillText(m.label, mx + 12, mTop + 22);
    ctx.fillStyle = m.color;
    ctx.font = `800 ${idx === 2 ? 12.5 : 17}px ${fontSans}`;
    ctx.fillText(m.val, mx + 12, mTop + 47);
  });

  y += headerH + gap;

  // 2. How It Works (3 Simple Steps)
  drawRoundedRect(ctx, pad, y, W - pad * 2, stepsH, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#dde6e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#0e4d3a';
  ctx.font = `800 13px ${fontSans}`;
  ctx.fillText('HOW IT WORKS — 3 SIMPLE STEPS', pad + 18, y + 26);

  const steps = [
    `1. Pay ${formatINR(plan.baseInstallment)}/month between the 1st and 10th of every month.`,
    `2. Lift in any month you need cash — fixed payout amount, zero bidding.`,
    isFixed
      ? `3. Even after lifting, your payment stays fixed at ${formatINR(plan.baseInstallment)}/mo till Month ${duration}.`
      : `3. From the next month after lifting, pay ${formatINR(postLiftMonthly)}/mo (+${formatINR(plan.postLiftExtra)}) till Month ${duration}.`,
  ];
  ctx.fillStyle = '#23302a';
  ctx.font = `600 13.5px ${fontSans}`;
  steps.forEach((line, idx) => {
    ctx.fillText(line, pad + 18, y + 52 + idx * 23);
  });

  y += stepsH + gap;

  // 3. Profit vs Early-Lift Example Cards
  const scenarioItems = [
    {
      title: 'EARLY LIFT (MONTH 1)',
      payout: earlySim.payout,
      paid: earlySim.totalPaid,
      net: earlySim.netDifference,
      bg: '#fef2f2',
      border: '#fecaca',
      accent: '#dc2626',
    },
    ...(breakEvenSim && breakEvenSim.liftMonth !== 1 && breakEvenSim.liftMonth !== duration
      ? [
          {
            title: `BREAK-EVEN (MONTH ${breakEvenSim.liftMonth})`,
            payout: breakEvenSim.payout,
            paid: breakEvenSim.totalPaid,
            net: breakEvenSim.netDifference,
            bg: '#fefce8',
            border: '#fde68a',
            accent: '#b45309',
          },
        ]
      : []),
    {
      title: `WAIT TILL END (MONTH ${duration})`,
      payout: finalSim.payout,
      paid: finalSim.totalPaid,
      net: finalSim.netDifference,
      bg: '#ecfdf5',
      border: '#a7f3d0',
      accent: '#047857',
    },
  ];

  const scGap = 12;
  const scW = (W - pad * 2 - scGap * (scenarioItems.length - 1)) / scenarioItems.length;
  scenarioItems.forEach((sc, idx) => {
    const sx = pad + idx * (scW + scGap);
    drawRoundedRect(ctx, sx, y, scW, cardsH, 15);
    ctx.fillStyle = sc.bg;
    ctx.fill();
    ctx.strokeStyle = sc.border;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = sc.accent;
    ctx.font = `800 11px ${fontSans}`;
    ctx.fillText(sc.title, sx + 14, y + 24);

    ctx.fillStyle = '#111827';
    ctx.font = `800 20px ${fontSans}`;
    ctx.fillText(`Get ${formatINR(sc.payout)}`, sx + 14, y + 54);

    ctx.fillStyle = '#4b5563';
    ctx.font = `600 12.5px ${fontSans}`;
    ctx.fillText(`Total Paid: ${formatINR(sc.paid)}`, sx + 14, y + 76);

    const pct = sc.paid > 0 ? ((sc.net / sc.paid) * 100).toFixed(1) : '0.0';
    const netLabel =
      sc.net === 0
        ? '₹0 (Break-Even)'
        : sc.net > 0
        ? `+${formatINR(sc.net)} (+${pct}% Profit)`
        : `${formatINR(sc.net)} (${pct}% Cost)`;
    ctx.fillStyle = sc.accent;
    ctx.font = `800 12.5px ${fontSans}`;
    ctx.fillText(netLabel, sx + 14, y + 98);
  });

  y += cardsH + gap;

  // 4. Clean 2-Column Month-by-Month Payout & Profit/Cost Chart
  const totalTableH = tableHeaderH + tableBodyH;
  drawRoundedRect(ctx, pad, y, W - pad * 2, totalTableH, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#dde6e1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#0e4d3a';
  ctx.font = `800 13.5px ${fontSans}`;
  ctx.fillText('MONTH-BY-MONTH PAYOUT & PROFIT / COST', pad + 18, y + 28);

  ctx.fillStyle = '#6b7280';
  ctx.font = `600 11.5px ${fontSans}`;
  const legendTxt = 'Red = Early-cash cost  •  Green = Profit bonus';
  const legendW = ctx.measureText(legendTxt).width;
  ctx.fillText(legendTxt, W - pad - 18 - legendW, y + 28);

  const colGap = 18;
  const colW = (W - pad * 2 - 36 - colGap) / 2;
  const startY = y + tableHeaderH;

  for (let col = 0; col < 2; col++) {
    const cx = pad + 18 + col * (colW + colGap);
    for (let r = 0; r < rowsPerCol; r++) {
      const mIndex = col * rowsPerCol + r;
      if (mIndex >= duration) break;
      const s = sims[mIndex];
      const ry = startY + r * rowH;

      if (r % 2 === 0) {
        drawRoundedRect(ctx, cx, ry, colW, rowH - 2, 7);
        ctx.fillStyle = '#f8faf9';
        ctx.fill();
      }

      // Month badge
      ctx.fillStyle = '#374151';
      ctx.font = `800 12.5px ${fontSans}`;
      ctx.fillText(`M${String(s.liftMonth).padStart(2, '0')}`, cx + 10, ry + 21);

      // Payout amount
      ctx.fillStyle = '#0e4d3a';
      ctx.font = `800 13.5px ${fontSans}`;
      ctx.fillText(formatINR(getMonthPayout(plan, s.liftMonth)), cx + 60, ry + 21);

      // Net Profit / Cost right-aligned
      const netStr =
        s.netDifference === 0
          ? 'Break-Even'
          : `${s.netDifference > 0 ? '+' : ''}${formatINR(s.netDifference)}`;
      ctx.fillStyle =
        s.netDifference < 0 ? '#dc2626' : s.netDifference > 0 ? '#047857' : '#b45309';
      ctx.font = `700 12.5px ${fontSans}`;
      const nw = ctx.measureText(netStr).width;
      ctx.fillText(netStr, cx + colW - 10 - nw, ry + 21);
    }
  }

  y += totalTableH + gap;

  // 5. Footer
  drawRoundedRect(ctx, pad, y, W - pad * 2, footerH, 12);
  ctx.fillStyle = '#eaf2ee';
  ctx.fill();
  ctx.fillStyle = '#0e4d3a';
  ctx.font = `700 13px ${fontSans}`;
  const footerText = `Payout increases +${formatINR(plan.monthlyIncrement)} every month  •  Reply to confirm your slot`;
  const fw = ctx.measureText(footerText).width;
  ctx.fillText(footerText, (W - fw) / 2, y + 28);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not generate image'));
      },
      'image/png',
      1.0
    );
  });
}

export async function shareOrDownloadChitPlanImage(
  plan: ShareableChitPlan
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await renderChitPlanCardBlob(plan);
  const lakhs = (plan.chitValue / 100000).toString().replace(/\.0+$/, '');
  const filename = `Jade-Chit-Plan-${lakhs}L-${plan.durationMonths}m.png`;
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
        title: `${formatINR(plan.chitValue)} Chit Plan`,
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
