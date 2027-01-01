import { useCallback, useEffect, useRef, useState } from 'react';
import type { SecuritySettings } from '../types';

function isEditableOrAllowedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  return Boolean(target.closest('[data-allow-copy="true"], input, textarea, select, [contenteditable="true"]'));
}

export function useSecurityGuard(
  settings: SecuritySettings,
  isLocked: boolean,
  onLock: () => void
) {
  const [notice, setNotice] = useState<string | null>(null);
  const [windowBlurred, setWindowBlurred] = useState(false);
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 2400);
  }, []);

  const clearNotice = useCallback(() => {
    setNotice(null);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Toggle body utility classes for copy/print protection
  useEffect(() => {
    const body = document.body;
    body.classList.toggle('gitdrop-no-select', settings.blockCopyCut);
    body.classList.toggle('gitdrop-no-print', settings.blockPrint);
    return () => {
      body.classList.remove('gitdrop-no-select', 'gitdrop-no-print');
    };
  }, [settings.blockCopyCut, settings.blockPrint]);

  // DOM event guards (copy, cut, paste, contextmenu, drag, inspection shortcuts)
  useEffect(() => {
    const handleCopy = (e: ClipboardEvent) => {
      if (!settings.blockCopyCut) return;
      if (isEditableOrAllowedTarget(e.target)) return;
      e.preventDefault();
      showNotice('Penyalinan teks dinonaktifkan oleh Perlindungan Aplikasi.');
    };

    const handleCut = (e: ClipboardEvent) => {
      if (!settings.blockCopyCut) return;
      if (isEditableOrAllowedTarget(e.target)) return;
      e.preventDefault();
      showNotice('Pemotongan teks dinonaktifkan oleh Perlindungan Aplikasi.');
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (!settings.blockPasteText) return;
      if (isEditableOrAllowedTarget(e.target)) return;
      // Still allow pasting files/screenshots into UploadWorkspace
      if (e.clipboardData?.files && e.clipboardData.files.length > 0) return;
      e.preventDefault();
      showNotice('Penempelan teks di luar kolom input dibatasi oleh Perlindungan Aplikasi.');
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (!settings.blockContextMenu) return;
      if (isEditableOrAllowedTarget(e.target)) return;
      e.preventDefault();
      showNotice('Menu klik kanan dinonaktifkan oleh Perlindungan Aplikasi.');
    };

    const handleDragStart = (e: DragEvent) => {
      if (!settings.blockDragAssets) return;
      const target = e.target;
      if (target instanceof HTMLImageElement || target instanceof HTMLAnchorElement) {
        e.preventDefault();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!settings.blockInspectShortcuts) return;
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;

      const isDevTools =
        key === 'f12' ||
        (ctrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'c'));

      const isViewSourceOrSave =
        ctrlOrMeta && (key === 'u' || key === 's');

      const isPrint = settings.blockPrint && ctrlOrMeta && key === 'p';

      if (isDevTools || isViewSourceOrSave || isPrint) {
        e.preventDefault();
        e.stopPropagation();
        showNotice(
          isPrint
            ? 'Pencetakan halaman dinonaktifkan oleh Perlindungan Aplikasi.'
            : 'Pintasan inspeksi / simpan halaman dibatasi oleh Perlindungan Aplikasi.'
        );
      }
    };

    document.addEventListener('copy', handleCopy, true);
    document.addEventListener('cut', handleCut, true);
    document.addEventListener('paste', handlePaste, true);
    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('dragstart', handleDragStart, true);
    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('copy', handleCopy, true);
      document.removeEventListener('cut', handleCut, true);
      document.removeEventListener('paste', handlePaste, true);
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [
    settings.blockCopyCut,
    settings.blockPasteText,
    settings.blockContextMenu,
    settings.blockDragAssets,
    settings.blockInspectShortcuts,
    settings.blockPrint,
    showNotice,
  ]);

  // Privacy blur shield when leaving tab / window
  useEffect(() => {
    if (!settings.blurOnWindowLeave) {
      setWindowBlurred(false);
      return;
    }
    const handleVisibility = () => {
      setWindowBlurred(document.hidden);
    };
    const handleBlur = () => setWindowBlurred(true);
    const handleFocus = () => setWindowBlurred(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [settings.blurOnWindowLeave]);

  // Idle auto-lock timer when PIN lock is enabled
  useEffect(() => {
    if (!settings.pinEnabled || settings.autoLockMinutes <= 0 || isLocked) {
      return;
    }

    const timeoutMs = settings.autoLockMinutes * 60 * 1000;
    let timerId = window.setTimeout(onLock, timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(onLock, timeoutMs);
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true });
    }

    return () => {
      window.clearTimeout(timerId);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
    };
  }, [settings.pinEnabled, settings.autoLockMinutes, isLocked, onLock]);

  return { notice, clearNotice, windowBlurred };
}
