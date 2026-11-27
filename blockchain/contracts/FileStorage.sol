// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title FileStorage
/// @notice Records IPFS file metadata on-chain and enforces attribute-based
///         access control (ABAC). The files themselves live (encrypted) on IPFS;
///         only the CID, a content hash and the access policy are stored here.
contract FileStorage {
    // ---------------------------------------------------------------- types

    struct User {
        string role;         // e.g. "Student", "Faculty"
        string department;   // e.g. "CSE", "ECE"
        string organization; // e.g. "SIT"
        bool registered;
    }

    /// An empty string in a policy field means "any value is allowed".
    struct Policy {
        string role;
        string department;
        string organization;
    }

    struct File {
        uint256 id;
        address owner;
        string cid;          // IPFS content identifier of the encrypted file
        string name;
        bytes32 contentHash; // sha256 of the original file, for integrity checks
        Policy policy;
        bool active;
        uint256 uploadedAt;
        uint32 version;      // current version number (1 = the first upload)
    }

    /// Why a version was created.
    enum VersionReason {
        Initial,        // first upload
        Revocation,     // re-encrypted under a new key after access was revoked
        KeyCompromise,  // re-encrypted under a new key because the old one may have leaked
        ContentUpdate   // new content uploaded by the owner
    }

    struct Version {
        string cid;
        bytes32 contentHash;
        VersionReason reason;
        address by;
        uint64 createdAt;
    }

    /// Comparison used by a policy rule.
    enum Op {
        Equals,
        NotEquals
    }

    /// One condition of an AND/OR policy (US-20). Conditions with the same `group` are OR-ed;
    /// the groups are AND-ed. Groups are numbered 0, 1, 2… in order. Example:
    ///   Dept = CSE AND (Role = Faculty OR Year = 4)
    ///   -> [{0, "department", Equals, "CSE"}, {1, "role", Equals, "Faculty"}, {1, "year", Equals, "4"}]
    /// `attr` is "role", "department", "organization" or any extra attribute the admin set (e.g. "year").
    struct Condition {
        uint8 group;
        string attr;
        Op op;
        string value;
    }

    enum RequestStatus {
        Pending,
        Approved,
        Rejected,
        Cancelled
    }

    /// A request for access that the owner (or a delegate) approves or rejects on-chain (US-19).
    struct AccessRequest {
        uint256 id;
        uint256 fileId;
        address requester;
        uint64 duration;       // seconds the requester asked for; 0 = no expiry
        string message;        // why they need it
        RequestStatus status;
        uint64 createdAt;
        uint64 decidedAt;
        address decidedBy;
        uint64 grantExpiresAt; // expiry of the grant created on approval (uint64 max = never)
        string response;       // reason given when rejecting
    }

    // ---------------------------------------------------------------- state

    address public admin;
    uint256 public fileCount;

    mapping(address => User) private users;
    mapping(uint256 => File) private files;
    mapping(address => uint256[]) private ownerFiles;
    uint64 private constant FOREVER = type(uint64).max;

    // fileId => user => when an explicit grant (bypassing the policy) ends; 0 = no grant
    mapping(uint256 => mapping(address => uint64)) public grantExpiry;
    // fileId => user => who made that grant (the owner, or a delegate)
    mapping(uint256 => mapping(address => address)) public grantedBy;
    // fileId => user => revoked (overrides policy and grant)
    mapping(uint256 => mapping(address => bool)) public revoked;
    // fileId => user => who revoked them (a delegate cannot undo the owner's revocation)
    mapping(uint256 => mapping(address => address)) public revokedBy;

    // fileId => delegate => when their right to manage the file ends; 0 = never delegated
    mapping(uint256 => mapping(address => uint64)) public delegationExpiry;
    mapping(uint256 => address[]) private delegateList;
    mapping(address => uint256[]) private delegatedFileIds;
    mapping(uint256 => mapping(address => bool)) private everDelegated;

    // fileId => every version, oldest first; the last one is current
    mapping(uint256 => Version[]) private fileVersions;

    // fileId => AND/OR policy rules (empty = no extra rules)
    mapping(uint256 => Condition[]) private fileRules;
    uint256 public constant MAX_CONDITIONS = 16;

    // Extra user attributes beyond role/department/organization, e.g. "year" => "4"
    mapping(address => mapping(bytes32 => string)) private extraAttributes;
    mapping(address => string[]) private extraAttributeKeys;
    mapping(address => mapping(bytes32 => bool)) private hasExtraKey;
    bytes32 private constant ROLE_KEY = keccak256("role");
    bytes32 private constant DEPARTMENT_KEY = keccak256("department");
    bytes32 private constant ORGANIZATION_KEY = keccak256("organization");

    // Everyone who ever received an explicit grant, so active grants can be listed (US-25 countdowns)
    mapping(uint256 => address[]) private granteeList;
    mapping(uint256 => mapping(address => bool)) private everGranted;

    // Approval workflow (US-19)
    uint256 public requestCount;
    mapping(uint256 => AccessRequest) private requests;
    mapping(uint256 => uint256[]) private fileRequestIds;
    mapping(address => uint256[]) private userRequestIds;
    // fileId => user => id of their pending request (0 = none)
    mapping(uint256 => mapping(address => uint256)) public pendingRequestOf;

    // ---------------------------------------------------------------- events (audit log)

    event UserRegistered(address indexed user, string role, string department, string organization);
    event FileUploaded(uint256 indexed fileId, address indexed owner, string cid, string name);
    event PolicyUpdated(uint256 indexed fileId, string role, string department, string organization);
    event AccessGranted(uint256 indexed fileId, address indexed user, address by, uint64 expiresAt);
    event AccessRevoked(uint256 indexed fileId, address indexed user, address by);
    event ManagementDelegated(uint256 indexed fileId, address indexed owner, address indexed delegate, uint64 expiresAt);
    event DelegationRevoked(uint256 indexed fileId, address indexed delegate);
    event KeyRotated(uint256 indexed fileId, address indexed by, VersionReason reason, uint32 version, string cid);
    event VersionAdded(uint256 indexed fileId, address indexed by, uint32 version, string cid);
    event FileStatusChanged(uint256 indexed fileId, bool active);
    event AccessRequested(uint256 indexed fileId, address indexed user, bool granted);
    event AdminTransferred(address indexed oldAdmin, address indexed newAdmin);
    event UserAttributeSet(address indexed user, string key, string value);
    event PolicyRulesUpdated(uint256 indexed fileId, Condition[] rules);
    event AccessRequestSubmitted(uint256 indexed requestId, uint256 indexed fileId, address indexed requester, uint64 duration, string message);
    event AccessRequestApproved(uint256 indexed requestId, uint256 indexed fileId, address indexed requester, address by, uint64 expiresAt);
    event AccessRequestRejected(uint256 indexed requestId, uint256 indexed fileId, address indexed requester, address by, string response);
    event AccessRequestCancelled(uint256 indexed requestId, uint256 indexed fileId, address indexed requester);

    // ---------------------------------------------------------------- modifiers

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin");
        _;
    }

    modifier onlyRegistered() {
        require(users[msg.sender].registered, "User not registered");
        _;
    }

    modifier fileExists(uint256 fileId) {
        require(fileId > 0 && fileId <= fileCount, "File does not exist");
        _;
    }

    modifier onlyOwner(uint256 fileId) {
        require(files[fileId].owner == msg.sender, "Only file owner");
        _;
    }

    modifier onlyOwnerOrDelegate(uint256 fileId) {
        require(
            files[fileId].owner == msg.sender || isDelegate(fileId, msg.sender),
            "Only file owner or an active delegate"
        );
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    // ---------------------------------------------------------------- admin

    /// @notice Register a user or update their attributes.
    function registerUser(
        address user,
        string calldata role,
        string calldata department,
        string calldata organization
    ) external onlyAdmin {
        require(user != address(0), "Invalid address");
        users[user] = User(role, department, organization, true);
        emit UserRegistered(user, role, department, organization);
    }

    /// @notice Register a user with role/department/organization plus extra attributes
    ///         (e.g. keys ["year"], values ["4"]) in one transaction.
    function registerUserWithAttributes(
        address user,
        string calldata role,
        string calldata department,
        string calldata organization,
        string[] calldata keys,
        string[] calldata values
    ) external onlyAdmin {
        require(user != address(0), "Invalid address");
        require(keys.length == values.length, "keys/values length mismatch");
        users[user] = User(role, department, organization, true);
        emit UserRegistered(user, role, department, organization);
        for (uint256 i = 0; i < keys.length; i++) _setExtra(user, keys[i], values[i]);
    }

    /// @notice Set one extra attribute (not role/department/organization) of a registered user.
    function setUserAttribute(address user, string calldata key, string calldata value) external onlyAdmin {
        require(users[user].registered, "User not registered");
        _setExtra(user, key, value);
    }

    function _setExtra(address user, string calldata key, string calldata value) private {
        bytes32 k = keccak256(bytes(key));
        require(bytes(key).length > 0, "Attribute key required");
        require(k != ROLE_KEY && k != DEPARTMENT_KEY && k != ORGANIZATION_KEY, "Use registerUser for built-in attributes");
        extraAttributes[user][k] = value;
        if (!hasExtraKey[user][k]) {
            hasExtraKey[user][k] = true;
            extraAttributeKeys[user].push(key);
        }
        emit UserAttributeSet(user, key, value);
    }

    function transferAdmin(address newAdmin) external onlyAdmin {
        require(newAdmin != address(0), "Invalid address");
        emit AdminTransferred(admin, newAdmin);
        admin = newAdmin;
    }

    // ---------------------------------------------------------------- files

    function uploadFile(
        string calldata cid,
        string calldata name,
        bytes32 contentHash,
        string calldata policyRole,
        string calldata policyDepartment,
        string calldata policyOrganization
    ) external onlyRegistered returns (uint256) {
        return _createFile(cid, name, contentHash, Policy(policyRole, policyDepartment, policyOrganization));
    }

    /// @notice Upload with an AND/OR policy (see `Condition`) instead of the simple three fields.
    function uploadFileWithRules(
        string calldata cid,
        string calldata name,
        bytes32 contentHash,
        Condition[] calldata rules
    ) external onlyRegistered returns (uint256 id) {
        id = _createFile(cid, name, contentHash, Policy("", "", ""));
        _setRules(id, rules);
    }

    function _createFile(
        string calldata cid,
        string calldata name,
        bytes32 contentHash,
        Policy memory policy
    ) private returns (uint256) {
        require(bytes(cid).length > 0, "CID required");

        fileCount++;
        uint256 id = fileCount;
        File storage f = files[id];
        f.id = id;
        f.owner = msg.sender;
        f.cid = cid;
        f.name = name;
        f.contentHash = contentHash;
        f.policy = policy;
        f.active = true;
        f.uploadedAt = block.timestamp;
        f.version = 1;
        fileVersions[id].push(Version(cid, contentHash, VersionReason.Initial, msg.sender, uint64(block.timestamp)));
        ownerFiles[msg.sender].push(id);

        emit FileUploaded(id, msg.sender, cid, name);
        emit PolicyUpdated(id, policy.role, policy.department, policy.organization);
        return id;
    }

    /// @notice Replace the whole policy with the simple three fields (clears any AND/OR rules).
    function updatePolicy(
        uint256 fileId,
        string calldata role,
        string calldata department,
        string calldata organization
    ) external fileExists(fileId) onlyOwner(fileId) {
        files[fileId].policy = Policy(role, department, organization);
        emit PolicyUpdated(fileId, role, department, organization);
        if (fileRules[fileId].length > 0) {
            delete fileRules[fileId];
            emit PolicyRulesUpdated(fileId, new Condition[](0));
        }
    }

    /// @notice Replace the whole policy with AND/OR rules (clears the simple fields).
    function setPolicyRules(uint256 fileId, Condition[] calldata rules) external fileExists(fileId) onlyOwner(fileId) {
        Policy storage p = files[fileId].policy;
        if (bytes(p.role).length + bytes(p.department).length + bytes(p.organization).length > 0) {
            files[fileId].policy = Policy("", "", "");
            emit PolicyUpdated(fileId, "", "", "");
        }
        _setRules(fileId, rules);
    }

    function _setRules(uint256 fileId, Condition[] calldata rules) private {
        require(rules.length <= MAX_CONDITIONS, "Too many conditions");
        delete fileRules[fileId];
        Condition[] storage stored = fileRules[fileId];
        for (uint256 i = 0; i < rules.length; i++) {
            Condition calldata c = rules[i];
            require(bytes(c.attr).length > 0, "Condition attribute required");
            // groups start at 0 and only stay the same or go up by one
            require(
                i == 0 ? c.group == 0 : (c.group == rules[i - 1].group || c.group == rules[i - 1].group + 1),
                "Condition groups must be numbered 0,1,2... in order"
            );
            stored.push();
            Condition storage s = stored[i];
            s.group = c.group;
            s.attr = c.attr;
            s.op = c.op;
            s.value = c.value;
        }
        emit PolicyRulesUpdated(fileId, rules);
    }

    /// @notice Give a specific user access regardless of the policy (also clears a revocation).
    ///         From the owner it never expires; from a delegate it lasts while their delegation does.
    function grantAccess(uint256 fileId, address user)
        external
        fileExists(fileId)
        onlyOwnerOrDelegate(fileId)
    {
        _grant(fileId, user, FOREVER);
    }

    /// @notice Like grantAccess, but the grant ends at `expiresAt` (unix seconds).
    function grantTemporaryAccess(uint256 fileId, address user, uint64 expiresAt)
        external
        fileExists(fileId)
        onlyOwnerOrDelegate(fileId)
    {
        require(expiresAt > block.timestamp, "Expiry must be in the future");
        _grant(fileId, user, expiresAt);
    }

    /// @notice Block a specific user, even if their attributes match the policy.
    function revokeAccess(uint256 fileId, address user)
        external
        fileExists(fileId)
        onlyOwnerOrDelegate(fileId)
    {
        _revoke(fileId, user);
    }

    function _revoke(uint256 fileId, address user) private {
        grantExpiry[fileId][user] = 0;
        grantedBy[fileId][user] = address(0);
        revoked[fileId][user] = true;
        revokedBy[fileId][user] = msg.sender;
        emit AccessRevoked(fileId, user, msg.sender);
    }

    // ---------------------------------------------------------------- versions & key rotation

    /// @notice Record that the file was re-encrypted under a new key and stored at `newCid`.
    ///         The content (and its hash) is unchanged. The owner may rotate for any reason;
    ///         a delegate only after a revocation.
    function rotateKey(uint256 fileId, string calldata newCid, VersionReason reason)
        external
        fileExists(fileId)
        onlyOwnerOrDelegate(fileId)
    {
        _rotate(fileId, newCid, reason);
    }

    /// @notice Revoke `user` and record the key rotation in one transaction.
    function revokeAndRotate(uint256 fileId, address user, string calldata newCid)
        external
        fileExists(fileId)
        onlyOwnerOrDelegate(fileId)
    {
        _revoke(fileId, user);
        _rotate(fileId, newCid, VersionReason.Revocation);
    }

    /// @notice Owner uploads new content: a new version with its own CID and content hash.
    function addVersion(uint256 fileId, string calldata newCid, bytes32 newContentHash)
        external
        fileExists(fileId)
        onlyOwner(fileId)
    {
        File storage f = files[fileId];
        _requireNewCid(f, newCid);
        f.cid = newCid;
        f.contentHash = newContentHash;
        f.version++;
        fileVersions[fileId].push(
            Version(newCid, newContentHash, VersionReason.ContentUpdate, msg.sender, uint64(block.timestamp))
        );
        emit VersionAdded(fileId, msg.sender, f.version, newCid);
    }

    function _rotate(uint256 fileId, string calldata newCid, VersionReason reason) private {
        require(
            reason == VersionReason.Revocation || reason == VersionReason.KeyCompromise,
            "Rotation reason must be Revocation or KeyCompromise"
        );
        File storage f = files[fileId];
        if (msg.sender != f.owner) {
            require(reason == VersionReason.Revocation, "Delegates can rotate only after a revocation");
        }
        _requireNewCid(f, newCid);
        f.cid = newCid;
        f.version++;
        fileVersions[fileId].push(Version(newCid, f.contentHash, reason, msg.sender, uint64(block.timestamp)));
        emit KeyRotated(fileId, msg.sender, reason, f.version, newCid);
    }

    function _requireNewCid(File storage f, string calldata newCid) private view {
        require(bytes(newCid).length > 0, "CID required");
        require(keccak256(bytes(newCid)) != keccak256(bytes(f.cid)), "New CID must differ from the current one");
    }

    function _grant(uint256 fileId, address user, uint64 expiresAt) private returns (uint64) {
        require(user != address(0), "Invalid address");
        if (msg.sender != files[fileId].owner) {
            // A delegate manages access for others; it cannot open the file for itself,
            // and its grants never outlive its own delegation.
            require(user != msg.sender, "Delegates cannot grant themselves access");
            require(
                !(revoked[fileId][user] && revokedBy[fileId][user] == files[fileId].owner),
                "User was revoked by the owner"
            );
            uint64 limit = delegationExpiry[fileId][msg.sender];
            if (expiresAt > limit) expiresAt = limit;
        }
        revoked[fileId][user] = false;
        revokedBy[fileId][user] = address(0);
        grantExpiry[fileId][user] = expiresAt;
        grantedBy[fileId][user] = msg.sender;
        if (!everGranted[fileId][user]) {
            everGranted[fileId][user] = true;
            granteeList[fileId].push(user);
        }
        emit AccessGranted(fileId, user, msg.sender, expiresAt);
        return expiresAt;
    }

    // ---------------------------------------------------------------- approval workflow (US-19)

    /// @notice Ask the owner for access. `duration` = seconds wanted (0 = no expiry).
    function submitAccessRequest(uint256 fileId, uint64 duration, string calldata message)
        external
        fileExists(fileId)
        onlyRegistered
        returns (uint256 id)
    {
        require(files[fileId].owner != msg.sender, "You own this file");
        require(files[fileId].active, "File is inactive");
        require(!canAccess(fileId, msg.sender), "You already have access");
        require(pendingRequestOf[fileId][msg.sender] == 0, "You already have a pending request");
        require(bytes(message).length <= 280, "Message too long (max 280)");

        id = ++requestCount;
        AccessRequest storage r = requests[id];
        r.id = id;
        r.fileId = fileId;
        r.requester = msg.sender;
        r.duration = duration;
        r.message = message;
        r.createdAt = uint64(block.timestamp);
        fileRequestIds[fileId].push(id);
        userRequestIds[msg.sender].push(id);
        pendingRequestOf[fileId][msg.sender] = id;
        emit AccessRequestSubmitted(id, fileId, msg.sender, duration, message);
    }

    function _pending(uint256 requestId) private view returns (AccessRequest storage r) {
        require(requestId > 0 && requestId <= requestCount, "Request does not exist");
        r = requests[requestId];
        require(r.status == RequestStatus.Pending, "Request is not pending");
    }

    function _requireManager(uint256 fileId) private view {
        require(
            files[fileId].owner == msg.sender || isDelegate(fileId, msg.sender),
            "Only file owner or an active delegate"
        );
    }

    /// @notice Approve a pending request. `expiresAt` = 0 uses the duration the requester asked for.
    ///         Creates a normal grant, so delegate limits apply.
    function approveRequest(uint256 requestId, uint64 expiresAt) external {
        AccessRequest storage r = _pending(requestId);
        _requireManager(r.fileId);
        uint64 expiry;
        if (expiresAt == 0) {
            expiry = r.duration == 0 ? FOREVER : uint64(block.timestamp) + r.duration;
        } else {
            require(expiresAt > block.timestamp, "Expiry must be in the future");
            expiry = expiresAt;
        }
        expiry = _grant(r.fileId, r.requester, expiry);
        r.status = RequestStatus.Approved;
        r.decidedAt = uint64(block.timestamp);
        r.decidedBy = msg.sender;
        r.grantExpiresAt = expiry;
        pendingRequestOf[r.fileId][r.requester] = 0;
        emit AccessRequestApproved(requestId, r.fileId, r.requester, msg.sender, expiry);
    }

    function rejectRequest(uint256 requestId, string calldata response) external {
        AccessRequest storage r = _pending(requestId);
        _requireManager(r.fileId);
        require(bytes(response).length <= 280, "Message too long (max 280)");
        r.status = RequestStatus.Rejected;
        r.decidedAt = uint64(block.timestamp);
        r.decidedBy = msg.sender;
        r.response = response;
        pendingRequestOf[r.fileId][r.requester] = 0;
        emit AccessRequestRejected(requestId, r.fileId, r.requester, msg.sender, response);
    }

    function cancelRequest(uint256 requestId) external {
        AccessRequest storage r = _pending(requestId);
        require(r.requester == msg.sender, "Only the requester can cancel");
        r.status = RequestStatus.Cancelled;
        r.decidedAt = uint64(block.timestamp);
        r.decidedBy = msg.sender;
        pendingRequestOf[r.fileId][r.requester] = 0;
        emit AccessRequestCancelled(requestId, r.fileId, msg.sender);
    }

    // ---------------------------------------------------------------- delegation

    /// @notice Let `delegate` grant and revoke access to this file until `expiresAt` (unix seconds).
    ///         Delegates cannot change the policy, deactivate the file or delegate further.
    ///         Calling again for the same delegate changes the expiry.
    function delegateManagement(uint256 fileId, address delegate, uint64 expiresAt)
        external
        fileExists(fileId)
        onlyOwner(fileId)
    {
        require(delegate != address(0) && delegate != msg.sender, "Invalid delegate");
        require(users[delegate].registered, "Delegate not registered");
        require(expiresAt > block.timestamp, "Expiry must be in the future");

        delegationExpiry[fileId][delegate] = expiresAt;
        if (!everDelegated[fileId][delegate]) {
            everDelegated[fileId][delegate] = true;
            delegateList[fileId].push(delegate);
            delegatedFileIds[delegate].push(fileId);
        }
        emit ManagementDelegated(fileId, msg.sender, delegate, expiresAt);
    }

    /// @notice End a delegation early. Grants that delegate made stop working too.
    function revokeDelegation(uint256 fileId, address delegate) external fileExists(fileId) onlyOwner(fileId) {
        require(isDelegate(fileId, delegate), "Not an active delegate");
        delegationExpiry[fileId][delegate] = 0;
        emit DelegationRevoked(fileId, delegate);
    }

    function isDelegate(uint256 fileId, address account) public view returns (bool) {
        return delegationExpiry[fileId][account] > block.timestamp;
    }

    function setFileActive(uint256 fileId, bool active) external fileExists(fileId) onlyOwner(fileId) {
        files[fileId].active = active;
        emit FileStatusChanged(fileId, active);
    }

    /// @notice Records an access attempt in the audit log and returns the decision.
    function requestAccess(uint256 fileId) external fileExists(fileId) returns (bool granted) {
        granted = canAccess(fileId, msg.sender);
        emit AccessRequested(fileId, msg.sender, granted);
    }

    // ---------------------------------------------------------------- access decision

    /// @notice ABAC decision: owner > inactive > revoked > active explicit grant > attribute match.
    function canAccess(uint256 fileId, address user) public view fileExists(fileId) returns (bool) {
        File storage f = files[fileId];
        if (user == f.owner) return true;
        if (!f.active) return false;
        if (revoked[fileId][user]) return false;
        if (hasActiveGrant(fileId, user)) return true;

        User storage u = users[user];
        if (!u.registered) return false;
        return _matches(f.policy.role, u.role)
            && _matches(f.policy.department, u.department)
            && _matches(f.policy.organization, u.organization)
            && _matchesRules(fileId, user);
    }

    /// @dev AND of groups, OR within a group. No rules = allowed.
    function _matchesRules(uint256 fileId, address user) private view returns (bool) {
        Condition[] storage rules = fileRules[fileId];
        if (rules.length == 0) return true;
        uint8 current = 0;
        bool groupOk = false;
        for (uint256 i = 0; i < rules.length; i++) {
            Condition storage c = rules[i];
            if (c.group != current) {
                if (!groupOk) return false; // previous group had no matching condition
                current = c.group;
                groupOk = false;
            }
            if (!groupOk) {
                bool eq = keccak256(bytes(getUserAttribute(user, c.attr))) == keccak256(bytes(c.value));
                groupOk = c.op == Op.Equals ? eq : !eq;
            }
        }
        return groupOk;
    }

    /// @notice Value of any attribute of a user: "role", "department", "organization" or an extra key.
    function getUserAttribute(address user, string memory key) public view returns (string memory) {
        bytes32 k = keccak256(bytes(key));
        if (k == ROLE_KEY) return users[user].role;
        if (k == DEPARTMENT_KEY) return users[user].department;
        if (k == ORGANIZATION_KEY) return users[user].organization;
        return extraAttributes[user][k];
    }

    /// @notice A grant counts while it hasn't expired and, if a delegate made it, while that delegation lasts.
    function hasActiveGrant(uint256 fileId, address user) public view returns (bool) {
        if (grantExpiry[fileId][user] <= block.timestamp) return false;
        address by = grantedBy[fileId][user];
        return by == files[fileId].owner || isDelegate(fileId, by);
    }

    function _matches(string storage required, string storage actual) private view returns (bool) {
        if (bytes(required).length == 0) return true;
        return keccak256(bytes(required)) == keccak256(bytes(actual));
    }

    // ---------------------------------------------------------------- views

    function getUser(address user) external view returns (User memory) {
        return users[user];
    }

    function getFile(uint256 fileId) external view fileExists(fileId) returns (File memory) {
        return files[fileId];
    }

    function getFilesByOwner(address owner) external view returns (uint256[] memory) {
        return ownerFiles[owner];
    }

    /// @notice Extra attributes of a user (keys and values, in the order they were first set).
    function getUserExtraAttributes(address user) external view returns (string[] memory keys, string[] memory values) {
        keys = extraAttributeKeys[user];
        values = new string[](keys.length);
        for (uint256 i = 0; i < keys.length; i++) values[i] = extraAttributes[user][keccak256(bytes(keys[i]))];
    }

    /// @notice AND/OR rules of a file's policy (empty if it uses only the simple fields).
    function getPolicyRules(uint256 fileId) external view fileExists(fileId) returns (Condition[] memory) {
        return fileRules[fileId];
    }

    /// @notice Everyone who ever received an explicit grant on a file. Combine with
    ///         hasActiveGrant / grantExpiry / grantedBy / revoked to list the active ones.
    function getGrantees(uint256 fileId) external view fileExists(fileId) returns (address[] memory) {
        return granteeList[fileId];
    }

    /// @notice Every access request for a file, oldest first.
    function getFileRequests(uint256 fileId) external view fileExists(fileId) returns (AccessRequest[] memory) {
        return _collect(fileRequestIds[fileId]);
    }

    /// @notice Every access request a user made, oldest first.
    function getUserRequests(address user) external view returns (AccessRequest[] memory) {
        return _collect(userRequestIds[user]);
    }

    function _collect(uint256[] storage ids) private view returns (AccessRequest[] memory out) {
        out = new AccessRequest[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) out[i] = requests[ids[i]];
    }

    /// @notice Every version of a file, oldest first (the last one is current).
    function getVersions(uint256 fileId) external view fileExists(fileId) returns (Version[] memory) {
        return fileVersions[fileId];
    }

    /// @notice Active delegates of a file and when each delegation ends.
    function getDelegates(uint256 fileId)
        external
        view
        fileExists(fileId)
        returns (address[] memory delegates, uint64[] memory expiries)
    {
        address[] storage all = delegateList[fileId];
        uint256 count;
        for (uint256 i = 0; i < all.length; i++) {
            if (isDelegate(fileId, all[i])) count++;
        }
        delegates = new address[](count);
        expiries = new uint64[](count);
        uint256 j;
        for (uint256 i = 0; i < all.length; i++) {
            if (isDelegate(fileId, all[i])) {
                delegates[j] = all[i];
                expiries[j++] = delegationExpiry[fileId][all[i]];
            }
        }
    }

    /// @notice File ids `delegate` can currently manage.
    function getManagedFiles(address delegate) external view returns (uint256[] memory) {
        uint256[] storage all = delegatedFileIds[delegate];
        uint256 count;
        for (uint256 i = 0; i < all.length; i++) {
            if (isDelegate(all[i], delegate)) count++;
        }
        uint256[] memory result = new uint256[](count);
        uint256 j;
        for (uint256 i = 0; i < all.length; i++) {
            if (isDelegate(all[i], delegate)) result[j++] = all[i];
        }
        return result;
    }

    /// @notice All file ids `user` can currently access (excluding their own).
    function getAccessibleFiles(address user) external view returns (uint256[] memory) {
        uint256 count;
        for (uint256 i = 1; i <= fileCount; i++) {
            if (files[i].owner != user && canAccess(i, user)) count++;
        }
        uint256[] memory result = new uint256[](count);
        uint256 j;
        for (uint256 i = 1; i <= fileCount; i++) {
            if (files[i].owner != user && canAccess(i, user)) result[j++] = i;
        }
        return result;
    }
}
