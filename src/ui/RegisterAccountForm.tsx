import {useState} from 'react'
import {UserPlus} from 'lucide-react'
import {wardLabel,type Farmer,type User} from '../data/records'
import {
 checkPasswordStrength,
 getPhoneError,
 isValidEmail,
 isValidLicenseNumber,
 isValidUsername,
 normalizePhone,
 normalizeUsername,
 suggestAvailableUsernames
} from '../lib/authValidation'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {PasswordField} from './PasswordField'
import {WardSelector} from './WardSelector'
import {id,useApp} from './store'

interface RegisterAccountFormProps {
 role:'farmer'|'technician'|'admin'
 onCreated?:(user:User,farmer?:Farmer)=>void
 title?:string
}

export function RegisterAccountForm({role,onCreated,title}:RegisterAccountFormProps){
 const {state,setState,lang,notify,shared,client,activeUserId}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [busy,setBusy]=useState(false)
 const [fullName,setFullName]=useState('')
 const [fullNameNe,setFullNameNe]=useState('')
 const [username,setUsername]=useState('')
 const [phone,setPhone]=useState('')
 const [phoneError,setPhoneError]=useState<string|undefined>(undefined)
 const [ward,setWard]=useState('1')
 const [wards,setWards]=useState<number[]>(role==='admin'?[1,2,3,4,5,6,7]:[])
 const [tole,setTole]=useState('')
 const [tags,setTags]=useState('')
 const [licenseNumber,setLicenseNumber]=useState('')
 const [password,setPassword]=useState('')
 const [confirmPassword,setConfirmPassword]=useState('')
 const [error,setError]=useState('')
 const [usernameSuggestions,setUsernameSuggestions]=useState<string[]>([])
 const [success,setSuccess]=useState('')

 const strength=checkPasswordStrength(password)

 function onPhoneChange(val:string){
  setPhone(val)
  setPhoneError(getPhoneError(val,lang,true))
  if(error)setError('')
 }

 async function handleSubmit(e:React.FormEvent){
  e.preventDefault()
  if(busy)return
  setError('')
  setUsernameSuggestions([])
  setSuccess('')

  const cleanName=fullName.trim()
  if(cleanName.length<2||cleanName.length>100){
   setError(tr('पूरा नाम कम्तीमा २ अक्षरको लेख्नुहोस्।','Enter a full name (2–100 characters).'))
   return
  }

  const rawIdentifier=normalizeUsername(username)
  const isEmailInput=rawIdentifier.includes('@')
  const allowUsername=role==='farmer'||!shared
  if(!rawIdentifier||rawIdentifier.length>254){
   setError(allowUsername
    ?tr('प्रयोगकर्ता नाम वा इमेल ठेगाना लेख्नुहोस्।','Enter a username or email address.')
    :tr('मान्य इमेल ठेगाना लेख्नुहोस् (जस्तै name@example.com)।','Enter a valid email address (e.g. name@example.com).'))
   return
  }
  if(isEmailInput&&!isValidEmail(rawIdentifier)){
   setError(tr('मान्य इमेल ठेगाना लेख्नुहोस् (जस्तै name@example.com)।','Enter a valid email address (e.g. name@example.com).'))
   return
  }
  if(!isEmailInput){
   if(!allowUsername){
    setError(tr('प्राविधिकको लागि मान्य इमेल ठेगाना लेख्नुहोस् (जस्तै name@example.com)।','Enter a valid email address for a technician (e.g. name@example.com).'))
    return
   }
   if(!isValidUsername(rawIdentifier)){
    setError(tr(
     'प्रयोगकर्ता नाम ३–३२ अक्षरको, अक्षरबाट सुरु हुने र अक्षर, अङ्क, थोप्लो, _ वा - मात्र प्रयोग भएको हुनुपर्छ।',
     'Username must be 3–32 characters, start with a letter, and use only letters, numbers, dot, _ or -.'
    ))
    return
   }
  }
  const cleanUser=rawIdentifier

  const pErr=getPhoneError(phone,lang,false)
  if(pErr){
   setPhoneError(pErr)
   setError(pErr)
   return
  }
  const cleanPhone=normalizePhone(phone)

  if(state.users.some(u=>normalizePhone(u.phone)===cleanPhone)){
   const dup=tr(
    'यो मोबाइल नम्बरबाट पहिले नै खाता दर्ता भइसकेको छ। एउटा फोन नम्बरबाट एउटा मात्र खाता दर्ता गर्न मिल्छ।',
    'This phone number is already registered to another account. One phone number can register only one account.'
   )
   setPhoneError(dup)
   setError(dup)
   return
  }

  const takenIdentifiers=state.users.flatMap(u=>[u.email,u.username].filter((v):v is string=>Boolean(v)))
  if(takenIdentifiers.some(item=>normalizeUsername(item)===cleanUser)){
   if(!isEmailInput){
    setUsernameSuggestions(suggestAvailableUsernames(cleanUser,takenIdentifiers,3))
    setError(tr('यो प्रयोगकर्ता नाम पहिले नै दर्ता छ। तलका अङ्कसहितका सुझावमध्ये एउटा छान्नुहोस्।','This username is already taken. Pick one of the numbered suggestions below.'))
   }else{
    setError(tr('यो इमेल ठेगाना पहिले नै दर्ता छ।','This email address is already registered.'))
   }
   return
  }

  if(!strength.valid){
   setError(tr('पासवर्ड अक्षर र अङ्कसहित कम्तीमा ८ अक्षरको हुनुपर्छ।','Password must be at least 8 characters with both letters and numbers.'))
   return
  }
  if(confirmPassword!==password){
   setError(tr('पासवर्ड र पुष्टि पासवर्ड मिलेन।','Confirm password does not match password.'))
   return
  }

  let assignedWards:number[]=[1,2,3,4,5,6,7]
  let cleanTole=''
  let cleanLicense=''

  if(role==='farmer'){
   const wardNum=Number(ward)
   if(!Number.isInteger(wardNum)||wardNum<1||wardNum>7){
    setError(tr('मान्य वडा नम्बर (१–७) छान्नुहोस्।','Select a valid ward (1–7).'))
    return
   }
   cleanTole=tole.trim()
   if(!cleanTole){
    setError(tr('टोल / ठेगाना आवश्यक छ।','Tole / address is required.'))
    return
   }
   if(state.farmers.some(f=>normalizePhone(f.phone)===cleanPhone)){
    const dup=tr('यो मोबाइल नम्बर अर्को किसानको नाममा दर्ता छ।','This phone number is already registered to another farmer.')
    setPhoneError(dup)
    setError(dup)
    return
   }
   assignedWards=[wardNum]
  }else if(role==='technician'){
   cleanLicense=licenseNumber.trim()
   if(!cleanLicense||!isValidLicenseNumber(cleanLicense)){
    setError(tr('मान्य लाइसेन्स नम्बर लेख्नुहोस् (कम्तीमा २ अक्षर/अङ्क)।','Enter a valid inseminator license number (2–80 characters, letters/numbers).'))
    return
   }
   if(state.users.some(u=>u.licenseNumber?.toLowerCase()===cleanLicense.toLowerCase())){
    setError(tr('यो लाइसेन्स नम्बर पहिले नै दर्ता छ।','This license number is already registered.'))
    return
   }
   if(!wards.length){
    setError(tr('सबै वडा वा कम्तीमा १ वटा वडा तोक्नुहोस्।','Assign All wards or at least one ward (1–7).'))
    return
   }
   assignedWards=wards
  }

  if(shared&&role!=='admin'){
   setBusy(true)
   try{
    const callerUser=state.users.find(u=>u.id===activeUserId)
    const isAdminCaller=callerUser?.role==='admin'
    const animalTagList=role==='farmer'
     ?[...new Set(tags.split(',').map(s=>s.trim()).filter(Boolean))]
     :[]
    const sessionToken=client?(await client.auth.getSession()).data.session?.access_token:''
    const endpointUrl=isAdminCaller?'/api/admin':'/api/auth'
    const headers:Record<string,string>={'Content-Type':'application/json','X-Rupa-Login':'1'}
    if(sessionToken)headers.Authorization='Bearer '+sessionToken

    let response=await fetch(endpointUrl,{
     method:'POST',
     headers,
     body:JSON.stringify({
      action:'admin_register',
      role,
      name:cleanName,
      nameNe:fullNameNe.trim()||undefined,
      identifier:cleanUser,
      phone:cleanPhone,
      ward:role==='farmer'?assignedWards[0]:undefined,
      wards:role==='technician'?assignedWards:undefined,
      tole:cleanTole||undefined,
      animals:animalTagList,
      password,
      confirmPassword,
      licenseNumber:role==='technician'?cleanLicense:undefined
     })
    })
    let result=await response.json()

    // Graceful fallback if the hosted rupa-login Edge Function hasn't been redeployed with admin_register yet:
    // Farmers created via public register already have email_confirm=true on the hosted backend.
    const edgeOutdated=result.error==='expired'||result.error==='credentials'
    if(edgeOutdated&&role==='farmer'){
     response=await fetch('/api/auth',{
      method:'POST',
      headers:{'Content-Type':'application/json','X-Rupa-Login':'1'},
      body:JSON.stringify({
       action:'register',
       name:cleanName,
       identifier:cleanUser,
       phone:cleanPhone,
       ward:assignedWards[0],
       tole:cleanTole||undefined,
       requestedRole:'farmer',
       password,
       confirmPassword
      })
     })
     result=await response.json()
    }

    if(result.error){
     const errMap:Record<string,string>={
      duplicate_phone:tr('यो मोबाइल नम्बरबाट पहिले नै खाता दर्ता भइसकेको छ।','This phone number is already registered to another account.'),
      invalid_phone:tr('फोन नम्बर ठीक १० अङ्कको हुनुपर्छ।','Phone number must be exactly 10 digits.'),
      duplicate_email:tr('यो इमेल ठेगाना पहिले नै दर्ता छ।','This email address is already registered.'),
      duplicate_username:tr('यो प्रयोगकर्ता नाम पहिले नै लिइसकिएको छ। तलका अङ्कसहितका सुझावमध्ये एउटा छान्नुहोस्।','This username is already taken. Choose one of the numbered suggestions below.'),
      duplicate_license:tr('यो लाइसेन्स नम्बर पहिले नै अर्को प्राविधिकको नाममा दर्ता छ।','This license number is already registered to another technician.'),
      invalid_license:tr('मान्य लाइसेन्स नम्बर लेख्नुहोस् (अक्षर/अङ्क)।','Enter a valid license number (letters and numbers).'),
      weak_password:tr('पासवर्ड अक्षर र अङ्कसहित कम्तीमा ८ अक्षरको हुनुपर्छ।','Password must be at least 8 characters with letters and numbers.'),
      denied:tr('प्रशासक सत्र प्रमाणित भएन। कृपया पुनः लगइन गर्नुहोस्।','Staff session could not be verified. Please sign in again.'),
      expired:tr('तुरुन्त प्राविधिक दर्ताका लागि Supabase को rupa-login Edge Function पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable instant technician creation without email confirmation.'),
      credentials:tr('तुरुन्त प्राविधिक दर्ताका लागि Supabase को rupa-login Edge Function पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable instant technician creation without email confirmation.')
     }
     const msg=errMap[result.error]||tr('दर्ता पूरा हुन सकेन। विवरण र सर्भर सेटअप जाँच्नुहोस्।','Could not complete registration. Check details and backend setup.')
     if(result.error==='duplicate_phone'||result.error==='invalid_phone')setPhoneError(msg)
     if(result.error==='duplicate_username'&&Array.isArray(result.suggestions)){
      setUsernameSuggestions(result.suggestions.filter((s:unknown):s is string=>typeof s==='string'))
     }
     setError(msg)
     return
    }
    const okMsg=role==='farmer'
     ?tr(`किसान खाता तुरुन्त दर्ता र सक्रिय भयो (${cleanUser} · वडा ${assignedWards[0]})। कुनै इमेल पुष्टि आवश्यक छैन — सिधै पासवर्डले लगइन गर्न मिल्छ।`,`Farmer account registered & active immediately (${cleanUser} · Ward ${assignedWards[0]}). No email confirmation required — ready to log in with password.`)
     :tr(`प्राविधिक खाता तुरुन्त दर्ता र सक्रिय भयो (${cleanUser} · वडा ${assignedWards.length===7?'सबै १–७':assignedWards.join(', ')})। कुनै इमेल पुष्टि आवश्यक छैन।`,`Technician registered & activated immediately (${cleanUser} · ${assignedWards.length===7?'All wards 1–7':'Ward '+assignedWards.join(', ')}). No email confirmation required.`)
    setSuccess(okMsg)
    notify(okMsg)
    await shared.refresh()
    setFullName('');setFullNameNe('');setUsername('');setPhone('');setPhoneError(undefined)
    setTole('');setTags('');setLicenseNumber('');setPassword('');setConfirmPassword('')
    if(role==='technician')setWards([])
    return
   }catch{
    setError(tr('दर्ता सर्भरसँग जोडिन सकिएन।','Could not reach the registration service.'))
    return
   }finally{
    setBusy(false)
   }
  }

  const userId=id()
  const farmerId=role==='farmer'?id():undefined
  const animalTags=role==='farmer'
   ?[...new Set(tags.split(',').map(s=>s.trim()).filter(Boolean))]
   :[]

  const newUser:User={
   id:userId,
   name:cleanName,
   nameNe:fullNameNe.trim()||cleanName,
   phone:cleanPhone,
   email:cleanUser,
   role,
   wards:assignedWards,
   active:true,
   ...(farmerId?{farmerId}:{}),
   ...(role==='technician'?{licenseNumber:cleanLicense}:{})
  }

  const newFarmer:Farmer|undefined=farmerId?{
   id:farmerId,
   name:cleanName,
   nameNe:fullNameNe.trim()||cleanName,
   phone:cleanPhone,
   ward:assignedWards[0],
   tole:cleanTole,
   animals:animalTags
  }:undefined

  setState(prev=>({
   ...prev,
   users:[...prev.users,newUser],
   farmers:newFarmer?[newFarmer,...prev.farmers]:prev.farmers
  }))
  broadcastWorkspaceUpdate('state')

  const createdMsg=role==='farmer'
   ?tr(`किसान खाता दर्ता भयो (${cleanUser} · वडा ${assignedWards[0]})।`,`Farmer account registered (${cleanUser} · Ward ${assignedWards[0]}).`)
   :role==='technician'
   ?tr(`प्राविधिक खाता दर्ता र स्वीकृत भयो (${cleanUser})।`,`Technician account registered & activated (${cleanUser}).`)
   :tr(`प्रशासक खाता दर्ता भयो (${cleanUser})।`,`Admin account registered (${cleanUser}).`)

  setSuccess(createdMsg)
  notify(createdMsg)
  setFullName('');setFullNameNe('');setUsername('');setPhone('');setPhoneError(undefined)
  setTole('');setTags('');setLicenseNumber('');setPassword('');setConfirmPassword('')
  if(role==='technician')setWards([])
  onCreated?.(newUser,newFarmer)
 }

 return <form className="form-grid" noValidate onSubmit={handleSubmit}>
  {title&&<h3 className="full">{title}</h3>}
  <label>
   {tr('पूरा नाम (अंग्रेजी)','Full name (English)')}
   <input required maxLength={100} value={fullName} onChange={e=>setFullName(e.target.value)} placeholder={tr('जस्तै: Ram Gurung','e.g. Ram Gurung')}/>
  </label>
  <label>
   {tr('पूरा नाम (नेपाली — ऐच्छिक)','Full name (Nepali — optional)')}
   <input maxLength={100} value={fullNameNe} onChange={e=>setFullNameNe(e.target.value)} placeholder={tr('जस्तै: राम गुरुङ','e.g. राम गुरुङ')}/>
  </label>
  <label>
   {role==='farmer'
    ?tr('प्रयोगकर्ता नाम वा इमेल (लगइन आईडी)','Username or Email (login ID)')
    :tr('इमेल ठेगाना (लगइन आईडी)','Email address (login ID)')}
   <input
    required
    maxLength={254}
    autoCapitalize="none"
    value={username}
    onChange={e=>{setUsername(e.target.value);if(usernameSuggestions.length)setUsernameSuggestions([])}}
    placeholder={role==='farmer'
     ?tr('जस्तै: ram_gurung वा ram@gmail.com','e.g. ram_gurung or ram@gmail.com')
     :tr('जस्तै: tech@example.com','e.g. tech@example.com')}
   />
   {usernameSuggestions.length>0&&<div className="username-suggestions">
    <small>{tr('उपलब्ध सुझावहरू (छान्न थिच्नुहोस्):','Available suggestions (tap to use):')}</small>
    <div className="chips">
     {usernameSuggestions.map(s=><button
      type="button"
      key={s}
      className="chip"
      onClick={()=>{setUsername(s);setUsernameSuggestions([]);setError('')}}
     >{s}</button>)}
    </div>
   </div>}
  </label>
  <label>
   {tr('मोबाइल नम्बर (ठीक १० अङ्क)','Phone number (exact 10 digits)')}
   <input
    type="tel"
    inputMode="numeric"
    maxLength={25}
    required
    value={phone}
    onChange={e=>onPhoneChange(e.target.value)}
    onBlur={()=>setPhoneError(getPhoneError(phone,lang,false))}
    placeholder={tr('१० अङ्क (जस्तै ९८XXXXXXXX)','10 digits (e.g. 98XXXXXXXX)')}
   />
   {phoneError&&<small className="field-error" role="alert">{phoneError}</small>}
  </label>

  {role==='farmer'&&<>
   <label>
    {tr('वडा नम्बर (१–७ — जुनसुकै वडा)','Ward number (1–7 — any ward)')}
    <select required value={ward} onChange={e=>setWard(e.target.value)}>
     {[1,2,3,4,5,6,7].map(n=><option key={n} value={String(n)}>{wardLabel(n,lang)}</option>)}
    </select>
   </label>
   <label>
    {tr('टोल / ठेगाना','Tole / address')}
    <input required maxLength={120} value={tole} onChange={e=>setTole(e.target.value)} placeholder={tr('टोल वा गाउँको नाम','Tole or village address')}/>
   </label>
   <label className="full">
    {tr('पशु ट्याग नम्बरहरू (ऐच्छिक, कमाले छुट्याउनुहोस्)','Animal tags (optional, comma-separated)')}
    <input value={tags} onChange={e=>setTags(e.target.value)} placeholder="C-01, B-01"/>
   </label>
  </>}

  {role==='technician'&&<>
   <label className="full">
    {tr('इजाजतपत्र (लाइसेन्स) नम्बर','Inseminator license number')}
    <input required maxLength={80} value={licenseNumber} onChange={e=>setLicenseNumber(e.target.value)} placeholder={tr('जस्तै: LIC-RUPA-05','e.g. LIC-RUPA-05')}/>
   </label>
   <div className="full">
    <WardSelector
     lang={lang}
     wards={wards}
     onChange={setWards}
     legend={tr('कार्य क्षेत्रका वडा तोक्नुहोस् (सबै वा १–७)','Assign technician wards (All or individual 1–7)')}
    />
   </div>
  </>}

  <PasswordField
   id={`reg-acc-pass-${role}`}
   name="password"
   label={tr('पासवर्ड','Password')}
   value={password}
   placeholder={tr('अक्षर र अङ्कसहित कम्तीमा ८ अक्षर','At least 8 characters with letters & numbers')}
   autoComplete="new-password"
   showLabel={tr('पासवर्ड देखाउनुहोस्','Show password')}
   hideLabel={tr('पासवर्ड लुकाउनुहोस्','Hide password')}
   hint={<span className="password-rules">
    <em className={strength.minLength?'met':''}>{tr('८+ अक्षर','8+ chars')}</em>
    <em className={strength.hasLetter&&strength.hasNumber?'met':''}>{tr('अक्षर र अङ्क','Letters & numbers')}</em>
   </span>}
   onChange={setPassword}
  />
  <PasswordField
   id={`reg-acc-confirm-${role}`}
   name="confirmPassword"
   label={tr('पासवर्ड पुष्टि गर्नुहोस्','Confirm password')}
   value={confirmPassword}
   placeholder={tr('पासवर्ड पुनः लेख्नुहोस्','Re-enter password')}
   autoComplete="new-password"
   showLabel={tr('पुष्टि पासवर्ड देखाउनुहोस्','Show confirm password')}
   hideLabel={tr('पुष्टि पासवर्ड लुकाउनुहोस्','Hide confirm password')}
   onChange={setConfirmPassword}
  />

  {error&&<p className="reason full" role="alert">{error}</p>}
  {success&&<p className="workspace-success full" role="status">{success}</p>}
  <button className="primary full" type="submit" disabled={busy}>
   <UserPlus size={18}/>{' '}
   {role==='farmer'
    ?tr('किसान खाता दर्ता गर्नुहोस्','Register farmer account')
    :role==='technician'
    ?tr('प्राविधिक खाता दर्ता गर्नुहोस्','Register technician account')
    :tr('प्रशासक खाता दर्ता गर्नुहोस्','Register admin account')}
  </button>
 </form>
}
