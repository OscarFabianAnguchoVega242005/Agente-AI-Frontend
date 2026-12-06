import { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Download, Eye, FolderDown, Globe, Monitor, RotateCw, ShieldCheck, Smartphone, Tablet, X } from 'lucide-react';
import { Markdown } from './Markdown';
import { suspiciousLinkReason } from '../lib/links';
import {
  buildPreviewDocument,
  downloadFile,
  downloadZip,
  isHtmlFile,
  PREVIEW_NAVIGATE_MESSAGE,
  PREVIEW_OPEN_MESSAGE,
  resolveRelative,
  type CodeFile,
} from '../lib/files';

export interface PreviewState {
  files: CodeFile[];
  entry: string;
}

type Device = 'desktop' | 'tablet' | 'mobile';
const DEVICE_WIDTH: Record<Device, string> = { desktop: '100%', tablet: '768px', mobile: '390px' };

interface Props {
  preview: PreviewState;
  onClose: () => void;
  onChangeEntry: (entry: string) => void;
}

/**
 * Vista previa de lo que construyó Atlas.
 * El código se ejecuta en un iframe con sandbox SIN allow-same-origin: corre en un origen opaco,
 * así que no puede leer la sesión de Atlas (localStorage, cookies) ni el DOM de la app.
 */
export function PreviewPanel({ preview, onClose, onChangeEntry }: Props) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [device, setDevice] = useState<Device>('desktop');
  const [reloadKey, setReloadKey] = useState(0);
  const [codeFile, setCodeFile] = useState(preview.entry);
  // Sin red por defecto: una página generada no puede enviar datos fuera (ver previewCsp en lib/files)
  const [allowNetwork, setAllowNetwork] = useState(false);
  const [escaped, setEscaped] = useState(false);
  /** Enlace externo que la página pidió abrir (pendiente de que el usuario confirme) */
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const loads = useRef(0);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const htmlFiles = useMemo(() => preview.files.filter(isHtmlFile), [preview.files]);
  const doc = useMemo(
    () => buildPreviewDocument(preview.files, preview.entry, allowNetwork),
    [preview, allowNetwork]
  );

  // Cada documento nuevo empieza su cuenta de cargas
  useEffect(() => {
    loads.current = 0;
  }, [doc, reloadKey]);

  /**
   * Un srcdoc solo se carga una vez: una segunda carga significa que la página navegó a otra dirección
   * (location = …, meta refresh), por ejemplo a una página falsa de inicio de sesión. Se restaura y se avisa.
   */
  const onFrameLoad = () => {
    loads.current += 1;
    if (loads.current > 1) {
      setEscaped(true);
      setReloadKey((k) => k + 1);
    }
  };
  const shownCode = preview.files.find((f) => f.path === codeFile) ?? preview.files[0];

  useEffect(() => {
    setCodeFile(preview.entry);
  }, [preview.entry]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Enlaces entre páginas del proyecto (p. ej. "nosotros.html") dentro de la vista previa
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // Solo se aceptan mensajes del iframe de la vista previa
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
      const data = e.data as { type?: unknown; href?: unknown };
      // Enlace externo: no se abre solo; se muestra la URL completa y el usuario decide
      if (data?.type === PREVIEW_OPEN_MESSAGE && typeof data.href === 'string') {
        if (/^https?:\/\//i.test(data.href) && data.href.length <= 4000) setPendingLink(data.href);
        return;
      }
      if (data?.type !== PREVIEW_NAVIGATE_MESSAGE || typeof data.href !== 'string') return;
      const target = resolveRelative(preview.entry, data.href);
      if (target && htmlFiles.some((f) => f.path === target)) {
        setTab('preview');
        onChangeEntry(target);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [preview.entry, htmlFiles, onChangeEntry]);

  const btn = (active: boolean) =>
    `h-8 px-2.5 rounded-full flex items-center gap-1.5 text-xs transition ${
      active ? 'bg-white/10 text-zinc-100' : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
    }`;

  return (
    <section
      aria-label="Vista previa"
      className="@container fixed inset-0 z-50 flex flex-col bg-[#131314] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:p-0 lg:static lg:z-auto lg:w-[48%] lg:min-w-[400px] lg:max-w-[960px] lg:border-l lg:border-white/[0.06] animate-fade"
    >
      {/* Barra superior */}
      <div className="h-14 lg:h-16 shrink-0 flex items-center gap-1.5 @md:gap-2 px-2 @md:px-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.04] shrink-0">
          <button
            type="button"
            onClick={() => setTab('preview')}
            aria-label="Vista previa"
            aria-pressed={tab === 'preview'}
            className={btn(tab === 'preview')}
          >
            <Eye className="w-3.5 h-3.5" /> <span className="@max-[22rem]:hidden">Vista previa</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('code')}
            aria-label="Código"
            aria-pressed={tab === 'code'}
            className={btn(tab === 'code')}
          >
            <Code2 className="w-3.5 h-3.5" /> <span className="@max-[22rem]:hidden">Código</span>
          </button>
        </div>

        {/* Simular tamaños solo tiene sentido si el panel es más ancho que un móvil */}
        {tab === 'preview' && (
          <div className="hidden @lg:flex items-center gap-0.5 ml-1">
            {(
              [
                ['desktop', Monitor, 'Escritorio'],
                ['tablet', Tablet, 'Tablet'],
                ['mobile', Smartphone, 'Móvil'],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => setDevice(id)}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                  device === id ? 'bg-white/10 text-zinc-100' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
        )}

        <div className="ml-auto flex items-center gap-0.5 @md:gap-1">
          {tab === 'preview' && (
            <button
              type="button"
              title={
                allowNetwork
                  ? 'Red permitida: la página puede conectarse a internet. Pulsa para bloquearla'
                  : 'Red bloqueada: la página no puede enviar datos fuera. Pulsa para permitirla (solo si confías en el contenido)'
              }
              aria-label={allowNetwork ? 'Bloquear red' : 'Permitir red'}
              aria-pressed={allowNetwork}
              onClick={() => setAllowNetwork((v) => !v)}
              className={`h-8 px-2.5 rounded-full flex items-center gap-1.5 text-xs transition ${
                allowNetwork ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              {allowNetwork ? <Globe className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              <span className="@max-[28rem]:hidden">{allowNetwork ? 'Red permitida' : 'Sin red'}</span>
            </button>
          )}
          {tab === 'preview' && (
            <button
              type="button"
              title="Recargar"
              aria-label="Recargar"
              onClick={() => setReloadKey((k) => k + 1)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          )}
          {preview.files.length > 1 && (
            <button
              type="button"
              title="Descargar todo (.zip)"
              aria-label="Descargar todo (.zip)"
              onClick={() => downloadZip(preview.files)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition"
            >
              <FolderDown className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Selector de página o archivo */}
      {(tab === 'preview' ? htmlFiles.length > 1 : preview.files.length > 1) && (
        <div className="shrink-0 flex gap-1 px-2 @md:px-3 py-2 overflow-x-auto overscroll-x-contain no-scrollbar border-b border-white/[0.06]">
          {(tab === 'preview' ? htmlFiles : preview.files).map((f) => {
            const active = tab === 'preview' ? f.path === preview.entry : f.path === shownCode?.path;
            return (
              <button
                key={f.path}
                type="button"
                onClick={() => (tab === 'preview' ? onChangeEntry(f.path) : setCodeFile(f.path))}
                className={`shrink-0 h-8 px-3 rounded-full text-xs font-mono transition ${
                  active ? 'bg-[#1f3760] text-[#d3e3fd]' : 'text-zinc-400 hover:bg-white/[0.06]'
                }`}
              >
                {f.path}
              </button>
            );
          })}
        </div>
      )}

      {/* Contenido */}
      <div className="flex-1 min-h-0 overflow-auto overscroll-contain">
        {tab === 'preview' ? (
          <div className="relative h-full w-full flex justify-center bg-[#0d0d0e] p-0 sm:p-3">
            {pendingLink && (
              <div
                role="alertdialog"
                aria-label="Abrir enlace externo"
                className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(32rem,92%)] rounded-2xl bg-[#1e1f20] border border-white/10 px-4 py-3 text-xs text-zinc-300 shadow-2xl"
              >
                <p className="mb-1 text-zinc-100">La página quiere abrir un enlace externo:</p>
                <p className="font-mono text-[11px] text-zinc-400 [overflow-wrap:anywhere] max-h-24 overflow-auto">{pendingLink}</p>
                {suspiciousLinkReason(pendingLink) && (
                  <p className="mt-1 text-amber-300">{suspiciousLinkReason(pendingLink)} Podría enviar datos fuera.</p>
                )}
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingLink(null)}
                    className="h-8 px-3 rounded-full text-zinc-300 hover:bg-white/[0.06]"
                  >
                    Cancelar
                  </button>
                  <a
                    href={pendingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPendingLink(null)}
                    className="h-8 px-3 rounded-full flex items-center bg-white/10 text-zinc-100 hover:bg-white/15"
                  >
                    Abrir en otra pestaña
                  </a>
                </div>
              </div>
            )}
            {escaped && (
              <div
                role="alert"
                className="absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-[90%] flex items-center gap-2 rounded-full bg-amber-500/15 border border-amber-500/30 px-4 py-2 text-xs text-amber-200 shadow-lg"
              >
                La página intentó salir de la vista previa y se restauró. No introduzcas datos en ella.
                <button type="button" onClick={() => setEscaped(false)} aria-label="Cerrar aviso" className="text-amber-300 hover:text-amber-100">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <iframe
              ref={iframeRef}
              key={`${preview.entry}-${reloadKey}-${allowNetwork ? 'net' : 'nonet'}`}
              title="Vista previa de la página"
              srcDoc={doc}
              onLoad={onFrameLoad}
              // Sin allow-popups: la página no puede abrir ventanas (p. ej. "https://atacante/?d=<datos>");
              // los enlaces externos se piden a Atlas, que muestra la URL y espera la confirmación del usuario
              sandbox="allow-scripts allow-forms allow-modals"
              referrerPolicy="no-referrer"
              className="h-full bg-white sm:rounded-lg shadow-2xl transition-[width] duration-200"
              style={{ width: DEVICE_WIDTH[device], maxWidth: '100%' }}
            />
          </div>
        ) : shownCode ? (
          <div className="p-3 @md:p-4">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => downloadFile(shownCode.path, shownCode.content)}
                className="h-9 max-w-full px-3 rounded-full flex items-center gap-1.5 text-xs text-zinc-300 hover:bg-white/[0.06]"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Descargar {shownCode.path.split('/').pop()}</span>
              </button>
            </div>
            <Markdown>{`\`\`\`\`${shownCode.language}:${shownCode.path}\n${shownCode.content}\n\`\`\`\``}</Markdown>
          </div>
        ) : null}
      </div>
    </section>
  );
}
