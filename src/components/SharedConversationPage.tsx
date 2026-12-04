import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Copy, Check, Globe, Paperclip, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { api, ApiError, type SharedConversation } from '../lib/api';
import { modeMeta } from '../lib/modes';
import type { AgentMode } from '../types';
import { AtlasLogo } from './AtlasLogo';
import { AuthScreen } from './AuthScreen';
import { Markdown } from './Markdown';

/** Token del enlace /s/<token>, o null si la URL no es de una conversación compartida. */
export function sharedTokenFromUrl(): string | null {
  const match = /^\/s\/([A-Za-z0-9_-]{22})\/?$/.exec(window.location.pathname);
  return match?.[1] ?? null;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ok'; data: SharedConversation }
  | { kind: 'login' }
  | { kind: 'error'; message: string };

/** Vista de solo lectura de una conversación compartida (pública o solo para el equipo). */
export function SharedConversationPage({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    try {
      const data = await api.getShared(token);
      setState({ kind: 'ok', data });
      document.title = `${data.title} · Atlas`;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setState({ kind: 'login' });
      else setState({ kind: 'error', message: (err as Error).message });
    }
  }, [token]);

  useEffect(() => {
    // No indexar conversaciones compartidas en buscadores
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    void load();
    // Si hace falta iniciar sesión (enlace del equipo), se recarga al entrar
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') void load();
    });
    return () => {
      listener.subscription.unsubscribe();
      meta.remove();
    };
  }, [load]);

  if (state.kind === 'loading') {
    return (
      <div className="h-full flex items-center justify-center">
        <AtlasLogo className="w-10 h-10" thinking />
      </div>
    );
  }

  if (state.kind === 'login') {
    return (
      <div className="h-full flex flex-col">
        <div className="shrink-0 px-4 pt-4">
          <div className="max-w-md mx-auto rounded-2xl bg-[#1f3760]/60 border border-[#8ab4f8]/20 px-4 py-3 text-sm text-[#d3e3fd] flex items-start gap-2">
            <Users className="w-4 h-4 mt-0.5 shrink-0" />
            Esta conversación se compartió solo con el equipo. Inicia sesión en Atlas para verla.
          </div>
        </div>
        <div className="flex-1 min-h-0">
          <AuthScreen />
        </div>
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 px-6 text-center">
        <AtlasLogo className="w-10 h-10" />
        <p className="text-zinc-300">{state.message}</p>
        <a href="/" className="h-10 px-4 rounded-full bg-zinc-100 text-zinc-900 text-sm font-medium flex items-center gap-2 hover:bg-white">
          Ir a Atlas <ArrowRight className="w-4 h-4" />
        </a>
      </div>
    );
  }

  const { data } = state;
  return (
    <div className="h-full overflow-y-auto">
      <header className="sticky top-0 z-10 bg-[#131314]/90 backdrop-blur border-b border-white/[0.06]">
        <div className="max-w-3xl mx-auto h-14 px-4 flex items-center gap-3">
          <a href="/" className="flex items-center gap-2 shrink-0" aria-label="Ir a Atlas">
            <AtlasLogo className="w-6 h-6" />
            <span className="text-lg font-medium text-zinc-100 max-sm:hidden">Atlas</span>
          </a>
          <span className="min-w-0 flex-1 truncate text-sm text-zinc-400" title={data.title}>
            {data.title}
          </span>
          <a
            href="/"
            className="h-9 px-3.5 shrink-0 rounded-full bg-zinc-100 text-zinc-900 text-xs font-medium flex items-center gap-1.5 hover:bg-white"
          >
            {data.is_owner ? 'Abrir en Atlas' : 'Probar Atlas'}
          </a>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pb-16">
        <div className="pt-6 pb-4 border-b border-white/[0.06]">
          <h1 className="text-2xl font-medium text-zinc-50 [overflow-wrap:anywhere]">{data.title}</h1>
          <p className="mt-2 text-xs text-zinc-500 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex items-center gap-1">
              {data.visibility === 'team' ? <Users className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
              {data.visibility === 'team' ? 'Compartida con el equipo' : 'Compartida públicamente'}
            </span>
            {data.owner_name && <span>por {data.owner_name}</span>}
            <span>{new Date(data.shared_at).toLocaleString()}</span>
            {data.target_repo && <span className="font-mono">{data.target_repo}</span>}
          </p>
        </div>

        <div className="space-y-8 pt-6">
          {data.turns.map((turn, i) => {
            const mode = modeMeta(turn.mode as AgentMode);
            return (
              <section key={i} className="space-y-4">
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-3xl rounded-tr-lg bg-[#2a2b2d] px-4 py-2.5 text-[15px] leading-7 text-zinc-100 whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {turn.prompt}
                    {turn.attachments > 0 && (
                      <span className="mt-1 flex items-center gap-1 text-xs text-zinc-400">
                        <Paperclip className="w-3.5 h-3.5" />
                        {turn.attachments} archivo{turn.attachments === 1 ? '' : 's'} adjunto{turn.attachments === 1 ? '' : 's'} (no se comparten)
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex gap-3">
                  <AtlasLogo className="w-7 h-7 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 text-xs text-zinc-500 flex items-center gap-1.5">
                      <mode.icon className="w-3.5 h-3.5" /> {mode.label}
                    </div>
                    {turn.response ? (
                      <>
                        <Markdown>{turn.response}</Markdown>
                        <CopyResponse text={turn.response} />
                      </>
                    ) : (
                      <p className="text-sm text-zinc-500">Sin respuesta.</p>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        <p className="mt-12 text-center text-xs text-zinc-600">
          Copia de solo lectura. Los mensajes posteriores a la fecha de compartir no aparecen.
        </p>
      </main>
    </div>
  );
}

function CopyResponse({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        });
      }}
      aria-label="Copiar respuesta"
      className="mt-2 -ml-2 w-9 h-9 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
    >
      {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
    </button>
  );
}

