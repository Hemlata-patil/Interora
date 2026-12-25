import type { AttendanceRecord } from '../data/mockAttendance';

export interface AttendanceMetrics {
  totalWorkingDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  attendancePercentage: number;
  healthStatus: 'Excellent' | 'Good' | 'Needs Attention';
}

export const calculateAttendanceMetrics = (records: AttendanceRecord[]): AttendanceMetrics => {
  const workingRecords = records.filter((r) => r.status !== 'weekend');
  const totalWorkingDays = workingRecords.length;
  const presentDays = workingRecords.filter((r) => r.status === 'present').length;
  const lateDays = workingRecords.filter((r) => r.status === 'late').length;
  const absentDays = workingRecords.filter((r) => r.status === 'absent').length;

  const effectivePresent = presentDays + lateDays;
  const attendancePercentage =
    totalWorkingDays > 0 ? Math.round((effectivePresent / totalWorkingDays) * 100) : 0;

  let healthStatus: 'Excellent' | 'Good' | 'Needs Attention' = 'Needs Attention';
  if (attendancePercentage >= 90) {
    healthStatus = 'Excellent';
  } else if (attendancePercentage >= 75) {
    healthStatus = 'Good';
  }

  return {
    totalWorkingDays,
    presentDays,
    absentDays,
    lateDays,
    attendancePercentage,
    healthStatus,
  };
};
