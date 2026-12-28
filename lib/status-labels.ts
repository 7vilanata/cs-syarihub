import type { ConversationStatus, LostReason } from "@/db/schema";

export const statusLabels: Record<ConversationStatus, string> = {
  pending: "Pending",
  actioned: "In Progress",
  postponed: "Postponed",
  pending_payment: "Pending Payment",
  converted: "Deal",
  closed: "Lost",
  not_a_lead: "Not a Lead",
};

export const lostReasonLabels: Record<LostReason, string> = {
  no_initial_response: "No Initial Response",
  no_further_response: "No Further Response",
  price_objection: "Price Objection",
  other_reasons: "Other Reasons",
};
