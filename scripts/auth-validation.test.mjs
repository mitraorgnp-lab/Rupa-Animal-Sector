import test from 'node:test'
import assert from 'node:assert/strict'
import {
 checkPasswordStrength,
 getPhoneError,
 isValidPhone,
 isValidUsername,
 normalizePhone,
 suggestAvailableUsernames,
 usernameToAuthEmail,
 validateRegistrationValues
} from '../src/lib/authValidation.ts'
import {
 classifyServerError,
 classifySignUpError,
 extractLegacyPhone10,
 isValidRegistrationPassword,
 login,
 normalizePhone10
} from '../supabase/functions/rupa-login/login-core.mjs'

const baseRegistration={
 fullName:'Sita Adhikari',
 email:'sita@example.org',
 phone:'9806652528',
 ward:'1',
 tole:'Simpani',
 role:'farmer',
 password:'rupa2083',
 confirmPassword:'rupa2083',
 licenseNumber:''
}

test('client phone validation enforces strictly one 10-digit number',()=>{
 assert.equal(isValidPhone('9806652528'),true)
 assert.equal(isValidPhone('९८०६६५२५२८'),true)
 assert.equal(normalizePhone('९८०६६५२५२८'),'9806652528')
 assert.equal(getPhoneError('9806652528','en',false),undefined)
 assert.equal(getPhoneError('9806652528','en',true),undefined)

 // More than 10 digits rejected immediately even in live mode
 assert.equal(isValidPhone('98066585897'),false)
 assert.match(getPhoneError('98066585897','en',true)||'',/10 digits/)
 assert.match(getPhoneError('98066585897','en',false)||'',/remove 1/)

 // Fewer than 10 digits rejected on submit, silent while typing
 assert.equal(isValidPhone('980665252'),false)
 assert.equal(getPhoneError('980665252','en',true),undefined)
 assert.match(getPhoneError('980665252','en',false)||'',/1 more needed/)

 // Multiple phone numbers rejected immediately
 for(const multi of ['9806652528, 9806652529','9806652528 / 9806652529','9806652528 9806652529','9806652528;9806652529']){
  assert.equal(isValidPhone(multi),false,`Expected rejection for ${multi}`)
  assert.match(getPhoneError(multi,'en',true)||'',/only one 10-digit/i)
 }

 // Country code prefix rejected in input field
 assert.equal(isValidPhone('+9779806652528'),false)
 assert.match(getPhoneError('+9779806652528','en',true)||'',/without \+country code/i)

 // Non-digit characters rejected immediately
 assert.equal(isValidPhone('98066abcde'),false)
 assert.match(getPhoneError('98066abcde','en',true)||'',/digits 0–9 only/i)

 // Nepali message for >10 digits
 assert.match(getPhoneError('98066585897','ne',true)||'',/१० अङ्क/)
})

test('client password rule enforces 8+ characters with letters and numbers',()=>{
 assert.equal(checkPasswordStrength('rupa2083').valid,true)
 assert.equal(checkPasswordStrength('rupa208').valid,false)
 assert.equal(checkPasswordStrength('rupakask').valid,false)
 assert.equal(checkPasswordStrength('12345678').valid,false)
 assert.equal(validateRegistrationValues(baseRegistration).ok,true)

 const shortPass=validateRegistrationValues({...baseRegistration,password:'rupa208',confirmPassword:'rupa208'})
 assert.equal(shortPass.ok,false)
 assert.match(shortPass.errors.password||'',/8 characters/)
})

test('server login-core enforces single 10-digit phone, 8+ password, and duplicate phone blocking',async()=>{
 assert.equal(normalizePhone10('9806652528'),'9806652528')
 assert.equal(normalizePhone10('९८०६६५२५२८'),'9806652528')
 assert.equal(normalizePhone10('98066585897'),'')
 assert.equal(normalizePhone10('+9779806652528'),'')
 assert.equal(extractLegacyPhone10('+977 9812-345678'),'9812345678')
 assert.equal(extractLegacyPhone10('9812345678, 9812345679'),'')

 assert.equal(isValidRegistrationPassword('rupa2083'),true)
 assert.equal(isValidRegistrationPassword('rupa208'),false)
 assert.equal(isValidRegistrationPassword('rupakask'),false)
 assert.equal(isValidRegistrationPassword('12345678'),false)

 let signedUpMeta=null
 const auth={
  async signUp({options}){signedUpMeta=options.data;return {data:{user:{id:'u1'}}}},
  async signOut(){return {}}
 }
 const makeRpc=phoneTaken=>async name=>{
  if(name==='login_address')return null
  if(name==='phone_is_registered')return phoneTaken
  return null
 }
 const payload={
  action:'register',
  name:'Gaurab Poudel',
  identifier:'salakchor@gmail.com',
  phone:'9806652528',
  ward:1,
  tole:'Simpani',
  requestedRole:'farmer',
  password:'rupa2083',
  confirmPassword:'rupa2083'
 }

 // Invalid phone variants
 for(const badPhone of [undefined,'','980665252','98066585897','9806652528, 9806652529','+9779806652528']){
  const res=await login({...payload,phone:badPhone},false,undefined,auth,makeRpc(false))
  assert.equal(res.error,'invalid_phone',`Expected invalid_phone for ${String(badPhone)}`)
 }

 // Weak password variants
 for(const badPass of ['rupa208','rupakask','12345678']){
  const res=await login({...payload,password:badPass,confirmPassword:badPass},false,undefined,auth,makeRpc(false))
  assert.equal(res.error,'weak_password',`Expected weak_password for ${badPass}`)
 }

 // Duplicate phone blocked by RPC
 const dupRes=await login(payload,false,undefined,auth,makeRpc(true))
 assert.equal(dupRes.error,'duplicate_phone')

 // Fallback duplicate check used when phone_is_registered RPC is missing (PGRST202)
 const missingRpc=async name=>{
  if(name==='login_address')return null
  if(name==='phone_is_registered'){
   const err=new Error('Could not find the function public.phone_is_registered')
   err.code='PGRST202'
   throw err
  }
  return null
 }
 const fallbackDup=await login(payload,false,undefined,auth,missingRpc,{fallbackPhoneCheck:async()=>true})
 assert.equal(fallbackDup.error,'duplicate_phone')

 // Valid registration succeeds with canonical 10-digit phone and 8-char password
 const accounts={async createUser(args){
  assert.equal(args.email_confirm,true)
  assert.equal(args.user_metadata.role,undefined)
  signedUpMeta=args.user_metadata
  return {data:{user:{id:'u1'}}}
 }}
 const okRes=await login({...payload,phone:'९८०६६५२५२८'},false,undefined,auth,makeRpc(false),{accounts})
 assert.deepEqual(okRes,{registered:true,pendingApproval:true})
 assert.equal(signedUpMeta.phone,'9806652528')
})

test('error classifiers produce actionable diagnostic codes',()=>{
 assert.equal(classifyServerError({code:'PGRST202',message:'Could not find the function'}),'missing_migration')
 assert.equal(classifyServerError({code:'42883',message:'function does not exist'}),'missing_migration')
 assert.equal(classifyServerError({status:401,message:'Invalid API key'}),'invalid_key')
 assert.equal(classifyServerError({code:'42501',message:'permission denied'}),'invalid_key')
 assert.equal(classifyServerError({message:'socket hang up'}),'service_error')

 assert.equal(classifySignUpError({message:'duplicate_phone'}),'duplicate_phone')
 assert.equal(classifySignUpError({code:'user_already_exists',message:'User already registered'}),'duplicate_email')
 assert.equal(classifySignUpError({code:'weak_password',message:'Password should be at least 8 characters'}),'weak_password')
 assert.equal(classifySignUpError({status:429,code:'over_email_send_rate_limit'}),'cooldown')
 assert.equal(classifySignUpError({code:'signup_disabled',message:'Signups not allowed'}),'signup_disabled')
 assert.equal(classifySignUpError({message:'Error sending confirmation email via SMTP'}),'delivery')
})

test('farmer username registration works without @gmail.com, blocks repeats, and suggests numbered usernames',async()=>{
 assert.equal(isValidUsername('ram_gurung'),true)
 assert.equal(isValidUsername('sita.2083'),true)
 assert.equal(isValidUsername('ab'),false)
 assert.equal(isValidUsername('123ram'),false)
 assert.equal(isValidUsername('ram gurung'),false)
 assert.equal(usernameToAuthEmail('Ram_W1'),'ram_w1@id.rupa.app')

 // Client validation allows Farmer with username (no @gmail.com required), while Technician still requires valid email
 assert.equal(validateRegistrationValues({...baseRegistration,email:'ram_gurung',role:'farmer'}).ok,true)
 assert.equal(validateRegistrationValues({...baseRegistration,email:'ram_gurung',role:'technician',licenseNumber:'L-1'}).ok,false)

 // Numbered suggestions skip already-taken variants
 const suggestions=suggestAvailableUsernames('ram',['ram','ram1','ram2@id.rupa.app'],3)
 assert.equal(suggestions.length,3)
 assert.deepEqual(suggestions,['ram3','ram4','ram5'])

 // Server registration & login with username (no @gmail.com) + duplicate username recommendations + duplicate email block
 const createdEmails=new Map()
 const makeRpc=()=>async name=>name==='phone_is_registered'?false:null
 const auth={
  async signUp(){return {data:{user:{id:'u1'}}}},
  async signInWithPassword({email,password}){
   if(password==='rupa2083'&&createdEmails.has(email)){
    const tok='h.'+Buffer.from(JSON.stringify({session_id:'11111111-1111-1111-1111-111111111111'})).toString('base64url')+'.s'
    return {data:{user:{id:'u1',email},session:{access_token:tok,refresh_token:'r1'}}}
   }
   return {error:{status:400}}
  },
  async signOut(){return {}}
 }
 const accounts={
  async createUser({email,user_metadata}){
   if(createdEmails.has(email))return {error:{code:'user_already_exists',message:'User already registered'}}
   createdEmails.set(email,user_metadata)
   return {data:{user:{id:'u-'+createdEmails.size,email}}}
  }
 }
 const isIdentifierTaken=async(authEmail,uname)=>{
  if(createdEmails.has(authEmail)||(uname&&createdEmails.has(usernameToAuthEmail(uname)))){
   return new Set(createdEmails.keys())
  }
  return null
 }

 // 1. Register farmer with plain username "ram"
 const first=await login({
  action:'register',name:'Ram Gurung',identifier:'ram',phone:'9806652528',ward:1,tole:'Khume',
  requestedRole:'farmer',password:'rupa2083',confirmPassword:'rupa2083'
 },false,undefined,auth,makeRpc(),{accounts,isIdentifierTaken})
 assert.deepEqual(first,{registered:true,pendingApproval:true,username:'ram'})
 assert.ok(createdEmails.has('ram@id.rupa.app'))

 // 2. Repeating username "Ram" is blocked and returns numbered suggestions
 const repeatUsername=await login({
  action:'register',name:'Ram Two',identifier:'Ram',phone:'9806652529',ward:2,tole:'Thumki',
  requestedRole:'farmer',password:'rupa2083',confirmPassword:'rupa2083'
 },false,undefined,auth,makeRpc(),{accounts,isIdentifierTaken})
 assert.equal(repeatUsername.error,'duplicate_username')
 assert.deepEqual(repeatUsername.suggestions,['ram1','ram2','ram3'])

 // 3. Registering with recommended "ram1" succeeds
 const withSuggested=await login({
  action:'register',name:'Ram Two',identifier:repeatUsername.suggestions[0],phone:'9806652529',ward:2,tole:'Thumki',
  requestedRole:'farmer',password:'rupa2083',confirmPassword:'rupa2083'
 },false,undefined,auth,makeRpc(),{accounts,isIdentifierTaken})
 assert.deepEqual(withSuggested,{registered:true,pendingApproval:true,username:'ram1'})

 // 4. Login with plain username "ram" resolves to ram@id.rupa.app and signs in
 const loggedIn=await login({action:'login',identifier:'ram',password:'rupa2083'},false,undefined,auth,async name=>name==='login_step'?{role:'farmer'}:null,{accounts})
 assert.ok(loggedIn.session)

 // 5. Duplicate email is strictly blocked
 await login({
  action:'register',name:'Maya',identifier:'maya@gmail.com',phone:'9806652530',ward:3,tole:'Deurali',
  requestedRole:'farmer',password:'rupa2083',confirmPassword:'rupa2083'
 },false,undefined,auth,makeRpc(),{accounts,isIdentifierTaken})
 const dupEmail=await login({
  action:'register',name:'Maya Two',identifier:'MAYA@gmail.com',phone:'9806652531',ward:3,tole:'Deurali',
  requestedRole:'farmer',password:'rupa2083',confirmPassword:'rupa2083'
 },false,undefined,auth,makeRpc(),{accounts,isIdentifierTaken})
 assert.equal(dupEmail.error,'duplicate_email')
})
