# Chitti — Personal Chit Manager (iPhone PWA)

An iPhone-first Progressive Web App for managing personal fixed-chart chits (**₹1L, ₹2L, ₹5L, ₹10L**, plus **custom plans**), monthly collections, post-lift installments, WhatsApp reminders & receipts, foreman cash-flow, and read-only Member Passbooks.

## Install on iPhone (No Mac or App Store Required)
1. Open the live GitHub Pages URL in **Safari** on your iPhone:
   `https://saigoutham2510.github.io/chitti-ios-app/`
2. Tap the **Share** button (bottom bar).
3. Tap **Add to Home Screen** → **Add**.

It installs with a custom iOS icon and launches full-screen just like a native iPhone app.

## Key Features
- **Exact Chitti Presets:** ₹1L, ₹2L, ₹5L, and ₹10L (20 months, 5% base installment, payout from 95% → 114%, +1% post-lift extra starting the **next month** after lifting, yielding a clean 5% monthly foreman cut).
- **Custom Chit Plans:** Configure any chit value, duration, base installment, post-lift extra, and payout step.
- **Multi-Slot Members:** Assign multiple tickets/slots to the same subscriber within any group.
- **Partial & Split Payments:** Record partial or full payments via **UPI / Cash / Bank** with dates and notes.
- **One-Tap WhatsApp Integration:** Send payment reminders (with your UPI ID), payment receipts, lift confirmations, and member passbook links directly via WhatsApp.
- **Member Self-View Passbook:** Generate a private read-only URL (`#member=...`) per member so they can inspect their own payment history, lift status, and "What-If" lift calculator on their iPhone.
- **Foreman Cash-Flow Dashboard:** Track active month collection progress, pending/overdue slots, payouts disbursed, and commission earned.
- **Security & Cloud Backup:** Optional 4-digit iPhone PIN lock, CSV/Excel group export, JSON backup/restore (for iCloud Drive / Files), and optional private **GitHub Gist** cloud sync across devices.

## Local Development
```bash
npm install
npm run dev
```
