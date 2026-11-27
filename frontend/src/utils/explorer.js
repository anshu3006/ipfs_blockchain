// Block explorer links (Etherscan on Sepolia; none on the local chain).
import { contractInfo } from "../services/blockchain";

export const explorerBase = contractInfo?.explorer || null;

export function txUrl(hash) {
  return explorerBase && hash ? `${explorerBase}/tx/${hash}` : null;
}

export function addressUrl(address) {
  return explorerBase && address ? `${explorerBase}/address/${address}` : null;
}
