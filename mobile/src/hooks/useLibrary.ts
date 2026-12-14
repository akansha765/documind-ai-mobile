import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../config';
import type { DocumentRecord, PickedFile } from '../lib/types';

/** Loads the document library, uploads files and polls documents still being processed. */
export function useLibrary() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      setDocuments(await api.listDocuments());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach the DocuMind server');
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load. State is only set from the promise callbacks, never synchronously in the effect.
  useEffect(() => {
    let cancelled = false;
    api.listDocuments().then(
      (docs) => {
        if (cancelled) return;
        setDocuments(docs);
        setLoading(false);
      },
      (e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Could not reach the DocuMind server');
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // While anything is still processing, poll until it is ready or failed.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (documents.some((d) => d.status === 'processing')) {
      timer.current = setTimeout(() => void refresh(), 1500);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [documents, refresh]);

  const upload = useCallback(async (file: PickedFile) => {
    setUploading(true);
    try {
      const doc = await api.uploadDocument(file);
      setDocuments((prev) => [doc, ...prev]);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }, []);

  const remove = useCallback(async (id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    try {
      await api.deleteDocument(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
      void refresh();
    }
  }, [refresh]);

  return { documents, loading, error, uploading, refresh, upload, remove };
}
