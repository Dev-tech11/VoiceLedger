export interface PickedContact {
  name: string;
  phone: string;
}

interface NavigatorContactsApi {
  select: (
    properties: Array<"name" | "tel">,
    options?: { multiple?: boolean }
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
}

export function isContactPickerSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "contacts" in navigator &&
    typeof (navigator as unknown as { contacts?: NavigatorContactsApi }).contacts?.select === "function"
  );
}

/**
 * Invoke Android Chrome's Contact Picker API only on explicit user action.
 * Never reads or uploads the user's contact list; returns only the single chosen contact.
 */
export async function pickSinglePhoneContact(): Promise<PickedContact | null> {
  if (!isContactPickerSupported()) return null;
  const contactsApi = (navigator as unknown as { contacts: NavigatorContactsApi }).contacts;
  const chosen = await contactsApi.select(["name", "tel"], { multiple: false });
  if (!chosen || chosen.length === 0) return null;
  const first = chosen[0];
  return {
    name: first.name?.[0]?.trim() || "",
    phone: first.tel?.[0]?.trim() || "",
  };
}

export function normalizeIndianPhoneForWhatsApp(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = phone ? normalizeIndianPhoneForWhatsApp(phone) : "";
  const encoded = encodeURIComponent(message);
  if (normalized) {
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
