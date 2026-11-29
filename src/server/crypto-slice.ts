import "server-only";
import { cryptoSlice, type CryptoSlice } from "@/lib/crypto-slice";
import type { Config } from "@/lib/engine";
import type { Queryable } from "./db";
import { LAB_CONFIG, loadLab } from "./lab";

/**
 * The crypto slice for the screens that show it beside the core portfolio. A lab that cannot be computed
 * (no price history yet) must never take those screens down, so it shows as "no paper figures yet".
 */
export async function readCryptoSlice(q: Queryable, config: Pick<Config, "crypto">): Promise<CryptoSlice> {
  const locked = !config.crypto?.enabled;
  try {
    return cryptoSlice(LAB_CONFIG, locked, await loadLab(q));
  } catch {
    return cryptoSlice(LAB_CONFIG, locked, null);
  }
}
