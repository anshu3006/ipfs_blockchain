# Slither report: FileStorage.sol

Slither 0.11.6, solc 0.8.24 (optimizer on, runs 1, via-IR). 102 detectors run, 18 results: 0 High, 6 Medium, 12 Low.
How each finding was handled is in [SECURITY_TESTING.md](SECURITY_TESTING.md).

Summary
 - [uninitialized-local](#uninitialized-local) (6 results) (Medium)
 - [timestamp](#timestamp) (12 results) (Low)
## uninitialized-local
Impact: Medium
Confidence: Medium
 - [ ] ID-0
[FileStorage.getAccessibleFiles(address).j](contracts/FileStorage.sol#L764) is a local variable never initialized

contracts/FileStorage.sol#L764


 - [ ] ID-1
[FileStorage.getAccessibleFiles(address).count](contracts/FileStorage.sol#L759) is a local variable never initialized

contracts/FileStorage.sol#L759


 - [ ] ID-2
[FileStorage.getDelegates(uint256).count](contracts/FileStorage.sol#L727) is a local variable never initialized

contracts/FileStorage.sol#L727


 - [ ] ID-3
[FileStorage.getManagedFiles(address).j](contracts/FileStorage.sol#L750) is a local variable never initialized

contracts/FileStorage.sol#L750


 - [ ] ID-4
[FileStorage.getDelegates(uint256).j](contracts/FileStorage.sol#L733) is a local variable never initialized

contracts/FileStorage.sol#L733


 - [ ] ID-5
[FileStorage.getManagedFiles(address).count](contracts/FileStorage.sol#L745) is a local variable never initialized

contracts/FileStorage.sol#L745


## timestamp
Impact: Low
Confidence: Medium
 - [ ] ID-6
[FileStorage.delegateManagement(uint256,address,uint64)](contracts/FileStorage.sol#L567-L583) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(expiresAt > block.timestamp,Expiry must be in the future)](contracts/FileStorage.sol#L574)

contracts/FileStorage.sol#L567-L583


 - [ ] ID-7
[FileStorage.isDelegate(uint256,address)](contracts/FileStorage.sol#L592-L594) uses timestamp for comparisons
	Dangerous comparisons:
	- [delegationExpiry[fileId][account] > block.timestamp](contracts/FileStorage.sol#L593)

contracts/FileStorage.sol#L592-L594


 - [ ] ID-8
[FileStorage.approveRequest(uint256,uint64)](contracts/FileStorage.sol#L521-L538) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(expiresAt > block.timestamp,Expiry must be in the future)](contracts/FileStorage.sol#L528)

contracts/FileStorage.sol#L521-L538


 - [ ] ID-9
[FileStorage._requireManager(uint256)](contracts/FileStorage.sol#L512-L517) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(files[fileId].owner == msg.sender || isDelegate(fileId,msg.sender),Only file owner or an active delegate)](contracts/FileStorage.sol#L513-L516)

contracts/FileStorage.sol#L512-L517


 - [ ] ID-10
[FileStorage.hasActiveGrant(uint256,address)](contracts/FileStorage.sol#L656-L660) uses timestamp for comparisons
	Dangerous comparisons:
	- [grantExpiry[fileId][user] <= block.timestamp](contracts/FileStorage.sol#L657)
	- [by == files[fileId].owner || isDelegate(fileId,by)](contracts/FileStorage.sol#L659)

contracts/FileStorage.sol#L656-L660


 - [ ] ID-11
[FileStorage.getAccessibleFiles(address)](contracts/FileStorage.sol#L758-L769) uses timestamp for comparisons
	Dangerous comparisons:
	- [files[i].owner != user && canAccess(i,user)](contracts/FileStorage.sol#L761)
	- [files[i_scope_0].owner != user && canAccess(i_scope_0,user)](contracts/FileStorage.sol#L766)

contracts/FileStorage.sol#L758-L769


 - [ ] ID-12
[FileStorage._requireNewCid(FileStorage.File,string)](contracts/FileStorage.sol#L447-L450) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(keccak256(bytes)(bytes(newCid)) != keccak256(bytes)(bytes(f.cid)),New CID must differ from the current one)](contracts/FileStorage.sol#L449)

contracts/FileStorage.sol#L447-L450


 - [ ] ID-13
[FileStorage.submitAccessRequest(uint256,uint64,string)](contracts/FileStorage.sol#L480-L504) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(files[fileId].owner != msg.sender,You own this file)](contracts/FileStorage.sol#L486)
	- [require(bool,string)(files[fileId].active,File is inactive)](contracts/FileStorage.sol#L487)

contracts/FileStorage.sol#L480-L504


 - [ ] ID-14
[FileStorage._pending(uint256)](contracts/FileStorage.sol#L506-L510) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(r.status == RequestStatus.Pending,Request is not pending)](contracts/FileStorage.sol#L509)

contracts/FileStorage.sol#L506-L510


 - [ ] ID-15
[FileStorage._grant(uint256,address,uint64)](contracts/FileStorage.sol#L452-L475) uses timestamp for comparisons
	Dangerous comparisons:
	- [msg.sender != files[fileId].owner](contracts/FileStorage.sol#L454)
	- [require(bool,string)(! (revoked[fileId][user] && revokedBy[fileId][user] == files[fileId].owner),User was revoked by the owner)](contracts/FileStorage.sol#L458-L461)

contracts/FileStorage.sol#L452-L475


 - [ ] ID-16
[FileStorage.cancelRequest(uint256)](contracts/FileStorage.sol#L552-L560) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(r.requester == msg.sender,Only the requester can cancel)](contracts/FileStorage.sol#L554)

contracts/FileStorage.sol#L552-L560


 - [ ] ID-17
[FileStorage.grantTemporaryAccess(uint256,address,uint64)](contracts/FileStorage.sol#L365-L372) uses timestamp for comparisons
	Dangerous comparisons:
	- [require(bool,string)(expiresAt > block.timestamp,Expiry must be in the future)](contracts/FileStorage.sol#L370)

contracts/FileStorage.sol#L365-L372


