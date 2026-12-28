import { lostReasonLabels, statusLabels } from "@/lib/status-labels";

export const conversationLabels = {
  status: statusLabels,
  lostReason: lostReasonLabels,
  priority: { urgent: "Urgent", high: "High", medium: "Medium", low: "Low" },
  stage: { new: "Baru", interested: "Tertarik", considering: "Mempertimbangkan", ready_to_pay: "Siap bayar" },
  sender: { customer: "Customer", cs: "CS", system: "Sistem" },
  blocker: {
    none: "Tidak ada",
    price: "Harga",
    schedule: "Jadwal",
    payment_method: "Metode bayar",
    needs_more_information: "Butuh info",
    needs_approval: "Butuh persetujuan",
    trust: "Kepercayaan",
    unresponsive: "Tidak merespons",
    other: "Lainnya",
  },
} as const;
