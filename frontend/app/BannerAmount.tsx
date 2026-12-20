import type { CSSProperties } from "react";

// Size the formatted value, including separators, sign and currency, within its column.
export function BannerAmount({ children }: { children: string }) {
  return (
    <em style={{ "--characters": children.length } as CSSProperties}>
      {children}
    </em>
  );
}
