// A rollback of new nominations must continue to read approved reviews,
// honor their instructions, and finish requalifying any filled reserves.
export const R6_RESERVE_FIRST_CLOSE='2026-12-18';
export const R6_RESERVE_EXIT='r6-reserve-requalification';
export function r6ReservePolicy(){
 return {firstClose:R6_RESERVE_FIRST_CLOSE,nominations:process.env.R6_PAUSE_RESERVE_NOMINATIONS!=='1'};
}
