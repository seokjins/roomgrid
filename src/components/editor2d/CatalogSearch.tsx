import { useRef, type KeyboardEvent, type RefObject } from 'react';

const finePointer = () => window.matchMedia('(pointer: fine)').matches;

/** 검색어를 지운 뒤: 마우스를 쓰면 바로 다시 칠 수 있게 입력칸으로. 손가락이면 자판이 불쑥 올라오지 않게 그대로 둠 */
export const focusSearch = (input: RefObject<HTMLInputElement>) => {
  if (finePointer()) input.current?.focus();
};

interface SearchBoxProps {
  value: string;
  onChange: (text: string) => void;
  inputRef: RefObject<HTMLInputElement>;
  /** 무엇을 찾는 칸인지 (예: 가구·공간 검색) */
  label: string;
  /** 안내 글자에 붙일 검색어 예시 */
  examples: string;
}

/** 가구·인테리어 탭이 함께 쓰는 검색창. 휴대폰·태블릿은 글자를 16px 로 두어 누를 때 화면이 확대되지 않게 함 */
export function SearchBox({ value, onChange, inputRef, label, examples }: SearchBoxProps) {
  const hint = `${label} (예: ${examples})`;
  const composing = useRef(false);
  /** 한글을 조합하던 중에 지웠으면, 조합이 끝나며 되살아나는 글자까지 지움 */
  const dropped = useRef(false);

  const clear = () => {
    dropped.current = composing.current;
    onChange('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' || e.code === 'Escape') {
      if (!value) return;
      // 검색어만 지우고, 열려 있는 다른 창은 닫지 않음
      e.preventDefault();
      e.stopPropagation();
      clear();
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing && !finePointer()) {
      // 손가락으로 쓸 때는 자판을 내려 결과를 넓게 보여 줌
      e.currentTarget.blur();
    }
  };

  return (
    <div className="relative">
      <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
        <circle cx="8.8" cy="8.8" r="5.3" />
        <path d="m12.8 12.8 3.7 3.7" />
      </svg>
      <input
        ref={inputRef}
        data-catalog-search
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={40}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onCompositionStart={() => {
          composing.current = true;
          dropped.current = false;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          if (dropped.current) onChange('');
          dropped.current = false;
        }}
        placeholder={hint}
        title={value ? undefined : hint}
        aria-label={label}
        className="h-9 w-full text-ellipsis rounded-lg border border-slate-300 bg-white pl-8 pr-9 text-[13px] text-slate-800 outline-none placeholder:text-xs placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 max-md:h-11 max-md:pr-11 max-md:text-base max-md:placeholder:text-[12.5px] coarse:h-11 coarse:pr-11 coarse:text-base coarse:placeholder:text-[12.5px]"
      />
      {value && (
        <button
          type="button"
          aria-label="검색어 지우기"
          title="검색어 지우기 (Esc)"
          // 누르는 동안 입력칸이 초점을 잃지 않게 (자판이 내려갔다 올라오지 않음)
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            clear();
            focusSearch(inputRef);
          }}
          className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-r-lg text-slate-400 transition hover:text-slate-700 max-md:w-11 coarse:w-11"
        >
          <span className="grid h-5 w-5 place-items-center rounded-full bg-slate-100">
            <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </span>
        </button>
      )}
    </div>
  );
}

export function NoResults({ query, onReset }: { query: string; onReset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-slate-300 px-3 py-5 text-center max-sm:py-3">
      <p className="max-w-full break-keep text-[13px] leading-snug text-slate-600 [overflow-wrap:anywhere]">‘{query}’에 맞는 가구가 없어요</p>
      <button type="button" onClick={onReset} className="min-h-9 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 coarse:min-h-11">
        검색 초기화
      </button>
    </div>
  );
}
