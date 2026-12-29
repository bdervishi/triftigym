import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";

/** Apart from the form fields, so that a page with only a message does not load the sign-in code. */
export function Alert({ children }: { children: ReactNode }) {
  return <div className="au-alert" role="alert"><TriangleAlert size={19} aria-hidden="true" /><div>{children}</div></div>;
}
