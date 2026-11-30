// In-app confirm dialog (browser confirm() is blocked in some frames and looks bad on a TV).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Heading, Text } from '@hs/ui';

interface Ask { title: string; body: string; confirmLabel: string; danger?: boolean; resolve: (ok: boolean) => void }

export function useConfirm(scale: 'phone' | 'tv' = 'phone') {
  const [ask, setAsk] = useState<Ask | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback(
    (opts: Omit<Ask, 'resolve'>) => new Promise<boolean>((resolve) => setAsk({ ...opts, resolve })),
    [],
  );
  const close = (ok: boolean) => {
    ask?.resolve(ok);
    setAsk(null);
  };

  useEffect(() => {
    if (!ask) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  const dialog = ask ? (
    <div className="confirm" role="presentation" onClick={() => close(false)}>
      <div className={`confirm__box confirm__box--${scale}`} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
        <Heading level={2} size="title" scale={scale} id="confirm-title">
          {ask.title}
        </Heading>
        <Text tone="secondary" scale={scale}>
          {ask.body}
        </Text>
        <div className="confirm__actions">
          <Button variant="ghost" size={scale === 'tv' ? 'tv' : 'phone'} onClick={() => close(false)}>
            Cancel
          </Button>
          <Button ref={confirmRef} variant={ask.danger ? 'danger' : 'primary'} size={scale === 'tv' ? 'tv' : 'phone'} onClick={() => close(true)}>
            {ask.confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  ) : null;

  return { confirm, dialog };
}
