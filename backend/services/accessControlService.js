// Access control service
// The decision itself always comes from the smart contract (canAccess).
// This service adds a human-readable reason so the UI can explain it.
const chain = require("./blockchainService");
const policyService = require("./policyService");

async function evaluate(fileId, address) {
  const file = await chain.getFile(fileId);
  const granted = await chain.canAccess(fileId, address);
  const user = await chain.getUser(address);

  const isOwner = (a) => a.toLowerCase() === file.owner.toLowerCase();

  let reason;
  let grant = null;
  let via = null;
  if (isOwner(address)) {
    reason = "You are the owner of this file";
    via = "owner";
  } else if (!file.active) reason = "File has been deactivated by its owner";
  else if (await chain.isRevoked(fileId, address)) reason = "Access was revoked";
  else if ((grant = await chain.getActiveGrant(fileId, address))) {
    const who = isOwner(grant.by) ? "the owner" : `delegate ${grant.by}`;
    // The expiry is returned in `grant.expiresAt` for the client to show as a live countdown.
    reason = `Access explicitly granted by ${who}`;
    via = "grant";
  } else if (!user.registered) reason = "Wallet is not registered";
  else {
    const result = policyService.evaluate(file.policy, user);
    reason = result.ok ? "Attributes match the file's access policy" : "Attributes do not match policy: " + result.failures.join("; ");
    if (result.ok) via = "policy";
  }

  return {
    fileId,
    address,
    granted,
    via,
    reason,
    grant,
    policy: file.policy,
    policyText: policyService.describe(file.policy),
    userAttributes: user,
  };
}

module.exports = { evaluate };
