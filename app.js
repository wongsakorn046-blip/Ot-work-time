import { renderDashboard } from './screens/dashboard.js';
import { getUserProfile } from './data/repositories.js';
import { ICONS } from './icons.js';

const SCREENS = {
  dashboard: { render: renderDashboard, label: 'หน้าหลัก', icon: ICONS.home },
  history: { render: renderComingSoon('ประวัติการทำงาน'), label: 'ประวัติ', icon: ICONS.history },
  add: { render: renderComingSoon('เพิ่มข้อมูล'), label: 'บันทึก', icon: ICONS.add, isFab: true },
  reports: { render: renderComingSoon('รายงานสรุป'), label: 'รายงาน', icon: ICONS.chart },
  settings: { render: renderComingSoon('ตั้งค่า'), label: 'ตั้งค่า', icon: ICONS.settings },
};

const NAV_ORDER = ['dashboard', 'history', 'add', 'reports', 'settings'];

function renderComingSoon(title) {
  return async (container) => {
    container.innerHTML = `
      <div class="screen" style="padding:60px 20px;text-align:center;color:var(--text-secondary)">
        <div style="font-size:15px;font-weight:500;color:var(--text-primary);margin-bottom:6px">${title}</div>
        <div style="font-size:13px">หน้านี้อยู่ระหว่างพัฒนาในขั้นตอนถัดไป</div>
      </div>`;
  };
}

async function applyStoredTheme() {
  const profile = await getUserProfile();
  if (profile.theme === 'light' || profile.theme === 'dark') {
    document.documentElement.setAttribute('data-theme', profile.theme);
  }
}

function renderBottomNav(activeKey) {
  const nav = document.getElementById('bottom-nav');
  nav.innerHTML = NAV_ORDER.map((key) => {
    const s = SCREENS[key];
    const activeClass = key === activeKey ? 'active' : '';
    if (s.isFab) {
      return `<button class="nav-item-fab" data-nav="${key}" aria-label="${s.label}">${s.icon}</button>`;
    }
    return `<button class="nav-item ${activeClass}" data-nav="${key}" aria-label="${s.label}">${s.icon}<span>${s.label}</span></button>`;
  }).join('');

  nav.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.nav));
  });
}

async function navigateTo(key) {
  const container = document.getElementById('screen-container');
  renderBottomNav(key);
  await SCREENS[key].render(container);
}

async function boot() {
  await applyStoredTheme();
  renderBottomNav('dashboard');
  await navigateTo('dashboard');

  // ซ่อน splash หลังโหลดข้อมูลจริงเสร็จ (ไม่ใช่ตั้งเวลาตายตัว) แต่กันขั้นต่ำไว้ 900ms
  // เพื่อให้ animation ของโลโก้เล่นจบพอดี ไม่กระพริบเร็วเกินไปสำหรับเครื่องแรง
  const minSplashTime = new Promise((r) => setTimeout(r, 900));
  await minSplashTime;
  document.getElementById('splash').classList.add('hidden');
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW registration failed:', err));
  });
}

boot();
