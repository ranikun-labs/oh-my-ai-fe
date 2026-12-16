import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * shadcn/ui Textarea (new-york) 소스. 제품 토큰을 소비하고 의존성은 없다.
 * 세로 크기 조절만 허용해 좁은 화면에서 가로 넘침이 생기지 않게 한다.
 */
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'border-input bg-background placeholder:text-muted-foreground w-full min-w-0 rounded-md border px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50 resize-y',
        'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
        'aria-invalid:border-destructive aria-invalid:ring-destructive/20',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
