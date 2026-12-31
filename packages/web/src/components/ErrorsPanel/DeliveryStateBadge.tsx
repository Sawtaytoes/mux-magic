import { CheckCircle2, Clock, XCircle } from "lucide-react"
import type { ReactNode } from "react"
import type { WebhookDeliveryState } from "./errorAtoms"

interface DeliveryStateBadgeProps {
  state: WebhookDeliveryState
}

const stateClassMap: Record<WebhookDeliveryState, string> =
  {
    pending:
      "bg-intent-neutral-surface text-intent-neutral-content",
    delivered:
      "bg-intent-success-surface text-intent-success-content",
    exhausted:
      "bg-intent-danger-surface text-intent-danger-content",
  }

const stateIconMap: Record<
  WebhookDeliveryState,
  ReactNode
> = {
  pending: (
    <Clock aria-hidden="true" className="size-3 shrink-0" />
  ),
  delivered: (
    <CheckCircle2
      aria-hidden="true"
      className="size-3 shrink-0"
    />
  ),
  exhausted: (
    <XCircle
      aria-hidden="true"
      className="size-3 shrink-0"
    />
  ),
}

export const DeliveryStateBadge = ({
  state,
}: DeliveryStateBadgeProps) => (
  <span
    className={`delivery-state-badge delivery-state-badge--${state} inline-flex items-center gap-1 shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${stateClassMap[state]}`}
  >
    {stateIconMap[state]}
    {state}
  </span>
)
