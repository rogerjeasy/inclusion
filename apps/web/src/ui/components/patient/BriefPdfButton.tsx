// CARE-01: the Oncologist Brief as a PDF, made on this device. Where the browser can share files
// (most phones), it opens the share sheet; elsewhere the PDF is saved. Nothing is uploaded.
import { useState } from 'react';
import { usePatient, usePreferences, type Brief } from '../../../application';
import { briefPdfBlocks, renderBriefPdf } from '../../lib/briefPdf';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';

const FILE_NAME = 'inclusion-oncologist-brief.pdf';

function save(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = FILE_NAME;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BriefPdfButton({ brief }: { brief: Brief }) {
  const { t, language } = usePreferences();
  const { isDemo, actions } = usePatient();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'idle' | 'shared' | 'saved' | 'failed'>('idle');

  const make = async () => {
    setBusy(true);
    setStatus('idle');
    try {
      const blob = await renderBriefPdf(
        briefPdfBlocks(brief, t, language, { synthetic: isDemo }),
        t('pdf.footer'),
      );
      const file = new File([blob], FILE_NAME, { type: 'application/pdf' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: t('brief.briefTitle') });
          actions.recordImpact('brief_shared');
          setStatus('shared');
        } catch (e) {
          // The person closed the share sheet: nothing went wrong, nothing was shared.
          if ((e as { name?: string }).name !== 'AbortError') {
            save(blob);
            setStatus('saved');
          }
        }
      } else {
        save(blob);
        setStatus('saved');
      }
    } catch {
      setStatus('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button busy={busy} onClick={() => void make()}>
        <Icon name="file" />
        {t('pdf.button')}
      </Button>
      <span role="status" className="fine-print muted">
        {status === 'shared' && t('pdf.shared')}
        {status === 'saved' && t('pdf.saved')}
      </span>
      {status === 'failed' && <Alert tone="error">{t('pdf.failed')}</Alert>}
    </>
  );
}
