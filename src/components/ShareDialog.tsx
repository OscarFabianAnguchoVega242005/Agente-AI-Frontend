import { useEffect, useState } from 'react';
import { Check, Copy, Globe, Link2, LoaderCircle, RefreshCw, Share2, Trash2, Users, X } from 'lucide-react';
import { api, type ShareInfo, type ShareVisibility } from '../lib/api';

interface Props {
  conversationId: string;
  title: string;
  onClose: () => void;
}

export function shareUrl(token: string): string {
  return `${window.location.origin}/s/${token}`;
}

/**
 * Compartir una conversación por enlace. Se comparte una copia tal como está ahora (como en ChatGPT o Claude):
 * solo los mensajes y las respuestas, sin la traza de herramientas ni los archivos adjuntos.
 */
export function ShareDialog({ conversationId, title, onClose }: Props) {
  const [share, setShare] = useState<ShareInfo | null>(null);
  const [visibility, setVisibility] = useState<ShareVisibility>('team');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'revoke' | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getShare(conversationId)
      .then(({ share: info }) => {
        if (cancelled) return;
        setShare(info);
        if (info) setVisibility(info.visibility);
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(shareUrl(token));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('No se pudo copiar: selecciona el enlace y cópialo a mano.');
    }
  };

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const { share: info } = await api.saveShare(conversationId, visibility);
      setShare(info);
      await copy(info.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const revoke = async () => {
    setBusy('revoke');
    setError(null);
    try {
      await api.revokeShare(conversationId);
      setShare(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const nativeShare = async (token: string) => {
    try {
      await navigator.share({ title: `${title} · Atlas`, url: shareUrl(token) });
    } catch {
      // cancelado por el usuario
    }
  };

  const changed = share !== null && share.visibility !== visibility;
  const option = (value: ShareVisibility, Icon: typeof Users, label: string, hint: string) => (
    <label
      className={`flex items-start gap-3 rounded-2xl border px-4 py-3 cursor-pointer transition ${
        visibility === value ? 'border-[#8ab4f8]/60 bg-[#8ab4f8]/[0.06]' : 'border-white/10 hover:bg-white/[0.03]'
      }`}
    >
      <input
        type="radio"
        name="share-visibility"
        value={value}
        checked={visibility === value}
        onChange={() => setVisibility(value)}
        className="sr-only"
      />
      <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${visibility === value ? 'text-[#8ab4f8]' : 'text-zinc-400'}`} />
      <span className="min-w-0">
        <span className="block text-sm text-zinc-100">{label}</span>
        <span className="block text-xs leading-5 text-zinc-400 mt-0.5">{hint}</span>
      </span>
    </label>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-fade" onClick={busy ? undefined : onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        className="relative w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#1e1f20] border border-white/10 shadow-2xl p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-pop"
      >
        <div className="flex items-start gap-3">
          <h2 id="share-title" className="flex-1 min-w-0 text-lg font-medium text-zinc-100">
            Compartir conversación
            <span className="block text-sm font-normal text-zinc-400 truncate mt-0.5" title={title}>
              {title}
            </span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 -mt-1 -mr-1 shrink-0 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center">
            <LoaderCircle className="w-6 h-6 animate-spin text-zinc-500" />
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-2" role="radiogroup" aria-label="Quién puede verla">
              {option('team', Users, 'Solo el equipo', 'Quien tenga el enlace y una cuenta de Atlas. Recomendado para auditorías y código de la empresa.')}
              {option('public', Globe, 'Cualquiera con el enlace', 'No hace falta iniciar sesión. Úsalo solo si no hay nada confidencial.')}
            </div>

            <p className="mt-4 text-xs leading-5 text-zinc-500">
              Se comparte una copia de los mensajes y respuestas tal como están ahora. No se incluyen archivos adjuntos ni los
              pasos internos de Atlas. Los mensajes nuevos no aparecen hasta que actualices el enlace.
            </p>

            {share && (
              <div className="mt-4 flex items-center gap-2 rounded-2xl bg-black/30 border border-white/10 pl-3 pr-1.5 py-1.5">
                <Link2 className="w-4 h-4 shrink-0 text-zinc-500" />
                <input
                  readOnly
                  value={shareUrl(share.token)}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Enlace para compartir"
                  className="flex-1 min-w-0 bg-transparent text-sm text-zinc-200 outline-none font-mono"
                />
                <button
                  type="button"
                  onClick={() => void copy(share.token)}
                  className="h-8 px-3 shrink-0 rounded-full flex items-center gap-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 hover:bg-white transition"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
              </div>
            )}
            {share && (
              <p className="mt-2 text-xs text-zinc-500">
                Compartida el {new Date(share.shared_at).toLocaleString()} · {share.turns} mensaje{share.turns === 1 ? '' : 's'}
              </p>
            )}

            {error && (
              <p role="alert" className="mt-3 text-sm text-red-300">
                {error}
              </p>
            )}

            <div className="mt-5 flex flex-col-reverse min-[400px]:flex-row gap-2 min-[400px]:items-center">
              {share && (
                <button
                  type="button"
                  onClick={() => void revoke()}
                  disabled={busy !== null}
                  className="h-10 px-4 rounded-full text-sm text-red-300 hover:bg-red-500/10 disabled:opacity-50 flex items-center justify-center gap-2 transition"
                >
                  {busy === 'revoke' ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Dejar de compartir
                </button>
              )}
              <div className="min-[400px]:ml-auto flex gap-2">
                {share && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={() => void nativeShare(share.token)}
                    aria-label="Compartir con otra app"
                    className="h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-zinc-300 hover:bg-white/[0.06]"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={busy !== null}
                  className="flex-1 min-[400px]:flex-initial h-10 px-4 rounded-full text-sm font-medium bg-[#8ab4f8] text-[#062e6f] hover:bg-[#a8c7fa] disabled:opacity-60 flex items-center justify-center gap-2 transition"
                >
                  {busy === 'save' ? (
                    <LoaderCircle className="w-4 h-4 animate-spin" />
                  ) : share ? (
                    <RefreshCw className="w-4 h-4" />
                  ) : (
                    <Link2 className="w-4 h-4" />
                  )}
                  {share ? (changed ? 'Guardar y copiar' : 'Actualizar enlace') : 'Crear enlace'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
