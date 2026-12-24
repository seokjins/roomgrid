import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** 오류가 났을 때 대신 보여 줄 것 */
  fallback: ReactNode;
  onError?: (error: unknown) => void;
}

/** 안에서 난 오류가 앱 전체를 멈추지 않게 막고 대신 보여 줄 것을 그림. 다시 시도하려면 key 를 바꿈 */
export class SafeBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError?.(error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
