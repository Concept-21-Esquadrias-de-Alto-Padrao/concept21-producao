export const receiptPermission = "production.prods.receive_technical_order";

export type ReceiptPart = { code: string; qty: number; w: number | null; h: number | null };
export type TechnicalOrder = {
  orderId: string; deliveryId: string; orderNumber: string; contract: string; prod: string; revision: number;
  source: string; version: string; deliveryStatus: string; basis: string; verified: boolean; parts: ReceiptPart[];
};
export type ReceiptState = {
  date: string | null; orderId: string | null; linkedVersion: string | null; linkedDelivery: string | null; confirmed: boolean;
  pending: boolean; parts: ReceiptPart[]; orders: TechnicalOrder[];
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
