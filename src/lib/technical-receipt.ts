export const receiptPermission = "production.prods.receive_technical_order";
export const receiptAvailabilityBatchSize = 9;
export type ReceiptOrderKey = { contract: string; prod: string };

export type ReceiptPart = { code: string; qty: number; w: number | null; h: number | null };
export type TechnicalOrder = {
  orderId: string; deliveryId: string; orderNumber: string; contract: string; prod: string; revision: number;
  source: string; version: string; deliveryStatus: string; confirmationRecorded?: boolean; basis: string; verified: boolean; parts: ReceiptPart[];
};
export type LinkedReceipt = { source: string; order_id: string; delivery_id: string; version: string };
export type ConfirmationState = "confirmed" | "recorded" | "pending" | "unavailable";
export function hasRecordedConfirmation(receipt: LinkedReceipt, orders: TechnicalOrder[]) {
  return orders.some(order => order.verified && order.confirmationRecorded === true
    && order.deliveryStatus === "confirmado" && order.source === receipt.source
    && order.orderId === receipt.order_id && order.deliveryId === receipt.delivery_id && order.version === receipt.version);
}
export type ReceiptState = {
  date: string | null; orderId: string | null; linkedVersion: string | null; linkedDelivery: string | null; confirmed: boolean;
  pending: boolean; remoteConfirmed: boolean; parts: ReceiptPart[]; orders: TechnicalOrder[];
};

export function matchOrder(order: TechnicalOrder, parts: ReceiptPart[]) {
  if (!order.verified || !parts.length || parts.length !== order.parts.length) return false;
  const byCode = new Map(parts.map(part => [part.code, part]));
  if (byCode.size !== parts.length || new Set(order.parts.map(p => p.code)).size !== order.parts.length) return false;
  return order.parts.every(item => {
    const piece = byCode.get(item.code);
    return piece && Number(item.qty) > 0 && Number(item.w) > 0 && Number(item.h) > 0
      && Number(piece.qty) === Number(item.qty) && Number(piece.w) === Number(item.w) && Number(piece.h) === Number(item.h);
  });
}
