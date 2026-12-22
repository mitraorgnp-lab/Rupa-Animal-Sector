export type RegistrationRole='farmer'|'technician'

export interface LoginFormValues {
 identifier:string
 password:string
}

export interface RegistrationFormValues {
 fullName:string
 email:string
 phone:string
 ward:string
 tole:string
 role:RegistrationRole
 password:string
 confirmPassword:string
 licenseNumber:string
}

export type LoginFieldErrors=Partial<Record<keyof LoginFormValues,string>>
export type RegistrationFieldErrors=Partial<Record<keyof RegistrationFormValues,string>>

export const PASSWORD_MIN_LENGTH=8

const EMAIL_PATTERN=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PHONE_PATTERN=/^[0-9]{10}$/
const LICENSE_PATTERN=/^[A-Za-z0-9][A-Za-z0-9 ./_-]{1,79}$/
const NEPALI_DIGIT_MAP:Record<string,string>={'०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9'}

export function toAsciiDigits(raw:string):string {
 return raw.replace(/[०-९]/g,ch=>NEPALI_DIGIT_MAP[ch]??ch)
}

export function normalizePhone(raw:string):string {
 return toAsciiDigits(raw).trim()
}

export function normalizeLicense(raw:string):string {
 return toAsciiDigits(raw).trim().replace(/\s+/g,'-')
}

export function getPhoneError(raw:string,lang:'en'|'ne'='en',liveOnly=false):string|undefined {
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const normalized=normalizePhone(raw)
 if(!normalized){
  return liveOnly?undefined:tr('Phone number is required.','मोबाइल वा फोन नम्बर आवश्यक छ।')
 }
 if(/[,;/|&\n]/.test(normalized)||/\d\s+\d/.test(normalized)){
  return tr(
   'Enter only one 10-digit phone number (no second number, commas, or spaces).',
   'एउटा मात्र १० अङ्कको फोन नम्बर लेख्नुहोस् (दोस्रो नम्बर, कमा वा खाली ठाउँ नराख्नुहोस्)।'
  )
 }
 if(normalized.startsWith('+')){
  return tr(
   'Enter exactly 10 digits without +country code (e.g. 98XXXXXXXX).',
   '+देश कोड बिना ठीक १० अङ्कको नम्बर लेख्नुहोस् (जस्तै ९८XXXXXXXX)।'
  )
 }
 if(/[^0-9]/.test(normalized)){
  return tr(
   'Enter digits 0–9 only for a single 10-digit phone number.',
   'एउटा १० अङ्कको फोन नम्बरका लागि ०–९ अङ्क मात्र लेख्नुहोस्।'
  )
 }
 if(normalized.length>10){
  return tr(
   `Phone number must be exactly 10 digits (${normalized.length} entered — remove ${normalized.length-10}).`,
   `फोन नम्बर ठीक १० अङ्कको हुनुपर्छ (${normalized.length} अङ्क भयो — ${normalized.length-10} अङ्क हटाउनुहोस्)।`
  )
 }
 if(normalized.length<10){
  return liveOnly
   ?undefined
   :tr(
     `Phone number must be exactly 10 digits (${normalized.length} entered — ${10-normalized.length} more needed).`,
     `फोन नम्बर ठीक १० अङ्कको हुनुपर्छ (${normalized.length} अङ्क भयो — अझै ${10-normalized.length} अङ्क आवश्यक)।`
    )
 }
 return undefined
}

export function isValidEmail(value:string):boolean {
 const trimmed=value.trim()
 return trimmed.length>0&&trimmed.length<=254&&EMAIL_PATTERN.test(trimmed)
}

export function isValidPhone(value:string):boolean {
 return PHONE_PATTERN.test(normalizePhone(value))
}

export function isValidLicenseNumber(value:string):boolean {
 const trimmed=value.trim()
 return LICENSE_PATTERN.test(trimmed)
}

export function checkPasswordStrength(password:string):{
 minLength:boolean
 maxBytes:boolean
 hasLetter:boolean
 hasNumber:boolean
 valid:boolean
} {
 const minLength=password.length>=PASSWORD_MIN_LENGTH
 const maxBytes=new TextEncoder().encode(password).length<=72
 const hasLetter=/[A-Za-z]/.test(password)
 const hasNumber=/[0-9]/.test(password)
 return {minLength,maxBytes,hasLetter,hasNumber,valid:minLength&&maxBytes&&hasLetter&&hasNumber}
}

export function validateLoginValues(values:LoginFormValues,lang:'en'|'ne'='en'):{
 ok:boolean
 errors:LoginFieldErrors
} {
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const errors:LoginFieldErrors={}
 const id=values.identifier.trim()

 if(!id){
  errors.identifier=tr('Email or username is required.','इमेल वा प्रयोगकर्ता आईडी आवश्यक छ।')
 }else if(id.length>254){
  errors.identifier=tr('Identifier must be 254 characters or fewer.','इमेल वा आईडी २५४ अक्षरभन्दा कम हुनुपर्छ।')
 }else if(id.includes('@')&&!isValidEmail(id)){
  errors.identifier=tr('Enter a valid email address.','मान्य इमेल ठेगाना लेख्नुहोस्।')
 }else if(!id.includes('@')&&id.length<2){
  errors.identifier=tr('Enter a valid username or registered ID.','मान्य प्रयोगकर्ता नाम वा दर्ता आईडी लेख्नुहोस्।')
 }

 if(!values.password){
  errors.password=tr('Password is required.','पासवर्ड आवश्यक छ।')
 }else if(values.password.length>1024){
  errors.password=tr('Password is too long.','पासवर्ड धेरै लामो छ।')
 }

 return {ok:Object.keys(errors).length===0,errors}
}

export function validateRegistrationValues(values:RegistrationFormValues,lang:'en'|'ne'='en'):{
 ok:boolean
 errors:RegistrationFieldErrors
} {
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const errors:RegistrationFieldErrors={}

 const name=values.fullName.trim()
 if(!name){
  errors.fullName=tr('Full name is required.','पूरा नाम आवश्यक छ।')
 }else if(name.length<2||name.length>100){
  errors.fullName=tr('Full name must be between 2 and 100 characters.','पूरा नाम २ देखि १०० अक्षरको बीचमा हुनुपर्छ।')
 }

 const email=values.email.trim()
 if(!email){
  errors.email=tr('Email address is required.','इमेल ठेगाना आवश्यक छ।')
 }else if(!isValidEmail(email)){
  errors.email=tr('Enter a valid email address (e.g. name@example.com).','मान्य इमेल ठेगाना लेख्नुहोस् (जस्तै name@example.com)।')
 }

 const phoneError=getPhoneError(values.phone,lang,false)
 if(phoneError){
  errors.phone=phoneError
 }

 if(values.role==='farmer'){
  const wardNum=Number(values.ward)
  if(!values.ward||!Number.isInteger(wardNum)||wardNum<1||wardNum>7){
   errors.ward=tr('Select a valid ward number (1–7).','वडा नम्बर (१–७) छान्नुहोस्।')
  }
 }

 const tole=values.tole.trim()
 if(!tole){
  errors.tole=tr('Tole / address is required.','टोल / ठेगाना आवश्यक छ।')
 }else if(tole.length>120){
  errors.tole=tr('Tole / address must be 120 characters or fewer.','टोल / ठेगाना १२० अक्षरभन्दा कम हुनुपर्छ।')
 }

 if(values.role!=='farmer'&&values.role!=='technician'){
  errors.role=tr('Select a valid role.','मान्य भूमिका छान्नुहोस्।')
 }

 const strength=checkPasswordStrength(values.password)
 if(!values.password){
  errors.password=tr('Password is required.','पासवर्ड आवश्यक छ।')
 }else if(!strength.minLength){
  errors.password=tr('Password must be at least 8 characters long.','पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ।')
 }else if(!strength.maxBytes){
  errors.password=tr('Password must not exceed 72 bytes.','पासवर्ड ७२ बाइटभन्दा बढी हुनुहुँदैन।')
 }else if(!strength.hasLetter||!strength.hasNumber){
  errors.password=tr('Password must include both letters and numbers.','पासवर्डमा अक्षर र अङ्क दुवै हुनुपर्छ।')
 }

 if(!values.confirmPassword){
  errors.confirmPassword=tr('Please confirm your password.','कृपया पासवर्ड पुनः लेखेर पुष्टि गर्नुहोस्।')
 }else if(values.confirmPassword!==values.password){
  errors.confirmPassword=tr('Confirm password does not match password.','पासवर्ड र पुष्टि पासवर्ड मिलेन।')
 }

 if(values.role==='technician'){
  const license=normalizeLicense(values.licenseNumber)
  if(!license){
   errors.licenseNumber=tr('License number is required for technicians.','प्राविधिकको लागि इजाजतपत्र (लाइसेन्स) नम्बर अनिवार्य छ।')
  }else if(!LICENSE_PATTERN.test(license)){
   errors.licenseNumber=tr('Enter a valid license number (2–80 characters, letters/numbers).','मान्य लाइसेन्स नम्बर लेख्नुहोस् (२–८० अक्षर/अङ्क)।')
  }
 }

 return {ok:Object.keys(errors).length===0,errors}
}
