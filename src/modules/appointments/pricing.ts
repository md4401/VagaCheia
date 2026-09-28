// Preço de horário de pico: opcional, por serviço. Fora da janela configurada
// (ou se o serviço não tiver pico configurado) vale o preço normal.
import { zonedParts } from "@/lib/time";

export type PeakPricing = {
  priceCents: number;
  peakStartHour: number | null;
  peakEndHour: number | null;
  peakPriceCents: number | null;
};

export function resolveServicePrice(service: PeakPricing, startsAt: Date, timezone: string) {
  if (service.peakPriceCents === null || service.peakStartHour === null || service.peakEndHour === null) {
    return service.priceCents;
  }
  const { hour } = zonedParts(startsAt, timezone);
  const inPeak =
    service.peakStartHour <= service.peakEndHour
      ? hour >= service.peakStartHour && hour < service.peakEndHour
      : hour >= service.peakStartHour || hour < service.peakEndHour;
  return inPeak ? service.peakPriceCents : service.priceCents;
}
