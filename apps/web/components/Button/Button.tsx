// MAX-DESIGN.md §9.1 — Button. primary | quiet | destructive.
// loading state YOK — spinner yasak (D9); buton devre dışı kalır ve
// yanında mono durum metni gösterilir (çağıran taraf sorumlu).
import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";
import "./Button.css";

export type ButtonVariant = "primary" | "quiet" | "destructive";

interface CommonProps {
  variant?: ButtonVariant;
  children: ReactNode;
}

type ButtonAsButton = CommonProps &
  ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type ButtonAsLink = CommonProps & { href: string; disabled?: boolean };

export function Button(props: ButtonAsButton | ButtonAsLink) {
  const { variant = "primary", children, ...rest } = props;
  const className = `btn btn--${variant}`;

  if ("href" in rest && rest.href) {
    const { href } = rest as ButtonAsLink;
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={className} {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}>
      {children}
    </button>
  );
}
