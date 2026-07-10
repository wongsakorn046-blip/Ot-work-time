/**
 * OT WorkTime — Core calculation engine
 * ------------------------------------------------------------
 * กฎธุรกิจทั้งหมดของบริษัทอยู่ในไฟล์นี้ไฟล์เดียว โดยเจตนา
 * ห้ามให้ไฟล์ UI ทำการคำนวณเอง ต้องเรียกใช้ฟังก์ชันจากที่นี่เท่านั้น
 * เพื่อให้ตรรกะธุรกิจถูก unit-test ครอบคลุมและแก้ไขได้จากจุดเดียว
 *
 * ยืนยันกับผู้ใช้แล้ว (2026-07-10):
 *  - ออกก่อนเวลาเลิกงานปกติ: บันทึกชั่วโมงตามจริง + ตั้ง flag เตือน (ไม่บล็อก)
 *  - เกิน 60 ชม./สัปดาห์: ห้ามบันทึกเด็ดขาด (hard block)
 */

/** นาทีต่อชั่วโมง ใช้เพื่อเลี่ยง floating point error สะสม (คำนวณเป็นนาทีทั้งหมด) */
const MIN_PER_HOUR = 60;

/** ค่าคงที่ตามนโยบายบริษัท */
export const POLICY = Object.freeze({
  NORMAL_HOURS_PER_DAY: 8,
  STANDARD_BREAK_MIN: 60,
  OT_BREAK_MIN: 30,
  WEEKLY_NORMAL_HOURS: 48,
  WEEKLY_MAX_HOURS: 60,
  WEEKLY_MAX_OT_HOURS: 12,
  WORK_DAYS: [1, 2, 3, 4, 5, 6], // จันทร์(1) - เสาร์(6), อาทิตย์(0) หยุด
});

/** นิยามกะมาตรฐาน 2 กะ — ใช้เป็น seed data ในฐานข้อมูลด้วย */
export const SHIFT_DEFINITIONS = Object.freeze({
  morning: {
    id: 'morning',
    name: 'กะเช้า',
    startTime: '07:00',
    scheduledEndTime: '16:00',
    crossesMidnight: false,
    breakMinutes: POLICY.STANDARD_BREAK_MIN,
    normalHours: POLICY.NORMAL_HOURS_PER_DAY,
  },
  night: {
    id: 'night',
    name: 'กะดึก',
    startTime: '19:00',
    scheduledEndTime: '04:00',
    crossesMidnight: true,
    breakMinutes: POLICY.STANDARD_BREAK_MIN,
    normalHours: POLICY.NORMAL_HOURS_PER_DAY,
  },
});

/** แปลง "HH:mm" เป็นนาทีนับจากเที่ยงคืน */
function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * MIN_PER_HOUR + m;
}

/**
 * คำนวณระยะเวลาเป็นนาที ระหว่างเวลาเริ่มกับเวลาสิ้นสุด
 * รองรับกรณีข้ามเที่ยงคืน (เวลาสิ้นสุด < เวลาเริ่ม ให้บวก 24 ชม.)
 */
function diffMinutes(startHHmm, endHHmm, crossesMidnight) {
  const start = timeToMinutes(startHHmm);
  let end = timeToMinutes(endHHmm);
  if (crossesMidnight && end <= start) {
    end += 24 * MIN_PER_HOUR;
  }
  return end - start;
}

/**
 * คำนวณผลลัพธ์การทำงาน 1 วัน จากเวลาเลิกงานจริงที่ผู้ใช้กรอก
 *
 * @param {Object} params
 * @param {'morning'|'night'} params.shiftId
 * @param {string} params.actualEndTime  เวลาเลิกงานจริง รูปแบบ "HH:mm"
 * @returns {{
 *   normalMinutes: number,
 *   otMinutes: number,
 *   totalMinutes: number,
 *   status: 'normal'|'early_leave'|'overtime',
 *   otBreakAppliedMin: number,
 * }}
 */
export function calculateDailyEntry({ shiftId, actualEndTime }) {
  const shift = SHIFT_DEFINITIONS[shiftId];
  if (!shift) throw new Error(`ไม่รู้จักกะ: ${shiftId}`);

  const scheduledSpanMin = diffMinutes(shift.startTime, shift.scheduledEndTime, shift.crossesMidnight);
  const normalTargetMin = shift.normalHours * MIN_PER_HOUR; // 480 นาที

  // ระยะเวลาที่ทำงานจริงทั้งหมด (จากเวลาเริ่มถึงเวลาเลิกงานจริง)
  // ถ้าเลิกงานจริง "เร็วกว่า" เวลาเริ่มกะ (ข้อมูลผิด) ให้ throw เพื่อกันข้อมูลเพี้ยน
  const actualSpanMin = diffMinutes(shift.startTime, actualEndTime, shift.crossesMidnight);
  if (actualSpanMin <= 0) {
    throw new Error('เวลาเลิกงานไม่ถูกต้อง ต้องอยู่หลังเวลาเริ่มกะ');
  }

  if (actualSpanMin < scheduledSpanMin) {
    // ออกก่อนเวลาเลิกงานปกติ: หักพักมาตรฐาน 1 ชม. ตามสัดส่วนเวลาที่อยู่จริง
    // (พักเต็ม 1 ชม. หากอยู่ทำงานเกิน 5 ชม. ตามหลักปฏิบัติทั่วไป ไม่งั้นหักตามสัดส่วน)
    const breakMin = actualSpanMin > 5 * MIN_PER_HOUR ? shift.breakMinutes : Math.min(shift.breakMinutes, actualSpanMin * 0.15);
    const normalMinutes = Math.max(0, actualSpanMin - breakMin);
    return {
      normalMinutes: round(normalMinutes),
      otMinutes: 0,
      totalMinutes: round(normalMinutes),
      status: 'early_leave',
      otBreakAppliedMin: 0,
    };
  }

  if (actualSpanMin === scheduledSpanMin) {
    return {
      normalMinutes: normalTargetMin,
      otMinutes: 0,
      totalMinutes: normalTargetMin,
      status: 'normal',
      otBreakAppliedMin: 0,
    };
  }

  // มี OT: ชม.ปกติคงที่ 8 ชม. ส่วนเกินคือ OT ก่อนหักพัก OT 30 นาที (หักครั้งเดียว)
  const otGrossMin = actualSpanMin - scheduledSpanMin;
  const otNetMin = Math.max(0, otGrossMin - POLICY.OT_BREAK_MIN);
  return {
    normalMinutes: normalTargetMin,
    otMinutes: round(otNetMin),
    totalMinutes: round(normalTargetMin + otNetMin),
    status: 'overtime',
    otBreakAppliedMin: otGrossMin > 0 ? POLICY.OT_BREAK_MIN : 0,
  };
}

/**
 * ตรวจสอบว่าการบันทึกรายการนี้จะทำให้ยอดรวมสัปดาห์เกิน 60 ชม. หรือไม่
 * ใช้ "ห้ามบันทึกเกินเด็ดขาด" ตามนโยบายที่ยืนยันแล้ว
 *
 * @param {number} weeklyTotalMinutesBeforeThisEntry ยอดรวมสัปดาห์ก่อนรวมรายการนี้ (นาที)
 * @param {number} newEntryTotalMinutes ยอดรวมของรายการที่กำลังจะบันทึก (นาที)
 */
export function validateWeeklyCap(weeklyTotalMinutesBeforeThisEntry, newEntryTotalMinutes) {
  const capMin = POLICY.WEEKLY_MAX_HOURS * MIN_PER_HOUR;
  const projectedMin = weeklyTotalMinutesBeforeThisEntry + newEntryTotalMinutes;
  return {
    isAllowed: projectedMin <= capMin,
    projectedMinutes: projectedMin,
    capMinutes: capMin,
    exceedMinutes: Math.max(0, projectedMin - capMin),
  };
}

/** สรุปตัวเลขระดับสัปดาห์จากรายการทั้งหมดของสัปดาห์นั้น */
export function summarizeWeek(entries) {
  const normalMinutes = entries.reduce((s, e) => s + e.normalMinutes, 0);
  const otMinutes = entries.reduce((s, e) => s + e.otMinutes, 0);
  const totalMinutes = normalMinutes + otMinutes;
  const capMinutes = POLICY.WEEKLY_MAX_HOURS * MIN_PER_HOUR;
  const remainingMinutes = Math.max(0, capMinutes - totalMinutes);
  const percentUsed = Math.min(100, round((totalMinutes / capMinutes) * 100));

  let riskLevel = 'safe'; // เขียว
  if (percentUsed >= 90) riskLevel = 'danger'; // แดง
  else if (percentUsed >= 70) riskLevel = 'warning'; // เหลือง/ส้ม

  return {
    normalHours: minutesToHours(normalMinutes),
    otHours: minutesToHours(otMinutes),
    totalHours: minutesToHours(totalMinutes),
    remainingHours: minutesToHours(remainingMinutes),
    percentUsed,
    riskLevel,
  };
}

function minutesToHours(min) {
  return round(min / MIN_PER_HOUR, 1);
}

function round(value, decimals = 0) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
