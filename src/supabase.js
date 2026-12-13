import { createClient } from '@supabase/supabase-js';

const url =
  import.meta.env.VITE_SUPABASE_URL ||
  'https://dbkdeuhqnrkcvvxizzvo.supabase.co';

const key =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_ylObAXlNIWb8-yjIEAD0fw_Vgevex-C';

export const supabaseReady = Boolean(url && key);

export const supabase = createClient(url, key);
