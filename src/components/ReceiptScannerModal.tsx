import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, ScanLine, X } from 'lucide-react';
import type { ReceiptDraft, ScanKind } from '../types/receipt';

interface ReceiptScannerModalProps {
  onClose: () => void;
  onUseDraft: (draft: ReceiptDraft, file: File, model: string) => void;
  onManualEntry: (file: File | null, kind: ScanKind) => void;
}

export function ReceiptScannerModal({ onClose, onUseDraft, onManualEntry }: ReceiptScannerModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<ScanKind>('receipt');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const isPdf = file?.type === 'application/pdf' || file?.name.toLowerCase().endsWith('.pdf');

  useEffect(() => {
    if (!file) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => controller.current?.abort(), []);

  const chooseFile = (selected: File | null) => {
    setError(null);
    if (!selected) { setFile(null); return; }
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(selected.type) && !selected.name.toLowerCase().endsWith('.pdf')) {
      setFile(null);
      setError('Choose a JPEG, PNG, or PDF file.');
      return;
    }
    if (selected.size === 0 || selected.size > 8 * 1024 * 1024) {
      setFile(null);
      setError('File must be between 1 byte and 8 MB.');
      return;
    }
    setFile(selected);
  };

  const scan = async () => {
    if (!file || scanning) return;
    setError(null);
    setScanning(true);
    controller.current = new AbortController();
    try {
      const response = await fetch(`/api/receipts/scan?kind=${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': isPdf ? 'application/pdf' : file.type },
        body: file,
        signal: controller.current.signal,
      });
      let result: { draft?: ReceiptDraft; model?: string; error?: string };
      try {
        result = await response.json() as typeof result;
      } catch {
        throw new Error('The scanner server returned an unreadable response. Please try again.');
      }
      if (!response.ok || !result.draft || !result.model) {
        throw new Error(result.error || 'Receipt scanning failed. Please try again.');
      }
      onUseDraft(result.draft, file, result.model);
    } catch (caught) {
      if (caught instanceof Error && caught.name !== 'AbortError') {
        setError(caught instanceof TypeError
          ? 'The scanner server is unavailable. Start the app server and try again.'
          : caught.message || 'Receipt scanning failed. Please try again.');
      }
    } finally {
      setScanning(false);
      controller.current = null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-xs p-0 sm:p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="scanner-title"
        className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 id="scanner-title" className="text-lg font-bold text-slate-900">Scan receipt or slip</h2>
            <p className="text-xs text-slate-500">Upload a clear JPEG, PNG, or PDF, up to 8 MB.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close scanner"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 sm:px-6 py-5 space-y-4 overflow-y-auto">
          <div role="group" aria-label="Image type" className="grid grid-cols-2 gap-2">
            {(['receipt', 'transfer'] as const).map((option) => (
              <button key={option} type="button" aria-pressed={kind === option}
                onClick={() => { setKind(option); setError(null); }}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold cursor-pointer ${kind === option
                  ? 'border-teal-700 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                {option === 'receipt' ? 'Shop receipt' : 'Maybank DuitNow slip'}
              </button>
            ))}
          </div>
          <label htmlFor="receipt-file" className="block text-xs font-semibold text-slate-700">{kind === 'transfer' ? 'Transfer slip image' : 'Receipt image'}</label>
          <input id="receipt-file" type="file" accept="image/jpeg,image/png,application/pdf,.pdf" disabled={scanning}
            onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-teal-800" />
          {previewUrl && (isPdf
            ? <object data={previewUrl} type="application/pdf" aria-label="PDF preview" className="h-80 w-full rounded-xl border border-slate-200 bg-slate-50">
                <a href={previewUrl} target="_blank" rel="noreferrer">Open PDF preview</a>
              </object>
            : <img src={previewUrl} alt={kind === 'transfer' ? 'Transfer slip preview' : 'Receipt preview'} className="max-h-80 w-full object-contain rounded-xl border border-slate-200 bg-slate-50" />)}
          {scanning && <p role="status" className="flex items-center gap-2 text-sm text-teal-800">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Scanning {kind === 'transfer' ? 'transfer slip' : 'receipt'} on this computer…
          </p>}
          {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />{error}
          </p>}
          <p className="text-xs text-slate-500">{kind === 'transfer'
            ? 'Only an outgoing personal expense should be saved. Enter what the payment was for; account numbers and references are not stored.'
            : 'Review every extracted value before saving. The image is used for scanning and review only.'}</p>
        </div>
        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => onManualEntry(file, kind)}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
            Enter manually
          </button>
          <button type="button" onClick={scan} disabled={!file || scanning}
            className="min-h-[44px] px-4 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer">
            <ScanLine className="w-4 h-4" aria-hidden="true" />{scanning ? 'Scanning…' : 'Scan image'}
          </button>
        </div>
      </div>
    </div>
  );
}
