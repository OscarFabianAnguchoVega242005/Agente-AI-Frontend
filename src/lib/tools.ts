import {
  Brain,
  Bug,
  FileText,
  Files,
  FlaskConical,
  FolderTree,
  GitBranch,
  GitPullRequest,
  Globe,
  History,
  Hourglass,
  KeyRound,
  List,
  Mail,
  Package,
  MailOpen,
  MailPlus,
  Search,
  ShieldCheck,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { AgentStep } from '../types';

export interface StepView {
  icon: LucideIcon;
  label: string;
  failed: boolean;
  link?: { href: string; text: string };
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseJson(text: string | null): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function describeStep(step: AgentStep): StepView {
  const input = step.tool_input ?? {};
  const failed = (step.tool_output ?? '').startsWith('Error ejecutando');

  switch (step.tool_name) {
    case 'list_repos':
      return { icon: List, label: 'Listó tus repositorios', failed };
    case 'list_owner_repos': {
      const out = parseJson(step.tool_output);
      const total = out && typeof out.total === 'number' ? out.total : null;
      const owner = (out && str(out.owner)) || str(input.owner).replace(/^https?:\/\/(www\.)?github\.com\//i, '');
      return {
        icon: List,
        label: `Listó los repositorios de ${owner || 'la cuenta'}${total === null ? '' : ` (${total})`}`,
        failed,
      };
    }
    case 'get_repo_tree':
      return { icon: FolderTree, label: `Exploró la estructura de ${str(input.repo) || 'el repositorio'}`, failed };
    case 'read_file':
      return { icon: FileText, label: `Leyó ${str(input.path) || 'un archivo'}`, failed };
    case 'read_files': {
      const paths = Array.isArray(input.paths) ? input.paths.map(String) : [];
      const preview = paths.slice(0, 2).join(', ');
      const label =
        paths.length === 0
          ? 'Leyó varios archivos'
          : `Leyó ${paths.length} archivo${paths.length === 1 ? '' : 's'}: ${preview}${paths.length > 2 ? '…' : ''}`;
      return { icon: Files, label, failed };
    }
    case 'search_code':
      return { icon: Search, label: `Buscó "${str(input.query)}" en el código`, failed };
    case 'commit_changes':
    case 'commit_files_to_branch': {
      const files = Array.isArray(input.files) ? input.files.length : 0;
      const out = parseJson(step.tool_output);
      // El backend devuelve la rama real (con prefijo agent/ forzado)
      const branch = (out && str(out.branch)) || str(input.newBranch);
      const owner = out ? str(out.owner) : '';
      const repo = (out && str(out.repo)) || str(input.repo).split('/').pop() || '';
      const compareUrl = out ? str(out.compareUrl) : '';
      return {
        icon: GitBranch,
        label: `Subió ${files} archivo${files === 1 ? '' : 's'} a ${branch || 'una rama nueva'}`,
        failed,
        link:
          !failed && compareUrl.startsWith('https://github.com/')
            ? { href: compareUrl, text: 'Ver cambios' }
            : !failed && owner && repo && branch
              ? {
                  href: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tree/${branch
                    .split('/')
                    .map(encodeURIComponent)
                    .join('/')}`,
                  text: 'Ver rama',
                }
              : undefined,
      };
    }
    case 'scan_secrets': {
      const out = parseJson(step.tool_output);
      const count = out && typeof out.findings_count === 'number' ? out.findings_count : null;
      const scanned = out && typeof out.files_scanned === 'number' ? out.files_scanned : null;
      const label =
        count === null
          ? 'Escaneó el repositorio en busca de credenciales'
          : count === 0
            ? `Escaneó ${scanned ?? ''} archivos: sin credenciales expuestas`
            : `Escaneó ${scanned ?? ''} archivos: ${count} posible${count === 1 ? '' : 's'} credencial${count === 1 ? '' : 'es'} expuesta${count === 1 ? '' : 's'}`;
      return { icon: KeyRound, label: label.replace(/\s+/g, ' '), failed: failed || (count ?? 0) > 0 };
    }
    case 'scan_git_history': {
      const out = parseJson(step.tool_output);
      const count = out && typeof out.findings_count === 'number' ? out.findings_count : null;
      const commits = out && typeof out.commits_scanned === 'number' ? out.commits_scanned : null;
      const onlyHistory = out && typeof out.only_in_history === 'number' ? out.only_in_history : 0;
      const branches = out && Array.isArray(out.branches_scanned) ? out.branches_scanned.length : 0;
      const where = branches > 1 ? ` de ${branches} ramas` : '';
      const label =
        count === null
          ? 'Revisó el historial de Git en busca de credenciales'
          : count === 0
            ? `Revisó ${commits ?? ''} commits${where}: sin credenciales`
            : `Revisó ${commits ?? ''} commits${where}: ${count} credencial${count === 1 ? '' : 'es'} en el historial${onlyHistory ? ` (${onlyHistory} ya borrada${onlyHistory === 1 ? '' : 's'} del código)` : ''}`;
      return { icon: History, label: label.replace(/\s+/g, ' '), failed: failed || (count ?? 0) > 0 };
    }
    case 'scan_code_patterns': {
      const out = parseJson(step.tool_output);
      const results = out && Array.isArray(out.results) ? (out.results as Array<Record<string, unknown>>) : null;
      const scanned = out && typeof out.files_scanned === 'number' ? out.files_scanned : null;
      const serious = results ? results.filter((r) => r.severity_hint === 'crítica' || r.severity_hint === 'alta').length : 0;
      const label =
        results === null
          ? 'Analizó el código en busca de patrones vulnerables'
          : results.length === 0
            ? `Analizó ${scanned ?? ''} archivos: sin patrones peligrosos`
            : `Analizó ${scanned ?? ''} archivos: ${results.length} tipo${results.length === 1 ? '' : 's'} de patrón a revisar${serious ? ` (${serious} de severidad alta)` : ''}`;
      return { icon: Bug, label: label.replace(/\s+/g, ' '), failed: failed || serious > 0 };
    }
    case 'github_security_overview': {
      const out = parseJson(step.tool_output);
      const repo = (out && str(out.repo)) || str(input.repo);
      const obs = out && Array.isArray(out.observations) ? out.observations.length : null;
      return {
        icon: ShieldCheck,
        label: `Revisó la configuración de seguridad en GitHub${repo ? ` de ${repo}` : ''}${
          obs === null ? '' : obs === 0 ? ': sin observaciones' : ` (${obs} observaci${obs === 1 ? 'ón' : 'ones'})`
        }`,
        failed,
      };
    }
    case 'audit_dependencies': {
      const out = parseJson(step.tool_output);
      const checked = out && typeof out.packages_checked === 'number' ? out.packages_checked : null;
      const vulnerable = out && typeof out.vulnerable_packages === 'number' ? out.vulnerable_packages : null;
      const label =
        out && str(out.error)
          ? 'No pudo consultar la base de vulnerabilidades (OSV)'
          : checked === null || vulnerable === null
            ? 'Revisó las dependencias en busca de vulnerabilidades conocidas'
            : vulnerable === 0
              ? `Revisó ${checked} dependencias: sin vulnerabilidades conocidas`
              : `Revisó ${checked} dependencias: ${vulnerable} con vulnerabilidades conocidas (CVE)`;
      return { icon: Package, label, failed: failed || (vulnerable ?? 0) > 0 };
    }
    case 'run_checks': {
      const out = parseJson(step.tool_output);
      const conclusion = out ? str(out.conclusion) : '';
      const url = out ? str(out.run_url) : '';
      const commands = Array.isArray(input.commands) ? input.commands.map(String) : [];
      const what = commands.length ? `: ${commands.slice(0, 3).join(' · ')}${commands.length > 3 ? '…' : ''}` : '';
      const label =
        conclusion === 'success'
          ? `Pruebas superadas en GitHub Actions${what}`
          : conclusion === 'failure'
            ? `Pruebas fallidas en GitHub Actions${what}`
            : conclusion === 'timeout'
              ? 'Las pruebas en GitHub Actions siguen en curso'
              : conclusion === 'not_started'
                ? 'GitHub Actions no arrancó las pruebas'
                : `Ejecutó pruebas en GitHub Actions${what}`;
      return {
        icon: FlaskConical,
        label,
        failed: failed || (conclusion !== '' && conclusion !== 'success'),
        link: url.startsWith('https://github.com/') ? { href: url, text: 'Ver ejecución' } : undefined,
      };
    }
    case 'create_pull_request': {
      const out = parseJson(step.tool_output);
      const url = out ? str(out.url) : '';
      const number = out && typeof out.number === 'number' ? out.number : null;
      return {
        icon: GitPullRequest,
        label: number ? `Abrió el Pull Request #${number}` : `Abrió un Pull Request: ${str(input.title)}`,
        failed,
        link: !failed && url.startsWith('https://github.com/') ? { href: url, text: 'Ver PR' } : undefined,
      };
    }
    case 'model_fallback':
      return {
        icon: Zap,
        label: str(input.to) ? `Cambió al modelo ${str(input.to)} (${str(input.from) || 'el anterior'} sin cuota disponible)` : 'Cambió de modelo (sin cuota disponible)',
        failed: false,
      };
    case 'overload_wait': {
      const seconds = typeof input.seconds === 'number' ? input.seconds : 0;
      return { icon: Hourglass, label: `Modelo saturado: reintentando en ${seconds} s`, failed: false };
    }
    case 'rate_limit_wait': {
      const seconds = typeof input.seconds === 'number' ? input.seconds : 0;
      return { icon: Hourglass, label: `Esperó ${seconds} s por el límite del plan gratuito`, failed: false };
    }
    case 'web_search': {
      const out = parseJson(step.tool_output);
      const sources = out && Array.isArray(out.sources) ? out.sources.length : null;
      const query = str(input.query);
      const short = query.length > 80 ? `${query.slice(0, 80)}…` : query;
      return {
        icon: Globe,
        label: `Buscó en internet: "${short}"${sources ? ` (${sources} fuente${sources === 1 ? '' : 's'})` : ''}`,
        failed,
      };
    }
    case 'list_commits': {
      const out = parseJson(step.tool_output);
      const n = out && typeof out.commits_returned === 'number' ? out.commits_returned : null;
      const path = str(input.path);
      return {
        icon: History,
        label: `Revisó ${n ?? 'los'} commits${path ? ` de ${path}` : ''} y sus autores`,
        failed,
      };
    }
    case 'get_commit': {
      const out = parseJson(step.tool_output);
      const url = out ? str(out.url) : '';
      return {
        icon: GitBranch,
        label: `Revisó el commit ${str(input.sha).slice(0, 7)}`,
        failed,
        link: !failed && url.startsWith('https://github.com/') ? { href: url, text: 'Ver commit' } : undefined,
      };
    }
    case 'gmail_search': {
      const out = parseJson(step.tool_output);
      const found = out && typeof out.found === 'number' ? out.found : null;
      const query = str(input.query).trim();
      const short = query.length > 60 ? `${query.slice(0, 60)}…` : query;
      return {
        icon: Mail,
        label: `Buscó en Gmail${short ? `: "${short}"` : ' en la bandeja de entrada'}${
          found === null ? '' : found === 0 ? ' (sin resultados)' : ` (${found} correo${found === 1 ? '' : 's'})`
        }`,
        failed,
      };
    }
    case 'gmail_read': {
      const out = parseJson(step.tool_output);
      const subject = out ? str(out.subject) : '';
      const short = subject.length > 70 ? `${subject.slice(0, 70)}…` : subject;
      return { icon: MailOpen, label: short ? `Leyó el correo "${short}"` : 'Leyó un correo', failed };
    }
    case 'gmail_create_draft': {
      const out = parseJson(step.tool_output);
      const to = (out && str(out.to)) || str(input.to);
      const url = out ? str(out.url) : '';
      return {
        icon: MailPlus,
        label: `${out?.reply ? 'Preparó una respuesta' : 'Creó un borrador'}${to ? ` para ${to.length > 60 ? `${to.slice(0, 60)}…` : to}` : ''}`,
        failed,
        link: !failed && url.startsWith('https://mail.google.com/') ? { href: url, text: 'Abrir en Gmail' } : undefined,
      };
    }
    case 'save_project_memory':
      return { icon: Brain, label: `Guardó notas del proyecto ${str(input.repo_name)}`.trim(), failed };
    default:
      return { icon: Wrench, label: `Usó ${step.tool_name}`, failed };
  }
}
