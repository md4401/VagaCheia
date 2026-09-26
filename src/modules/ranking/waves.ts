// Campanha em ondas: poucos clientes primeiro, ampliando até alguém reservar.

export const WAVES = [
  { size: 3, waitMin: 15 },
  { size: 5, waitMin: 20 },
  { size: 10, waitMin: 25 },
  { size: 20, waitMin: 30 },
] as const;

/** Não abre campanha para vagas que começam em menos que isso. */
export const MIN_LEAD_MIN = 30;
/** Encerra a campanha quando faltar menos que isso para o horário. */
export const STOP_BEFORE_MIN = 20;
/** Cliente que recebeu oferta não recebe outra por esse período (exceto lista de espera). */
export const OFFER_COOLDOWN_HOURS = 72;

/**
 * Quanto esperar após a onda `waveIndex` (0-based) antes da próxima.
 * Comprime as esperas quando o horário está próximo, para caber todas as ondas.
 */
export function waitAfterWave(waveIndex: number, minutesUntilStart: number): number | null {
  if (waveIndex >= WAVES.length - 1) return null;
  const configured = WAVES[waveIndex].waitMin;
  const remainingWaves = WAVES.length - 1 - waveIndex;
  const available = minutesUntilStart - STOP_BEFORE_MIN;
  const fair = Math.floor(available / (remainingWaves + 1));
  return Math.max(5, Math.min(configured, fair));
}
