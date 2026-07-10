/**
 * OT WorkTime — Repository layer
 * ------------------------------------------------------------
 * ชั้นกลางระหว่าง UI กับฐานข้อมูล: ทุกฟังก์ชันในไฟล์นี้คือ "สัญญา" (contract)
 * ที่หน้าจอต่าง ๆ เรียกใช้ ถ้าอนาคตต้องเปลี่ยนจาก IndexedDB local
 * ไปเป็น Cloud Sync API ต้องแก้ไขแค่ไฟล์นี้ไฟล์เดียว ไม่ต้องแตะ UI เลย
 */

import { openDatabase, runTransaction } from './db.js';
import { calculateDailyEntry, validateWeeklyCap, summarizeWeek, POLICY } from '../core/otCalculator.js';

/** หาวันจันทร์ของสัปดาห์ที่ dateStr อยู่ (ISO string "YYYY-MM-DD") ใช้เป็น key จัดกลุ่มสัปดาห์ */
export function getWeekStartDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDay(); // 0=อาทิตย์ ... 6=เสาร์
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d.toISOString().slice(0, 10);
}

/** ดึงรายการทั้งหมดของสัปดาห์ที่กำหนด (จากวันที่ใดวันหนึ่งในสัปดาห์นั้น) */
export async function getEntriesForWeek(anyDateInWeek) {
  const weekStart = getWeekStartDate(anyDateInWeek);
  // หมายเหตุ: runTransaction คืนค่าที่ executor return ผ่าน tx.oncomplete
  // เนื่องจากค่านั้นเป็น Promise เอง JS promise-resolution จะ "ต่อคิว" ให้อัตโนมัติ
  // จึง await ครั้งเดียวก็ได้ผลลัพธ์จริง ไม่ต้องซ้อน .then
  return runTransaction('timeEntries', 'readonly', (store) => {
    return new Promise((resolve, reject) => {
      const index = store.index('by_weekStart');
      const req = index.getAll(weekStart);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  });
}

/**
 * บันทึกรายการเวลาทำงานของวันนั้น พร้อมตรวจสอบเพดาน 60 ชม./สัปดาห์ก่อนเสมอ
 * ตามนโยบายที่ยืนยันแล้ว: ถ้าเกินเพดาน -> ห้ามบันทึกเด็ดขาด (throw error พร้อมรายละเอียด)
 *
 * @param {{ date: string, shiftId: 'morning'|'night', actualEndTime: string }} input
 */
export async function saveTimeEntry(input) {
  const { date, shiftId, actualEndTime } = input;
  const calc = calculateDailyEntry({ shiftId, actualEndTime });
  const weekStartDate = getWeekStartDate(date);

  const existingWeekEntries = await getEntriesForWeek(date);
  const otherEntries = existingWeekEntries.filter((e) => e.date !== date);
  const weeklyMinutesBefore = otherEntries.reduce((s, e) => s + e.normalMinutes + e.otMinutes, 0);

  const capCheck = validateWeeklyCap(weeklyMinutesBefore, calc.totalMinutes);
  if (!capCheck.isAllowed) {
    const err = new Error(
      `ไม่สามารถบันทึกได้: รวมสัปดาห์นี้จะเป็น ${(capCheck.projectedMinutes / 60).toFixed(1)} ชม. ` +
        `เกินเพดาน 60 ชม. ไป ${(capCheck.exceedMinutes / 60).toFixed(1)} ชม.`
    );
    err.code = 'WEEKLY_CAP_EXCEEDED';
    err.details = capCheck;
    throw err;
  }

  const record = {
    date,
    shiftId,
    actualEndTime,
    weekStartDate,
    normalMinutes: calc.normalMinutes,
    otMinutes: calc.otMinutes,
    totalMinutes: calc.totalMinutes,
    status: calc.status,
    updatedAt: new Date().toISOString(),
  };

  await upsertEntryByDate(record);
  await refreshWeeklySummaryCache(weekStartDate);
  return record;
}

/** เขียนทับถ้ามีรายการวันเดียวกันอยู่แล้ว (unique index by_date รับประกัน 1 วัน = 1 รายการ) */
async function upsertEntryByDate(record) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('timeEntries', 'readwrite');
    const store = tx.objectStore('timeEntries');
    const index = store.index('by_date');
    const findReq = index.get(record.date);

    findReq.onsuccess = () => {
      const existing = findReq.result;
      if (existing) {
        store.put({ ...record, id: existing.id, createdAt: existing.createdAt });
      } else {
        store.add({ ...record, createdAt: record.updatedAt });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteTimeEntry(entryId) {
  const weekStartDate = await runTransaction('timeEntries', 'readonly', (store) => {
    return new Promise((resolve, reject) => {
      const req = store.get(entryId);
      req.onsuccess = () => resolve(req.result?.weekStartDate);
      req.onerror = () => reject(req.error);
    });
  });

  await runTransaction('timeEntries', 'readwrite', (store) => store.delete(entryId));
  if (weekStartDate) await refreshWeeklySummaryCache(weekStartDate);
}

/** คำนวณสรุปสัปดาห์ใหม่แล้วเขียนลง cache table — เรียกทุกครั้งที่มีการเพิ่ม/แก้/ลบรายการ */
async function refreshWeeklySummaryCache(weekStartDate) {
  const entries = await getEntriesForWeek(weekStartDate);
  const summary = summarizeWeek(entries);
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('weeklySummaries', 'readwrite');
    tx.objectStore('weeklySummaries').put({ weekStartDate, ...summary, updatedAt: new Date().toISOString() });
    tx.oncomplete = () => resolve(summary);
    tx.onerror = () => reject(tx.error);
  });
}

/** อ่านสรุปสัปดาห์จาก cache โดยตรง (เร็ว ไม่ต้อง query+sum ใหม่) ใช้ในหน้า Dashboard */
export async function getWeeklySummary(anyDateInWeek) {
  const weekStartDate = getWeekStartDate(anyDateInWeek);
  const cached = await runTransaction('weeklySummaries', 'readonly', (store) => {
    return new Promise((resolve, reject) => {
      const req = store.get(weekStartDate);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  });
  if (cached) return cached;
  // ถ้ายังไม่มี cache (สัปดาห์ใหม่ยังไม่มีรายการ) ให้คืนค่าเริ่มต้นว่างเปล่า
  return summarizeWeek([]);
}

export async function getUserProfile() {
  const profile = await runTransaction('users', 'readonly', (store) => {
    return new Promise((resolve, reject) => {
      const req = store.get('current_user');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  });
  return (
    profile || {
      id: 'current_user',
      name: '',
      defaultShiftId: 'morning',
      theme: 'system',
      notificationsEnabled: true,
    }
  );
}

export async function saveUserProfile(profile) {
  return runTransaction('users', 'readwrite', (store) => store.put({ id: 'current_user', ...profile }));
}

export { POLICY };
