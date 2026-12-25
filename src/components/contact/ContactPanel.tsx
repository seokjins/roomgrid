import { useAuthStore } from '../../store/authStore';
import { useCloudStore } from '../../store/cloudStore';
import { PolicyLink } from '../account/PolicyLinks';
import { ContactView } from '../ContactView';
import { Panel } from '../layout/Panel';

/** 앱 안에서 여는 [문의하기] 창. 뒤의 방은 그대로 있음 */
export function ContactPanel({ onClose }: { onClose: () => void }) {
  const email = useAuthStore((s) => s.member?.email);
  const showToast = useCloudStore((s) => s.showToast);
  return (
    <Panel title="문의하기" onClose={onClose}>
      <ContactView
        memberEmail={email}
        notify={showToast}
        privacy={<PolicyLink id="privacy">개인정보처리방침</PolicyLink>}
        after={
          <button type="button" onClick={onClose} className="min-h-11 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700">
            방으로 돌아가기
          </button>
        }
      />
    </Panel>
  );
}
