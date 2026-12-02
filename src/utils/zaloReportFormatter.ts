import { CheckinRecord, Route, SessionType, Student } from '../types';
import {
  isTransferredInAcceptedForSession,
  isTransferredOutAcceptedForSession,
} from './transferHelpers';

export function formatShortBusLabel(route: Route): string {
  const codeMatch = route.code?.match(/(\d+)/);
  if (codeMatch) {
    return `Xe ${Number(codeMatch[1])}`;
  }
  const nameMatch = route.name?.match(/(\d+)/);
  if (nameMatch) {
    return `Xe ${Number(nameMatch[1])}`;
  }
  return route.code || route.name || 'Xe';
}

export function formatPaddedBusLabel(route: Route): string {
  const codeMatch = route.code?.match(/(\d+)/);
  if (codeMatch) {
    return `Xe ${String(Number(codeMatch[1])).padStart(2, '0')}`;
  }
  const nameMatch = route.name?.match(/(\d+)/);
  if (nameMatch) {
    return `Xe ${String(Number(nameMatch[1])).padStart(2, '0')}`;
  }
  return route.code || route.name || 'Xe';
}

export function formatDisplayDateDDMMYYYY(isoDate?: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDriverDropoffCompleteZalo(route: Route): string {
  return `${formatPaddedBusLabel(route)} đã trả xong học sinh`;
}

export function formatSupervisorZaloSummary(
  isoDate: string | undefined,
  sessionType: SessionType,
  totalStudents: number,
  busProgress?: {
    lockedRoutes: number;
    totalRoutes: number;
  }
): string {
  const displayDate = formatDisplayDateDDMMYYYY(isoDate);
  const baseText =
    sessionType === 'morning'
      ? `Ngày ${displayDate} nhà trường nhận đủ ${totalStudents} học sinh như các xe đã báo`
      : `Ngày ${displayDate} nhà trường bàn giao ${totalStudents} học sinh như các xe đã báo`;

  if (busProgress) {
    return `${baseText} (${busProgress.lockedRoutes}/${busProgress.totalRoutes} xe)`;
  }
  return baseText;
}

export async function copyTextReliable(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export interface RouteZaloMessageOptions {
  route: Route;
  students: Student[];
  records: Record<string, CheckinRecord>;
  sessionType: SessionType;
  includeStudentNames?: boolean;
}

export function formatRouteZaloSummary({
  route,
  students,
  records,
  sessionType,
  includeStudentNames = false,
}: RouteZaloMessageOptions): string {
  const busLabel = formatShortBusLabel(route);
  const routeStudents = students.filter((s) => s.routeId === route.id);
  const totalNative = routeStudents.length;

  if (totalNative === 0) {
    return `${busLabel}: Chưa có học sinh trong danh sách`;
  }

  const absentEntries: Array<{ stt: number; student: Student; reason?: string }> = [];
  const transferredOutEntries: Array<{ stt: number; student: Student }> = [];

  routeStudents.forEach((student, idx) => {
    const stt = idx + 1;
    const rec = records[student.id];
    const isTransferredOut = isTransferredOutAcceptedForSession(rec, route.id, sessionType);

    if (isTransferredOut) {
      transferredOutEntries.push({ stt, student });
      return;
    }

    const isAbsent =
      sessionType === 'morning'
        ? rec?.morningPickupStatus === 'absent'
        : rec?.afternoonBoardStatus === 'absent';

    if (isAbsent) {
      absentEntries.push({
        stt,
        student,
        reason: rec?.parentExcusedReason,
      });
    }
  });

  const incomingCount = students.filter(
    (s) =>
      s.routeId !== route.id &&
      isTransferredInAcceptedForSession(records[s.id], route.id, sessionType)
  ).length;

  const actualNativeRiding = Math.max(
    0,
    totalNative - absentEntries.length - transferredOutEntries.length
  );

  const verb = sessionType === 'morning' ? 'Đi' : 'Về';
  const absentSuffix = sessionType === 'morning' ? 'ko đi' : 'không về';

  const parts: string[] = [`${busLabel}: ${verb} ${actualNativeRiding}/${totalNative}`];

  if (absentEntries.length > 0) {
    if (includeStudentNames) {
      const detail = absentEntries
        .map(
          (e) =>
            `số ${e.stt} (${e.student.name}${e.reason ? ` - ${e.reason}` : ''})`
        )
        .join(', ');
      parts.push(`${detail} ${absentSuffix}`);
    } else {
      const nums = absentEntries.map((e) => e.stt).join(', ');
      parts.push(`số ${nums} ${absentSuffix}`);
    }
  } else if (transferredOutEntries.length === 0 && incomingCount === 0) {
    parts.push('(đủ)');
  }

  if (transferredOutEntries.length > 0) {
    const nums = transferredOutEntries
      .map((e) => (includeStudentNames ? `số ${e.stt} (${e.student.name})` : `số ${e.stt}`))
      .join(', ');
    parts.push(`số ${nums.replace(/^số\s+/, '')} đi nhờ xe khác`);
  }

  if (incomingCount > 0) {
    parts.push(
      `+ ${incomingCount} HS đi nhờ (tổng trên xe: ${actualNativeRiding + incomingCount})`
    );
  }

  return parts.join(' ');
}
