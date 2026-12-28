import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * صندوق كلّ جدولٍ قد يعرُض عن الشاشة: يُمرَّر باللمس وبالمفاتيح، وله اسمٌ يقرؤه قارئ الشاشة.
 * كلّ `<table>` فيه مباشرةً (table-scroll.test.ts).
 */
export function TableScroll({
  label,
  className,
  ...rest
}: Omit<ComponentProps<"div">, "aria-label"> & { label: string }) {
  return (
    <div
      {...rest}
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        "focus-visible:outline-ring relative overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid",
        className,
      )}
    />
  );
}
