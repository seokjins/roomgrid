import { create } from 'zustand';

export interface Member {
  id: string;
  email: string;
}

interface AuthState {
  /** 로그인한 회원. 게스트면 null */
  member: Member | null;
  /** 시작 화면: 닫힘 · 앱을 켤 때 · 메뉴에서 [로그인 / 회원가입]을 눌러 엶 */
  gate: 'closed' | 'entry' | 'menu';
  /** Google 이나 인증 메일에서 돌아와 로그인을 마무리하는 중 */
  returning: boolean;
  /** 돌아왔지만 로그인하지 못한 이유 */
  problem: string | null;
}

export const useAuthStore = create<AuthState>()(() => ({ member: null, gate: 'closed', returning: false, problem: null }));
