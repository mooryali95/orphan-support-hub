/** نسبة الموثّق من الملفّات، بلا مركز الثقة كلّه (ميزانية الصفحات). */
export function shareOf(verified: number, files: number): number | null {
  if (files <= 0) return null;
  // أرضيّة لا تقريب: 3799 من 3800 تُقرأ 99٪ لا «كلّها».
  return Math.floor((verified / files) * 100);
}
