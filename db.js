/**
 * OT WorkTime — IndexedDB layer
 * ------------------------------------------------------------
 * ใช้ IndexedDB ดิบ (ไม่พึ่ง library ภายนอก) เพื่อให้แอปทำงาน 100% แบบ offline
 * ตั้งแต่ครั้งแรกที่เปิด โดยไม่ต้องโหลดอะไรจากอินเทอร์เน็ตเพิ่ม
 *
 * Schema (ดู design doc):
 *  - users            : โปรไฟล์ผู้ใช้ (คาดว่ามี record เดียวต่อเครื่อง)
 *  - shifts           : ข้อมูลกะมาตรฐาน (seed ไว้ตั้งแต่ครั้งแรก)
 *  - timeEntries      : รายการบันทึกเวลาแต่ละวัน (ตารางหลัก)
 *  - weeklySummaries  : ผลสรุปรายสัปดาห์ที่ cache ไว้ ให้ Dashboard โหลดเร็ว
 *  - notificationsLog : ประวัติการแจ้งเตือน
 */

import { SHIFT_DEFINITIONS } from '../core/otCalculator.js';

const DB_NAME = 'ot_worktime_db';
const DB_VERSION = 1;

/** @type {IDBDatabase|null} */
let dbInstance = null;

/** เปิด (หรือสร้าง) ฐานข้อมูล พร้อม seed ข้อมูลกะมาตรฐานในครั้งแรก */
export function openDatabase() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('users')) {
        db.createObjectStore('users', { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains('shifts')) {
        db.createObjectStore('shifts', { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains('timeEntries')) {
        const store = db.createObjectStore('timeEntries', { keyPath: 'id', autoIncrement: true });
        // index วันที่ ใช้บ่อยที่สุด (ประวัติ, ตรวจสอบซ้ำ), unique ป้องกันบันทึกวันเดียวกันซ้ำ
        store.createIndex('by_date', 'date', { unique: true });
        store.createIndex('by_weekStart', 'weekStartDate', { unique: false });
      }

      if (!db.objectStoreNames.contains('weeklySummaries')) {
        db.createObjectStore('weeklySummaries', { keyPath: 'weekStartDate' });
      }

      if (!db.objectStoreNames.contains('notificationsLog')) {
        const store = db.createObjectStore('notificationsLog', { keyPath: 'id', autoIncrement: true });
        store.createIndex('by_isRead', 'isRead', { unique: false });
      }
    };

    request.onsuccess = async (event) => {
      dbInstance = event.target.result;
      await seedShiftsIfEmpty(dbInstance);
      resolve(dbInstance);
    };

    request.onerror = () => reject(request.error);
  });
}

/** ใส่ข้อมูลกะมาตรฐาน (เช้า/ดึก) ในการเปิดแอปครั้งแรกเท่านั้น */
async function seedShiftsIfEmpty(db) {
  const tx = db.transaction('shifts', 'readwrite');
  const store = tx.objectStore('shifts');
  const countReq = store.count();

  await new Promise((resolve, reject) => {
    countReq.onsuccess = () => {
      if (countReq.result === 0) {
        Object.values(SHIFT_DEFINITIONS).forEach((shift) => store.put(shift));
      }
      resolve();
    };
    countReq.onerror = () => reject(countReq.error);
  });
}

/** Helper: ทำ transaction แบบ promise-based ให้เรียกใช้สั้นลงในไฟล์ repository */
export function runTransaction(storeName, mode, executor) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const result = executor(store);
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
      })
  );
}
