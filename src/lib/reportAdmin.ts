import { callChecked } from './inquiry';

/** 신고 처리 상태. 글자 그대로 저장함 (supabase/migrations/20261231000000_report_admin.sql 과 같게) */
export const REPORT_STATUSES = ['접수', '확인 중', '조치 완료', '문제 없음'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
/** 상태별 개수. 없는 상태는 0 */
export type ReportCounts = Partial<Record<ReportStatus, number>>;
/** 한 번에 받는 신고 수 */
export const REPORT_PAGE = 30;

export interface RoomReport {
  id: string;
  room_id: string;
  reason: string;
  detail: string | null;
  status: ReportStatus;
  created_at: string;
  /** 상태를 마지막으로 바꾼 시각. 접수면 null */
  handled_at: string | null;
  /** 로그인한 채 신고했는지 */
  by_member: boolean;
  /** 방이 지워졌으면 null */
  room_title: string | null;
  /** 같은 방에 들어온 신고 수 (이 신고 포함) */
  room_reports: number;
}

/** 관리자만. 서버가 부를 때마다 패스키를 확인함. last 는 [더 보기]에서 마지막으로 받은 신고 */
export const listReports = (passkey: string, status: ReportStatus | null, last: RoomReport | null = null) =>
  callChecked<{ reports: RoomReport[]; counts: ReportCounts }>('list_room_reports', {
    p_admin_passkey: passkey,
    p_status: status,
    p_before: last?.created_at ?? null,
    p_before_id: last?.id ?? null,
  });

export const setReportStatus = (id: string, status: ReportStatus, passkey: string) =>
  callChecked<{ handled_at: string | null }>('admin_set_report_status', { p_id: id, p_status: status, p_admin_passkey: passkey });
