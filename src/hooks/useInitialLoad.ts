import { useCallback, useEffect, useRef } from 'react';
import { urlLayoutId } from '../lib/snapshot';
import { isSupabaseConfigured } from '../lib/supabase';
import { useBootStore } from '../store/bootStore';
import { useCloudStore } from '../store/cloudStore';

/**
 * 주소에 ?id= 가 있으면(공유 링크) 해당 방을 클라우드에서 불러옴.
 * retry: 받던 것을 버리고 다시 받음 / skip: 더 기다리지 않고 이 기기의 마지막 방으로 시작 (늦게 온 응답이 편집 중인 방을 덮지 않음)
 */
export function useInitialLoad() {
  const request = useRef<AbortController | null>(null);

  const retry = useCallback(() => {
    const id = isSupabaseConfigured ? urlLayoutId() : null;
    if (!id) return;
    request.current?.abort();
    const mine = (request.current = new AbortController());
    useBootStore.setState({ data: 'loading' });
    void useCloudStore
      .getState()
      .load(id, mine.signal)
      .then((ok) => {
        if (mine.signal.aborted) return;
        useBootStore.setState({ data: !ok && useCloudStore.getState().retryable ? 'failed' : 'done' });
      });
  }, []);

  const skip = useCallback(() => {
    request.current?.abort();
    useCloudStore.setState({ status: 'idle' });
    useBootStore.setState({ data: 'done' });
  }, []);

  useEffect(() => {
    if (!request.current && !useBootStore.getState().resumed) retry(); // StrictMode 이중 실행 방지
  }, [retry]);

  return { retry, skip };
}
