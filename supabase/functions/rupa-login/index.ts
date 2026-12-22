import {createClient} from 'npm:@supabase/supabase-js@2.120.1'
import {handle} from './login.mjs'

Deno.serve(request=>handle(request,createClient,Deno.env))
