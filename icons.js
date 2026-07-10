/**
 * ไอคอน SVG แบบ inline ทั้งหมด — ไม่พึ่ง icon font จากภายนอก
 * เพื่อให้แอปโหลดไอคอนได้ 100% แม้ไม่มีอินเทอร์เน็ตเลยตั้งแต่ครั้งแรก
 * ใช้ stroke="currentColor" เพื่อรับสีจาก CSS ของ parent ได้อัตโนมัติ
 */
const strokeIcon = (paths, viewBox = '0 0 24 24') =>
  `<svg viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="1em" height="1em">${paths}</svg>`;

export const ICONS = {
  home: strokeIcon('<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v9.5a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V10"/>'),
  history: strokeIcon('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  add: strokeIcon('<path d="M12 5v14M5 12h14"/>'),
  chart: strokeIcon('<path d="M4 20V10M11 20V4M18 20v-7"/><path d="M3 20h18"/>'),
  settings: strokeIcon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/>'),
  bell: strokeIcon('<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>'),
  alert: strokeIcon('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.4 18a1.8 1.8 0 0 0 1.5 2.7h16.2a1.8 1.8 0 0 0 1.5-2.7L13.7 3.9a1.8 1.8 0 0 0-3.4 0Z"/>'),
  check: strokeIcon('<path d="M20 6 9 17l-5-5"/>'),
  clock: strokeIcon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
};
