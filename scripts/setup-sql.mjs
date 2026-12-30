import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export function setupSql(){
 const files=['schema','auth-rls','technician-checkouts','workspace','service-write','workspace-write','verified-login','technician-applications','technician-signup-wards','farmer-password-login','request-acceptance-lock','farmer-ward-approval','farmer-profile-edit','persistent-session','admin-notices']
 const parts=files.map(file=>{
  const sql=readFileSync(new URL('../supabase/'+file+'.sql',import.meta.url),'utf8')
  return '-- '+file+'.sql\n'+sql.replace(/^(begin|commit);\s*$/gmi,'')
 })
 return ['-- Rupa development setup. Run once on a NEW EMPTY Supabase project only.',
  'begin;',...parts,'commit;'].join('\n')
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 writeFileSync(new URL('../supabase/setup.generated.sql',import.meta.url),setupSql())
 console.log('Generated supabase/setup.generated.sql')
}
