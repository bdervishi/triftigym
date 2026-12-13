type Metadata = Record<string, string> | null | undefined;
type StripeObject = { metadata?: Metadata; subscription_details?: { metadata?: Metadata }; parent?: { subscription_details?: { metadata?: Metadata } } };

/**
 * Camera package billing (checkout sessions, subscriptions, invoices) carries metadata.kind = 'camera_package', on
 * invoices under (parent.)subscription_details. The Stripe webhook sends those events to apply_camera_billing_event,
 * so they never reach the member subscription logic. Both functions share stripe_events, so retries stay idempotent.
 */
export function isCameraPackageEvent(object: unknown) {
  const item = (object ?? {}) as StripeObject;
  return [item.metadata, item.subscription_details?.metadata, item.parent?.subscription_details?.metadata].some(meta => meta?.kind === "camera_package");
}
