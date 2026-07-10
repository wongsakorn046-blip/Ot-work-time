import { getWeeklySummary, getUserProfile } from '../data/repositories.js';
import { POLICY } from '../core/otCalculator.js';
import { ICONS } from '../icons.js';

const RISK_COLOR = {
  safe: { fill: 'var(--status-safe-fill)', text: 'status-safe', bg: 'bg-status-safe' },
  warning: { fill: 'var(--status-warning-fill)', text: 'status-warning', bg: 'bg-status-warning' },
  danger: { fill: 'var(--status-danger-fill)', text: 'status-danger', bg: 'bg-status-danger' },
};

/** สร้าง markup ของ SVG progress ring จากเปอร์เซ็นต์ที่ใช้ไปแล้ว */
function renderProgressRing(percentUsed, totalHours) {
  const r = 70;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - percentUsed / 100);
  return `
    <svg class="progress-ring" width="176" height="176" viewBox="0 0 176 176" role="img" aria-label="ชั่วโมงทำงานสัปดาห์นี้ ${totalHours} จาก ${POLICY.WEEKLY_MAX_HOURS} ชั่วโมง">
      <circle class="track" cx="88" cy="88" r="${r}" stroke-width="14"/>
      <circle class="fill" cx="88" cy="88" r="${r}" stroke-width="14"
        stroke="var(--ring-color)"
        stroke-dasharray="${circumference}"
        stroke-dashoffset="${circumference}"
        transform="rotate(-90 88 88)"
        data-target-offset="${offset}"/>
      <text class="value" x="88" y="86" text-anchor="middle" dominant-baseline="central">${totalHours}</text>
      <text class="label" x="88" y="110" text-anchor="middle" dominant-baseline="central">จาก ${POLICY.WEEKLY_MAX_HOURS} ชม.</text>
    </svg>`;
}

function buildSuggestionText(summary) {
  const { remainingHours, riskLevel, otHours } = summary;
  if (riskLevel === 'danger' && remainingHours === 0) {
    return `สัปดาห์นี้ครบเพดาน 60 ชม.แล้ว ไม่สามารถทำ OT เพิ่มได้อีก`;
  }
  if (riskLevel === 'danger') {
    return `เหลืออีกแค่ <strong>${remainingHours} ชม.</strong> ก็จะครบเพดานสัปดาห์นี้ โปรดวางแผนดี ๆ`;
  }
  return `สัปดาห์นี้ยังทำ OT ได้อีก <strong>${remainingHours} ชม.</strong> ก่อนถึงเพดาน 60 ชม.`;
}

function skeletonMarkup() {
  return `
    <div class="app-header">
      <div class="greet-row">
        <div><div class="skeleton" style="width:90px;height:12px;margin-bottom:6px"></div><div class="skeleton" style="width:130px;height:16px"></div></div>
        <div class="skeleton" style="width:38px;height:38px;border-radius:50%"></div>
      </div>
      <div class="progress-ring-wrap"><div class="skeleton" style="width:176px;height:176px;border-radius:50%"></div></div>
    </div>
    <div class="stat-grid">
      <div class="skeleton" style="height:64px"></div>
      <div class="skeleton" style="height:64px"></div>
    </div>`;
}

export async function renderDashboard(container) {
  container.innerHTML = `<div class="screen" id="dashboard-screen">${skeletonMarkup()}</div>`;

  const today = new Date().toISOString().slice(0, 10);
  const [summary, profile] = await Promise.all([getWeeklySummary(today), getUserProfile()]);

  const risk = RISK_COLOR[summary.riskLevel];
  const greetName = profile.name ? profile.name : 'เพื่อนพนักงาน';
  const hour = new Date().getHours();
  const greetTime = hour < 12 ? 'สวัสดีตอนเช้า' : hour < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';

  const screen = container.querySelector('#dashboard-screen');
  screen.innerHTML = `
    <div class="app-header" style="--ring-color:${risk.fill}">
      <div class="greet-row">
        <div>
          <div class="greet-sub">${greetTime}</div>
          <div class="greet-name">${escapeHtml(greetName)}</div>
        </div>
        <button class="icon-btn" aria-label="การแจ้งเตือน">${ICONS.bell}</button>
      </div>
      <div class="progress-ring-wrap">${renderProgressRing(summary.percentUsed, summary.totalHours)}</div>
      <div class="suggestion-pill">${buildSuggestionText(summary)}</div>
    </div>

    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-label">ชั่วโมงปกติ</div>
        <div class="stat-value">${summary.normalHours.toFixed(1)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">ชั่วโมง OT</div>
        <div class="stat-value" style="color:#D85A30">${summary.otHours.toFixed(1)}</div>
      </div>
    </div>

    <div class="section-block">
      <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--text-secondary);margin-bottom:6px">
        <span>ความคืบหน้าสัปดาห์นี้</span><span>${summary.percentUsed}%</span>
      </div>
      <div class="progress-bar-track">
        <div class="progress-bar-fill" style="width:${summary.percentUsed}%;background:${risk.fill}"></div>
      </div>
    </div>

    ${
      summary.riskLevel !== 'safe'
        ? `<div class="section-block">
            <div class="alert-row ${risk.bg}">
              <div class="alert-icon ${risk.text}">${ICONS.alert}</div>
              <div class="alert-text ${risk.text}">
                ${
                  summary.riskLevel === 'danger'
                    ? `ใกล้หรือถึงเพดาน ${POLICY.WEEKLY_MAX_HOURS} ชม./สัปดาห์แล้ว`
                    : `ใช้เวลาไปแล้ว ${summary.percentUsed}% ของเพดานสัปดาห์`
                }
              </div>
            </div>
          </div>`
        : ''
    }
  `;

  // Animate the progress ring after paint (rAF เพื่อให้ browser วาดค่าเริ่มต้นก่อนแล้วค่อย transition)
  requestAnimationFrame(() => {
    const fillCircle = screen.querySelector('.progress-ring .fill');
    if (fillCircle) fillCircle.style.strokeDashoffset = fillCircle.dataset.targetOffset;
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
