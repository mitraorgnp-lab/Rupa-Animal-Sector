import i18n from 'i18next'
import {initReactI18next} from 'react-i18next'
import en from './en.json'
import ne from './ne.json'
void i18n.use(initReactI18next).init({resources:{en:{translation:en},ne:{translation:ne}},lng:localStorage.getItem('language')||'ne',fallbackLng:'en',interpolation:{escapeValue:false}})
export default i18n

