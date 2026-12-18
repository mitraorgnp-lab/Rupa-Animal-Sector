export type RecordReviewKind='technician_license'|'farmer_record'
export type RecordReviewResult='verified'|'needs_correction'
export interface RecordReview {kind:RecordReviewKind;recordId:string;reviewerId:string;result:RecordReviewResult;note:string;reviewedAt:string;recordSnapshot:string}

// Keep a history of administrative reviews of registry details.
export function latestRecordReview(reviews:RecordReview[],kind:RecordReviewKind,id:string){
 return reviews.filter(r=>r.kind===kind&&r.recordId===id).slice().sort((a,b)=>b.reviewedAt.localeCompare(a.reviewedAt))[0]
}
