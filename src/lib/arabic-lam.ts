/**
 * «لـ» متّصلةً بالاسم كما تُكتب: لمصر، وللسودان، وللاذقية. تُستعمل حين يُسمّى المكان في جملةٍ
 * عربية يُبنى اسمه وقت العرض («سجّل دعمي لمصر»).
 */
export function lam(name: string): string {
  // «ال» مع لامٍ بعدها (اللاذقية): لامان تكفيان، ومع غيرها تسقط الألف وحدها.
  if (name.startsWith("الل")) return name.slice(1);
  if (name.startsWith("ال")) return `ل${name.slice(1)}`;
  return `ل${name}`;
}
