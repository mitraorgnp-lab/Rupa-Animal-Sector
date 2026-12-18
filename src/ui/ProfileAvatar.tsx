import type {User} from '../data/mockData'
export function ProfileAvatar({role,size=64}:{role:User['role'];size?:number}){
 const colors=role==='admin'?['#dce9f4','#456484','#23394d']:role==='farmer'?['#f1dfaf','#a47a3e','#674b2e']:['#d2ecd9','#3a916b','#155b44']
 return <svg className="profile-avatar" width={size} height={size} viewBox="0 0 80 80" role="img" aria-label={role+' illustration'}>
  <defs><linearGradient id={'avatar-'+role} x2="1" y2="1"><stop stopColor={colors[0]}/><stop offset="1" stopColor={colors[1]}/></linearGradient></defs>
  <rect width="80" height="80" rx="22" fill={'url(#avatar-'+role+')'}/>
  <circle cx="63" cy="15" r="12" fill="#fff" opacity=".18"/>
  <path d="M8 80c2-20 15-29 32-29s30 9 32 29" fill={colors[2]}/>
  <path d="m29 53 11 12 11-12-5-4H34z" fill="#f6e1bd"/>
  <rect x="34" y="43" width="12" height="13" rx="4" fill="#c89165"/>
  <ellipse cx="40" cy="33" rx="15" ry="19" fill="#e7b78c"/>
  <path d="M25 32c-4-16 3-23 15-23 13 0 20 8 15 23l-4-9c-8 2-15 0-19-4z" fill={colors[2]}/>
  {role==='farmer'&&<path d="M17 24q23-10 46 0l-3 5H20zM27 21l5-10h16l6 10" fill="#b98e47"/>}
  {role==='technician'&&<path d="M51 63h10v11H51z" fill="#d9f0dc"/>}
 </svg>
}
