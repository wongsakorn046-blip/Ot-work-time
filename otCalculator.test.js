import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDailyEntry, validateWeeklyCap, summarizeWeek, POLICY } from './otCalculator.js';

test('กะเช้า เลิกงานตรงเวลาปกติ (16:00) -> ปกติ 8 ชม. ไม่มี OT', () => {
  const r = calculateDailyEntry({ shiftId: 'morning', actualEndTime: '16:00' });
  assert.equal(r.normalMinutes, 480);
  assert.equal(r.otMinutes, 0);
  assert.equal(r.totalMinutes, 480);
  assert.equal(r.status, 'normal');
});

test('กะเช้า เลิกงาน 19:00 (OT 3 ชม.ก่อนหักพัก) -> OT สุทธิ 2.5 ชม.', () => {
  const r = calculateDailyEntry({ shiftId: 'morning', actualEndTime: '19:00' });
  assert.equal(r.normalMinutes, 480);
  assert.equal(r.otMinutes, 150); // 180 - 30 = 150 นาที = 2.5 ชม.
  assert.equal(r.totalMinutes, 630); // 10.5 ชม.
  assert.equal(r.status, 'overtime');
  assert.equal(r.otBreakAppliedMin, 30);
});

test('กะเช้า เลิกงานเร็ว OT แค่ 20 นาที -> หักพัก OT แล้วเหลือ 0 (ไม่ติดลบ)', () => {
  const r = calculateDailyEntry({ shiftId: 'morning', actualEndTime: '16:20' });
  assert.equal(r.otMinutes, 0);
  assert.equal(r.totalMinutes, 480);
});

test('กะเช้า ออกก่อนเวลา (15:00) -> บันทึกตามจริง สถานะ early_leave', () => {
  const r = calculateDailyEntry({ shiftId: 'morning', actualEndTime: '15:00' });
  assert.equal(r.status, 'early_leave');
  assert.equal(r.otMinutes, 0);
  // อยู่ทำงาน 8 ชม. (07:00-15:00) หักพักเต็ม 1 ชม. = 7 ชม. = 420 นาที
  assert.equal(r.normalMinutes, 420);
  assert.equal(r.totalMinutes, 420);
});

test('กะดึก ข้ามเที่ยงคืน เลิกงานตรงเวลา (04:00) -> ปกติ 8 ชม.', () => {
  const r = calculateDailyEntry({ shiftId: 'night', actualEndTime: '04:00' });
  assert.equal(r.normalMinutes, 480);
  assert.equal(r.otMinutes, 0);
  assert.equal(r.status, 'normal');
});

test('กะดึก ข้ามเที่ยงคืน มี OT ถึง 06:30 -> คำนวณข้ามวันถูกต้อง', () => {
  const r = calculateDailyEntry({ shiftId: 'night', actualEndTime: '06:30' });
  // 19:00 -> 06:30(+1วัน) = 11.5 ชม. scheduled span = 9 ชม. -> OT gross = 2.5 ชม. = 150 นาที
  // หักพัก OT 30 นาที -> OT สุทธิ = 120 นาที = 2 ชม.
  assert.equal(r.otMinutes, 120);
  assert.equal(r.status, 'overtime');
});

test('เวลาเลิกงานก่อนเวลาเริ่มกะ (ข้อมูลผิด) -> throw error', () => {
  assert.throws(() => calculateDailyEntry({ shiftId: 'morning', actualEndTime: '07:00' }));
});

test('validateWeeklyCap: รวมแล้วไม่เกิน 60 ชม. -> อนุญาต', () => {
  const r = validateWeeklyCap(55 * 60, 3 * 60); // ทำไปแล้ว 55 ชม. จะเพิ่มอีก 3 ชม.
  assert.equal(r.isAllowed, true);
  assert.equal(r.exceedMinutes, 0);
});

test('validateWeeklyCap: รวมแล้วเกิน 60 ชม. -> ไม่อนุญาต (hard block ตามที่ยืนยัน)', () => {
  const r = validateWeeklyCap(58 * 60, 3 * 60); // จะรวมเป็น 61 ชม.
  assert.equal(r.isAllowed, false);
  assert.equal(r.exceedMinutes, 60); // เกินไป 1 ชม. = 60 นาที
});

test('summarizeWeek: ทำงานครบ 6 วันกะเช้า ไม่มี OT -> 48 ชม. (80% ของเพดาน 60 ชม. -> warning)', () => {
  const entries = Array.from({ length: 6 }, () => calculateDailyEntry({ shiftId: 'morning', actualEndTime: '16:00' }));
  const s = summarizeWeek(entries);
  assert.equal(s.totalHours, 48);
  assert.equal(s.remainingHours, 12);
  assert.equal(s.riskLevel, 'warning');
});

test('summarizeWeek: ทำงานแค่ 3 วัน (24 ชม. = 40%) -> safe', () => {
  const entries = Array.from({ length: 3 }, () => calculateDailyEntry({ shiftId: 'morning', actualEndTime: '16:00' }));
  const s = summarizeWeek(entries);
  assert.equal(s.totalHours, 24);
  assert.equal(s.riskLevel, 'safe');
});

test('summarizeWeek: ใกล้เพดาน 60 ชม. -> riskLevel เปลี่ยนเป็น danger', () => {
  const entries = [
    { normalMinutes: 480 * 5, otMinutes: 0 }, // 40 ชม. ปกติ 5 วัน
    { normalMinutes: 480, otMinutes: 12 * 60 }, // วันที่ 6 ทำ OT เต็มเพดาน
  ];
  const s = summarizeWeek(entries);
  assert.equal(s.totalHours, 60);
  assert.equal(s.riskLevel, 'danger');
  assert.equal(s.remainingHours, 0);
});

test('POLICY: OT สูงสุดต่อสัปดาห์ต้องเท่ากับ 60-48=12 ชม.', () => {
  assert.equal(POLICY.WEEKLY_MAX_HOURS - POLICY.WEEKLY_NORMAL_HOURS, POLICY.WEEKLY_MAX_OT_HOURS);
});
