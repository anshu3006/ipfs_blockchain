// Approval workflow (US-19). Requests, approvals and rejections are transactions the users send
// from MetaMask; these endpoints only read them from the chain for the UI.
const chain = require("../services/blockchainService");

/** Requests on files the signed-in wallet owns or manages as a delegate. ?status=Pending to filter. */
async function incoming(req, res, next) {
  try {
    const me = req.user.address;
    const [owned, managed] = await Promise.all([chain.getFilesByOwner(me), chain.getManagedFiles(me)]);
    const files = new Map();
    for (const f of owned) files.set(f.id, { file: f, as: "owner" });
    for (const f of managed) if (!files.has(f.id)) files.set(f.id, { file: f, as: "delegate" });

    const lists = await Promise.all(
      [...files.values()].map(async ({ file, as }) =>
        (await chain.getFileRequests(file.id)).map((r) => ({ ...r, fileName: file.name, as }))
      )
    );
    let requests = lists.flat();
    if (req.query.status) requests = requests.filter((r) => r.status === req.query.status);
    // Attach the requester's attributes so the owner can judge the request
    const users = new Map();
    await Promise.all(
      [...new Set(requests.map((r) => r.requester))].map(async (a) => users.set(a, await chain.getUser(a)))
    );
    requests = requests.map((r) => ({ ...r, requesterAttributes: users.get(r.requester) }));
    res.json(requests.sort((a, b) => (b.status === "Pending") - (a.status === "Pending") || b.id - a.id));
  } catch (err) {
    next(err);
  }
}

/** Requests the signed-in wallet made. */
async function mine(req, res, next) {
  try {
    const requests = await chain.getUserRequests(req.user.address);
    const names = new Map();
    await Promise.all(
      [...new Set(requests.map((r) => r.fileId))].map(async (id) => names.set(id, (await chain.getFile(id)).name))
    );
    res.json(requests.map((r) => ({ ...r, fileName: names.get(r.fileId) })).reverse());
  } catch (err) {
    next(err);
  }
}

module.exports = { incoming, mine };
