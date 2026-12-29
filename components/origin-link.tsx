"use client";
import { useEffect, useState, type ComponentProps } from "react";
import Link from "next/link";
import { withOrigin } from "@/lib/domain/origin";

/** Link that passes on ?von=… of the open page, so a channel is still known when somebody looks around before signing up. */
export function OriginLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => { setFrom(new URLSearchParams(window.location.search).get("von")); }, []);
  return <Link href={withOrigin(href, from)} {...rest} />;
}
