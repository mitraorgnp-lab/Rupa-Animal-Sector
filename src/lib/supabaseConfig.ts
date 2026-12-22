export const supabaseUrl=import.meta.env.VITE_SUPABASE_URL
export const supabaseKey=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabaseEnabled=Boolean(supabaseUrl||supabaseKey)
export const sharedWorkspace=import.meta.env.VITE_SHARED_WORKSPACE!=='false'
export const localDemo=import.meta.env.DEV&&import.meta.env.MODE==='demo'&&!supabaseEnabled
