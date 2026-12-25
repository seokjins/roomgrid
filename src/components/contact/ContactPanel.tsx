import { useAuthStore } from '../../store/authStore';
import { useCloudStore } from '../../store/cloudStore';
import { PolicyLink } from '../account/PolicyLinks';
import { ContactView } from '../ContactView';
import { Panel } from '../layout/Panel';

/** 앱 안에서 여는 [문의하기] 창. 뒤의 방은 그대로 있음 */
export function ContactPanel({ onClose }: { onClose: () => void }) {
  const isMember = useAuthStore((s) => s.member !== null);
  const showToast = useCloudStore((s) => s.showToast);
  return (
    <Panel title="문의하기" wide onClose={onClose}>
      <ContactView
        isMember={isMember}
        notify={showToast}
        privacy={<PolicyLink id="privacy">개인정보처리방침</PolicyLink>}
      />
    </Panel>
  );
}
