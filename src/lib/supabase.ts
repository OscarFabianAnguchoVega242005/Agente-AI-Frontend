import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;

if (!supabaseUrl || !supabaseAnonKey || !apiBaseUrl) {
  throw new Error('Faltan variables de entorno VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY o VITE_API_BASE_URL');
}

// detectSessionInUrl: false — Atlas no usa redirecciones de Supabase Auth (inicia sesión con contraseña o con el
// ID token de Google). Con el valor por defecto, cualquiera podía enviar un enlace a la app con tokens de SU cuenta
// en el "#" y la víctima quedaba dentro de la cuenta del atacante (login CSRF): sus mensajes y conectores irían ahí.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
});
export const API_BASE_URL = apiBaseUrl.replace(/\/$/, '');
/** Datos públicos del proyecto (la clave publicable va en el navegador por diseño). */
export const SUPABASE_URL = supabaseUrl.replace(/\/$/, '');
export const SUPABASE_ANON_KEY = supabaseAnonKey;