import { createClient } from '@supabase/supabase-js';

export function getSupabaseStorage() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;

  if (!url || !key) {
    throw new Error('SUPABASE_URL y SUPABASE_SERVICE_KEY son obligatorios');
  }

  const bucket = process.env.SUPABASE_BUCKET || 'files';
  const client = createClient(url, key, {
    auth: { persistSession: false },
  });

  return client.storage.from(bucket);
}
