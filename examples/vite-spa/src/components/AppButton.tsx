import type { ButtonHTMLAttributes } from "react";

export function AppButton({ style, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      data-compiled-component="AppButton"
      style={{
        transition: "opacity 120ms ease, transform 80ms ease",
        ...style,
      }}
    />
  );
}
