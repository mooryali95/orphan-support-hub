-- عناوين البرامج والورش ظاهرةٌ للزوّار في الرئيسية وصفحات الأطفال: لا شرطة نثرية فيها.
-- «بناء الأهلية — المستوى التأسيسي» تصير «بناء الأهلية · المستوى التأسيسي»، وكذا الورش.
UPDATE public.programs
   SET title = replace(title, ' — ', ' · ')
 WHERE title LIKE '% — %';

UPDATE public.program_units
   SET title = replace(title, ' — ', ': ')
 WHERE title LIKE '% — %';
