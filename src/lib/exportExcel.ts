import * as XLSX from 'xlsx'
import type {Service} from '../types'
export function exportExcel(records:Service[]){const sheet=XLSX.utils.json_to_sheet(records.map(r=>({Technician:r.technician_id,Date:r.service_date,Species:r.species,Rate:r.applied_rate,Status:r.status,Amount:r.status==='approved'?r.applied_rate:0})));const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,sheet,'Payments');XLSX.writeFile(book,'rupa-payments.xlsx')}

