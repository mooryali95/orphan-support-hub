/** «لـ» مع اسم المكان: «للسودان»، «لسريلانكا»، و«لـKandy» لما كُتب بغير العربية. */
export function forPlaceAr(place: string): string {
  if (place.startsWith("ال")) {
    const rest = place.slice(1);
    return rest.startsWith("لل") ? rest : `ل${rest}`;
  }
  return /^[\u0600-\u06FF]/.test(place) ? `ل${place}` : `لـ${place}`;
}
