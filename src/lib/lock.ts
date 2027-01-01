/** 저장본의 잠금. 켠 것만 남기고, 없거나(이전 저장본) 잘못된 값은 잠그지 않은 것으로 */
export const lockField = (locked: unknown): { locked?: true } => (locked === true ? { locked } : {});
